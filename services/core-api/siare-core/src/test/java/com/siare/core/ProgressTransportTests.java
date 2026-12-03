package com.siare.core;

import com.siare.core.application.port.out.AttemptOutbox;
import com.siare.core.application.service.AttemptOutboxDispatcher;
import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.activity.AttemptEvent;
import com.siare.core.domain.progress.ProgressUnavailable;
import com.siare.core.infrastructure.adapter.out.progress.HttpAttemptEventPublisher;
import com.siare.core.infrastructure.adapter.out.progress.ProgressHttpClient;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProgressTransportTests {
    static final String TOKEN = "t".repeat(40);
    static final Instant NOW = Instant.parse("2026-11-30T19:04:01.123456789Z");
    static final JsonMapper JSON = JsonMapper.builder().build();
    final AttemptEvent event = new AttemptEvent(1, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
            UUID.randomUUID(), UUID.randomUUID(), ActivityFamily.QUIZ, "ATTEMPT_EVALUATED", 0.75, 517, NOW, "core-api");
    final AtomicReference<String> body = new AtomicReference<>();
    final AtomicReference<String> auth = new AtomicReference<>();
    final AtomicReference<String> idempotency = new AtomicReference<>();
    final AtomicReference<String> receiptRequestId = new AtomicReference<>();
    final AtomicReference<String> sentContentType = new AtomicReference<>();
    HttpServer server;
    URI base;

    @BeforeEach
    void listen() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        base = URI.create("http://127.0.0.1:" + server.getAddress().getPort());
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void respond(int status, String behavior) {
        server.createContext("/internal/v1/attempts", exchange -> {
            try (exchange) {
                body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                var headers = exchange.getRequestHeaders();
                auth.set(headers.getFirst("Authorization"));
                idempotency.set(headers.getFirst("Idempotency-Key"));
                receiptRequestId.set(headers.getFirst("X-Request-Id"));
                sentContentType.set(headers.getFirst("Content-Type"));
                var ack = JSON.createObjectNode().put("schemaVersion", 1).put("requestId", receiptRequestId.get())
                        .put("eventId", event.eventId().toString()).put("attemptId", event.attemptId().toString())
                        .put("status", "RECORDED").put("recordedAt", "2026-11-30T19:04:02.001Z").put("analyticsStatus", "PENDING");
                switch (behavior) {
                    case "eventId", "attemptId", "requestId" -> ack.put(behavior, UUID.randomUUID().toString());
                    case "recordedAt" -> ack.put(behavior, "2026-11-30T19:04:02.001+00:00");
                    case "schemaVersion" -> ack.put(behavior, "1");
                    case "unexpected" -> ack.put("topicId", "extra");
                    default -> { }
                }
                String json = switch (behavior) {
                    case "json" -> "{broken";
                    case "trailing" -> ack + " {}";
                    case "duplicate" -> ack.toString().replaceFirst("\\{", "{\\\"schemaVersion\\\":1,");
                    default -> ack.toString();
                };
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, bytes.length);
                if (behavior.equals("slowBody")) {
                    exchange.getResponseBody().write(bytes, 0, 1);
                    exchange.getResponseBody().flush();
                    try { Thread.sleep(2_000); }
                    catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
                    exchange.getResponseBody().write(bytes, 1, bytes.length - 1);
                } else {
                    exchange.getResponseBody().write(bytes);
                }
            }
        });
    }

    private HttpAttemptEventPublisher publisher(String token, long timeoutMs) {
        return new HttpAttemptEventPublisher(new ProgressHttpClient(base, token, Duration.ofMillis(100),
                Duration.ofMillis(timeoutMs), JSON), JSON);
    }

    private AttemptOutbox asOutbox(AttemptOutbox.Delivery delivery) {
        AttemptOutbox outbox = mock(AttemptOutbox.class);
        when(outbox.claim(NOW, 10)).thenReturn(List.of(delivery));
        return outbox;
    }

    @ParameterizedTest
    @ValueSource(ints = {201, 200})
    void onlyConfirmedDeliveryClearsLeaseAndPreservesUtcEvent(int status) {
        respond(status, "ok");
        var delivery = new AttemptOutbox.Delivery(event, UUID.randomUUID(), 1);
        var outbox = asOutbox(delivery);
        var sender = publisher(TOKEN, 2500);
        assertThat(new AttemptOutboxDispatcher(outbox, sender, Clock.fixed(NOW, ZoneOffset.UTC)).dispatch(10)).isEqualTo(1);
        verify(outbox).delivered(delivery, NOW);
        verify(outbox, never()).retry(any(), any());
        var request = JSON.readTree(body.get());
        assertThat(request.propertyNames()).containsExactlyInAnyOrder("schemaVersion", "eventId", "attemptId",
                "studentId", "subjectId", "activityId", "activityType", "eventType", "score", "durationMs", "occurredAt", "source");
        assertThat(request.path("occurredAt").textValue()).isEqualTo(NOW.toString());
        assertThat(request.path("eventId").textValue()).isEqualTo(event.eventId().toString());
        assertThat(request.path("attemptId").textValue()).isEqualTo(event.attemptId().toString());
        assertThat(auth.get()).isEqualTo("Bearer " + TOKEN);
        assertThat(sentContentType.get()).isEqualTo("application/json");
        assertThat(idempotency.get()).isEqualTo(event.eventId().toString());
        assertThat(UUID.fromString(receiptRequestId.get()).toString()).isEqualTo(receiptRequestId.get());
        String original = body.get();
        sender.publish(event);
        assertThat(body.get()).isEqualTo(original);
    }

    @ParameterizedTest
    @ValueSource(strings = {"eventId", "attemptId", "requestId", "recordedAt", "schemaVersion", "unexpected", "json", "trailing", "duplicate", "slowBody"})
    void badReceiptOrTimeoutRetriesTheSameLeasedEvent(String behavior) {
        respond(201, behavior);
        assertRetry(publisher(TOKEN, behavior.equals("slowBody") ? 400 : 2500));
    }

    @ParameterizedTest
    @ValueSource(ints = {202, 401, 409, 503})
    void nonAcknowledgementNeverDelivers(int status) {
        respond(status, "ok");
        assertRetry(publisher(TOKEN, 2500));
    }

    @Test
    void absentTokenNeverSendsAndTransportFailureRetries() {
        assertThatThrownBy(() -> publisher("", 1500).publish(event)).isInstanceOf(ProgressUnavailable.class);
        assertThat(body.get()).isNull();
        server.stop(0);
        assertRetry(publisher(TOKEN, 1500));
    }

    private void assertRetry(HttpAttemptEventPublisher sender) {
        var delivery = new AttemptOutbox.Delivery(event, UUID.randomUUID(), 1);
        var outbox = asOutbox(delivery);
        assertThat(new AttemptOutboxDispatcher(outbox, sender, Clock.fixed(NOW, ZoneOffset.UTC)).dispatch(10)).isZero();
        verify(outbox).retry(delivery, NOW.plusSeconds(10));
        verify(outbox, never()).delivered(any(), any());
    }
}
