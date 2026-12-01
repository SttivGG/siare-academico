package com.siare.core.infrastructure.adapter.out.learning;

import com.siare.core.application.port.out.LearningAnalyzer;
import com.siare.core.domain.learning.Learning.*;
import com.siare.core.domain.learning.LearningUnavailable;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodySubscribers;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.stream.Collectors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;
import static com.siare.core.domain.learning.Learning.BASELINE;

public final class HttpLearningAnalyzer implements LearningAnalyzer {
    private static final Logger LOG = LoggerFactory.getLogger(HttpLearningAnalyzer.class);
    private static final int MAX_RESPONSE_BYTES = 384 * 1024;
    private static final Set<String> RESPONSE_FIELDS = Set.of("requestId", "schemaVersion", "studentId", "subjectId",
            "modelVersion", "analyzedAt", "minimumObservations", "successThreshold", "insufficientEvidence",
            "difficulties", "recommendations");
    private static final Set<String> EVIDENCE_FIELDS =
            Set.of("topicId", "status", "observationCount", "difficultyScore", "explanation");
    private static final Set<String> RECOMMENDATION_FIELDS =
            Set.of("topicId", "priority", "action", "reasonCode", "explanation", "observationCount");

    private final HttpClient client;
    private final URI endpoint;
    private final String token;
    private final SecretKeySpec pseudonymKey;
    private final Duration timeout;
    private final ObjectMapper mapper;
    private final ObjectReader reader;
    private final int minimum;
    private final double threshold;

    public HttpLearningAnalyzer(URI base, String token, String keyHex, Duration connectionTimeout, Duration timeout,
                                ObjectMapper mapper, int minimum, double threshold) {
        if (!("http".equals(base.getScheme()) || "https".equals(base.getScheme())) || base.getHost() == null
                || base.getUserInfo() != null || base.getQuery() != null || base.getFragment() != null
                || !(base.getPath().isEmpty() || "/".equals(base.getPath()))) {
            throw new IllegalArgumentException("La URL de aprendizaje debe ser un origen HTTP.");
        }
        if (!token.matches("[!-~]{32,256}") || !keyHex.matches("[0-9a-fA-F]{64}") || token.equalsIgnoreCase(keyHex)) {
            throw new IllegalArgumentException("El análisis requiere token y clave de seudonimización independientes.");
        }
        this.endpoint = base.resolve("/internal/v1/learning/analyses");
        this.token = token;
        this.pseudonymKey = new SecretKeySpec(HexFormat.of().parseHex(keyHex), "HmacSHA256");
        this.timeout = timeout;
        this.mapper = mapper;
        this.reader = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);
        this.minimum = minimum;
        this.threshold = threshold;
        this.client = HttpClient.newBuilder().connectTimeout(connectionTimeout)
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    private record WireObservation(UUID attemptId, String topicId, double score, long durationMs, String occurredAt) {}
    private record WireRequest(int schemaVersion, UUID requestId, UUID studentId, UUID subjectId,
                               String modelVersion, int maxRecommendations, List<WireObservation> observations) {}

