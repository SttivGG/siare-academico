package com.siare.core.infrastructure.adapter.out.progress;

import com.siare.core.domain.progress.ProgressUnavailable;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse.BodySubscribers;
import java.time.Duration;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;

public final class ProgressHttpClient {
    private static final Logger LOG = LoggerFactory.getLogger(ProgressHttpClient.class);
    private static final int MAX_BODY_BYTES = 256 * 1024;

    private final HttpClient client;
    private final URI base;
    private final String token;
    private final Duration timeout;
    private final ObjectReader reader;

    public ProgressHttpClient(URI base, String token, Duration connectionTimeout, Duration timeout, ObjectMapper mapper) {
        if (!("http".equals(base.getScheme()) || "https".equals(base.getScheme())) || base.getHost() == null
                || base.getUserInfo() != null || base.getQuery() != null || base.getFragment() != null
                || !(base.getPath().isEmpty() || "/".equals(base.getPath()))) {
            throw new IllegalArgumentException("La URL de progreso debe ser un origen HTTP.");
        }
        if (!token.isEmpty() && !token.matches("[!-~]{32,}")) {
            throw new IllegalArgumentException("La credencial de progreso requiere al menos 32 caracteres ASCII visibles.");
        }
        this.base = base;
        this.token = token;
        this.timeout = timeout;
        this.client = HttpClient.newBuilder().connectTimeout(connectionTimeout).followRedirects(HttpClient.Redirect.NEVER).build();
        this.reader = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY);
    }

    record Reply(int status, UUID requestId, JsonNode body) {}

    Reply exchange(String path, String operation, String payload, UUID eventId) {
        UUID requestId = UUID.randomUUID();
        if (token.isEmpty()) throw failure(operation, requestId, "unconfigured");
        var request = HttpRequest.newBuilder(base.resolve(path)).timeout(timeout)
                .header("Authorization", "Bearer " + token)
                .header("X-Request-Id", requestId.toString())
                .header("Accept", "application/json");
        if (payload == null) {
            request.GET();
        } else {
            request.header("Idempotency-Key", eventId.toString()).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(payload));
        }

        var body = new ByteArrayOutputStream();
        var pending = client.sendAsync(request.build(), info -> {
            if (info.statusCode() != 200 && !(payload != null && info.statusCode() == 201)) {
                return BodySubscribers.replacing(new byte[0]);
            }
            return BodySubscribers.mapping(BodySubscribers.ofByteArrayConsumer(chunk -> chunk.ifPresent(bytes -> {
                if (bytes.length > MAX_BODY_BYTES - body.size()) throw new IllegalArgumentException("Progress response too large");
                body.writeBytes(bytes);
            })), unused -> body.toByteArray());
        });
        try {
            // HttpRequest.timeout alone may end at response headers. Bound the complete body as well.
            var response = pending.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
            int status = response.statusCode();
            if (status != 200 && !(payload != null && status == 201)) {
                throw failure(operation, requestId, "http_" + status);
            }
            var contentType = response.headers().firstValue("Content-Type").orElse("");
            if (!"application/json".equals(contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT))) {
                throw failure(operation, requestId, "invalid_content_type");
            }
            return new Reply(status, requestId, reader.readTree(response.body()));
        } catch (TimeoutException timeoutFailure) {
            pending.cancel(true);
            throw failure(operation, requestId, "timeout");
        } catch (InterruptedException interrupted) {
            pending.cancel(true);
            Thread.currentThread().interrupt();
            throw failure(operation, requestId, "interrupted");
        } catch (ExecutionException transportFailure) {
            throw failure(operation, requestId, transportFailure.getCause() instanceof java.net.http.HttpTimeoutException
                    ? "timeout" : "transport");
        } catch (tools.jackson.core.JacksonException invalidJson) {
            throw failure(operation, requestId, "invalid_json");
        }
    }

    static ProgressUnavailable failure(String operation, UUID requestId, String reason) {
        LOG.warn("Progress operation={} requestId={} outcome={}", operation, requestId, reason);
        return new ProgressUnavailable();
    }
}
