package com.siare.core;

import com.siare.core.domain.learning.Learning.*;
import com.siare.core.domain.learning.LearningUnavailable;
import com.siare.core.infrastructure.adapter.out.learning.HttpLearningAnalyzer;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

class LearningTransportTests {
    private static final UUID STUDENT = UUID.randomUUID();
    private static final UUID SUBJECT = UUID.randomUUID();
    private static final Instant AT = Instant.parse("2026-11-29T10:00:00Z");
    private static final String TOPIC = "1".repeat(64);
    private final ObjectMapper mapper = new ObjectMapper();
    private final List<Observation> history = List.of(new Observation(UUID.randomUUID(), TOPIC, 0.9, 100, AT));
    private HttpServer server;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void exchangesBoundedPseudonymousObservations() {
        server.createContext("/internal/v1/learning/analyses", exchange -> {
            var input = request(exchange);
            assertEquals(7, input.size());
            assertEquals(1, input.path("schemaVersion").intValue());
            assertEquals(input.path("requestId").asText(), exchange.getRequestHeaders().getFirst("X-Request-Id"));
            assertEquals("Bearer " + "a".repeat(64), exchange.getRequestHeaders().getFirst("Authorization"));
            assertEquals("baseline-error-rate-v1", input.path("modelVersion").asText());
            assertNotEquals(STUDENT.toString(), input.path("studentId").asText());
            assertNotEquals(SUBJECT.toString(), input.path("subjectId").asText());
            var observation = input.path("observations").get(0);
            assertEquals(5, observation.size());
            assertEquals(AT.toString(), observation.path("occurredAt").asText());
            assertNotEquals(history.getFirst().attemptId().toString(), observation.path("attemptId").asText());
            reply(exchange, input, body(input));
        });

        var result = analyzer(2000).analyze(STUDENT, SUBJECT, history, 10);
        assertEquals(AT, result.analyzedAt());
        assertEquals(EvidenceStatus.INSUFFICIENT_EVIDENCE, result.difficulties().getFirst().status());
        assertEquals(Action.COLLECT_EVIDENCE, result.recommendations().getFirst().action());
    }

    @Test
    void rejectsInvalidFieldsCountsAndCorrelation() {
        server.createContext("/internal/v1/learning/analyses", exchange -> {
            var input = request(exchange);
            var data = body(input);
            int mode = input.path("maxRecommendations").intValue();
            switch (mode) {
                case 1 -> data.put("schemaVersion", true);
                case 2 -> data.put("requestId", UUID.randomUUID());
                case 3 -> data.put("minimumObservations", 3);
                case 4 -> data.put("extra", "invalid");
                case 5 -> data.put("difficulties", List.of());
                default -> data.put("recommendations", List.of());
            }
            reply(exchange, input, data);
        });
        for (int mode = 1; mode <= 6; mode++) {
            final int requestedMaximum = mode;
            assertThrows(LearningUnavailable.class,
                    () -> analyzer(2000).analyze(STUDENT, SUBJECT, history, requestedMaximum));
        }
    }

    @Test
    void boundsResponseTimeAfterHeaders() {
        server.createContext("/internal/v1/learning/analyses", exchange -> {
            var input = request(exchange);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.getResponseHeaders().set("X-Request-Id", input.path("requestId").asText());
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().write('{');
            exchange.getResponseBody().flush();
            try {
                Thread.sleep(1500);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        var client = analyzer(250);
        var start = System.nanoTime();
        assertThrows(LearningUnavailable.class, () -> client.analyze(STUDENT, SUBJECT, history, 10));
        assertTrue(Duration.ofNanos(System.nanoTime() - start).toMillis() < 1400);
    }

    private HttpLearningAnalyzer analyzer(long milliseconds) {
        var uri = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
        return new HttpLearningAnalyzer(uri, "a".repeat(64), "f".repeat(64),
                Duration.ofMillis(200), Duration.ofMillis(milliseconds), mapper, 5, 0.7);
    }

    private JsonNode request(HttpExchange exchange) throws IOException {
        return mapper.readTree(exchange.getRequestBody().readAllBytes());
    }

    private static Map<String, Object> body(JsonNode input) {
        Map<String, Object> result = new HashMap<>();
        for (var key : List.of("requestId", "schemaVersion", "studentId", "subjectId", "modelVersion")) {
            result.put(key, input.path(key));
        }
        result.put("minimumObservations", 5);
        result.put("successThreshold", 0.7);
        result.put("analyzedAt", AT.toString());
        result.put("insufficientEvidence", true);
        Map<String, Object> topic = new HashMap<>(Map.of("topicId", TOPIC, "status", "INSUFFICIENT_EVIDENCE",
                "observationCount", 1, "explanation", "Completa más intentos."));
        topic.put("difficultyScore", null);
        result.put("difficulties", List.of(topic));
        result.put("recommendations", List.of(Map.of("topicId", TOPIC, "priority", 1, "observationCount", 1,
                "action", "COLLECT_EVIDENCE", "reasonCode", "INSUFFICIENT_EVIDENCE", "explanation", "Completa más intentos.")));
        return result;
    }

    private void reply(HttpExchange exchange, JsonNode request, Map<String, Object> body) throws IOException {
        var response = mapper.writeValueAsBytes(body);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.getResponseHeaders().set("X-Request-Id", request.path("requestId").asText());
        exchange.sendResponseHeaders(200, response.length);
        try (var stream = exchange.getResponseBody()) {
            stream.write(response);
        }
    }
}