    @Override
    public Analysis analyze(UUID student, UUID subject, List<Observation> observations, int maxRecommendations) {
        var requestId = UUID.randomUUID();
        var payload = new WireRequest(1, requestId, pseudonym("student", student), pseudonym("subject", subject),
                BASELINE, maxRecommendations, observations.stream().map(item -> new WireObservation(
                pseudonym("attempt", item.attemptId()), item.topicId(), item.score(), item.durationMs(),
                item.occurredAt().toString())).toList());
        var request = HttpRequest.newBuilder(endpoint).timeout(timeout)
                .header("Authorization", "Bearer " + token)
                .header("X-Request-Id", requestId.toString())
                .header("Accept", "application/json")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();
        var bytes = new ByteArrayOutputStream();
        var pending = client.sendAsync(request, response -> {
            if (response.statusCode() != 200) return BodySubscribers.replacing(new byte[0]);
            return BodySubscribers.mapping(BodySubscribers.ofByteArrayConsumer(chunk -> chunk.ifPresent(part -> {
                if (part.length > MAX_RESPONSE_BYTES - bytes.size()) throw new IllegalArgumentException("Response too large");
                bytes.writeBytes(part);
            })), ignored -> bytes.toByteArray());
        });
        try {
            var response = pending.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
            require(response.statusCode() == 200, "http_" + response.statusCode());
            var mediaType = response.headers().firstValue("Content-Type").orElse("").split(";", 2)[0].trim();
            require("application/json".equalsIgnoreCase(mediaType), "content_type");
            require(response.headers().allValues("X-Request-Id").equals(List.of(requestId.toString())), "correlation_header");
            return decode(reader.readTree(response.body()), payload);
        } catch (TimeoutException elapsed) {
            pending.cancel(true);
            throw unavailable(requestId, "timeout");
        } catch (InterruptedException interrupted) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw unavailable(requestId, "interrupted");
        } catch (ExecutionException transport) {
            throw unavailable(requestId, "transport");
        } catch (JacksonException | IllegalArgumentException | DateTimeParseException invalid) {
            throw unavailable(requestId, "invalid_response");
        }
    }

    private Analysis decode(JsonNode root, WireRequest request) {
        fields(root, RESPONSE_FIELDS);
        require(integer(root, "schemaVersion") == 1 && text(root, "requestId").equals(request.requestId().toString())
                && text(root, "studentId").equals(request.studentId().toString())
                && text(root, "subjectId").equals(request.subjectId().toString())
                && text(root, "modelVersion").equals(BASELINE), "contract");
        require(integer(root, "minimumObservations") == minimum
                && number(root, "successThreshold") == threshold, "model_parameters");
        String analyzedAt = text(root, "analyzedAt");
        require(analyzedAt.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?Z"), "analyzed_at");

        var expected = request.observations().stream().collect(Collectors.groupingBy(WireObservation::topicId));
        var difficulties = root.path("difficulties");
        require(difficulties.isArray() && difficulties.size() == expected.size(), "topics");
        Map<String, Evidence> evidence = new LinkedHashMap<>();
        for (var item : difficulties) {
            fields(item, EVIDENCE_FIELDS);
            String id = text(item, "topicId");
            var observations = expected.get(id);
            require(observations != null && !evidence.containsKey(id), "topic_id");
            int count = integer(item, "observationCount");
            require(count == observations.size(), "observation_count");
            var status = EvidenceStatus.valueOf(text(item, "status"));
            var failed = observations.stream().filter(row -> row.score() < threshold).count();
            var expectedStatus = count < minimum ? EvidenceStatus.INSUFFICIENT_EVIDENCE
                    : failed == 0 ? EvidenceStatus.SATISFACTORY : EvidenceStatus.OBSERVED_DIFFICULTY;
            require(status == expectedStatus, "evidence_status");
            Double rate = null;
            if (status == EvidenceStatus.INSUFFICIENT_EVIDENCE) {
                require(item.path("difficultyScore").isNull(), "insufficient_score");
            } else {
                rate = number(item, "difficultyScore");
                require(rate >= 0 && rate <= 1 && Math.abs(rate - ((double) failed / count)) <= 0.000000500001,
                        "difficulty_score");
            }
            evidence.put(id, new Evidence(id, status, count, rate, explanation(item)));
        }
        boolean insufficient = evidence.values().stream().allMatch(item -> item.status() == EvidenceStatus.INSUFFICIENT_EVIDENCE);
        require(root.path("insufficientEvidence").isBoolean()
                && root.path("insufficientEvidence").booleanValue() == insufficient, "global_evidence");

        var ordered = evidence.values().stream().sorted(Comparator.comparing(HttpLearningAnalyzer::action)
                .thenComparingDouble(item -> item.difficultyScore() == null ? 0 : -item.difficultyScore())
                .thenComparing(Evidence::topicId)).limit(request.maxRecommendations()).toList();
        var recommendations = root.path("recommendations");
        require(recommendations.isArray() && recommendations.size() == ordered.size(), "recommendations");
        List<Recommendation> validated = new ArrayList<>();
        for (int index = 0; index < ordered.size(); index++) {
            var item = recommendations.get(index);
            fields(item, RECOMMENDATION_FIELDS);
            var expectedTopic = ordered.get(index);
            var action = action(expectedTopic);
            require(text(item, "topicId").equals(expectedTopic.topicId())
                    && integer(item, "priority") == index + 1
                    && text(item, "action").equals(action.name())
                    && text(item, "reasonCode").equals(expectedTopic.status().name())
                    && integer(item, "observationCount") == expectedTopic.observationCount()
                    && explanation(item).equals(expectedTopic.explanation()), "recommendation");
            validated.add(new Recommendation(expectedTopic.topicId(), index + 1, action,
                    expectedTopic.status(), expectedTopic.explanation(), expectedTopic.observationCount()));
        }
        return new Analysis(Instant.parse(analyzedAt), List.copyOf(evidence.values()), List.copyOf(validated));
    }

    private static Action action(Evidence item) {
        return switch (item.status()) {
            case SATISFACTORY -> Action.MAINTAIN_LEVEL;
            case INSUFFICIENT_EVIDENCE -> Action.COLLECT_EVIDENCE;
            case OBSERVED_DIFFICULTY -> item.difficultyScore() >= 0.5 ? Action.PRACTICE_TOPIC : Action.REVIEW_TOPIC;
        };
    }

    private UUID pseudonym(String scope, UUID id) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(pseudonymKey);
            mac.update(("siare-learning-v1:" + scope + ":").getBytes(StandardCharsets.US_ASCII));
            var bytes = mac.doFinal(id.toString().getBytes(StandardCharsets.US_ASCII));
            bytes[6] = (byte) ((bytes[6] & 0x0f) | 0x80);
            bytes[8] = (byte) ((bytes[8] & 0x3f) | 0x80);
            var buffer = ByteBuffer.wrap(bytes);
            return new UUID(buffer.getLong(), buffer.getLong());
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static void fields(JsonNode node, Set<String> allowed) {
        require(node != null && node.isObject() && node.size() == allowed.size()
                && allowed.stream().allMatch(node::has), "fields");
    }

    private static String text(JsonNode node, String name) {
        var value = node.path(name);
        require(value.isTextual(), name);
        return value.asText();
    }

    private static String explanation(JsonNode node) {
        var value = text(node, "explanation");
        require(!value.isBlank() && value.length() <= 240 && value.codePoints().noneMatch(Character::isISOControl), "explanation");
        return value;
    }

    private static int integer(JsonNode node, String name) {
        var value = node.path(name);
        require(value.isIntegralNumber() && value.canConvertToInt(), name);
        return value.intValue();
    }

    private static double number(JsonNode node, String name) {
        var value = node.path(name);
        require(value.isNumber() && Double.isFinite(value.doubleValue()), name);
        return value.doubleValue();
    }

    private static void require(boolean valid, String field) {
        if (!valid) throw new IllegalArgumentException(field);
    }

    private static LearningUnavailable unavailable(UUID requestId, String reason) {
        LOG.warn("Learning requestId={} outcome={}", requestId, reason);
        return new LearningUnavailable();
    }
}
