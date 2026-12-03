package com.siare.core;

import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.activity.AttemptEvent;
import com.siare.core.domain.progress.ProgressUnavailable;
import com.siare.core.infrastructure.adapter.out.progress.*;
import java.net.URI;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import static org.assertj.core.api.Assertions.*;

@EnabledIfSystemProperty(named = "siare.test.progress-express", matches = "true")
class ProgressExpressIntegrationTests {
    @Test
    void springUsesTheRealExpressRoutesOverLoopback() throws Exception {
        var path = Path.of("../../progress-api/test/h7-spring-fixture.mjs").toAbsolutePath().normalize();
        var process = new ProcessBuilder("node", path.toString()).redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try {
            String port = process.inputReader().readLine();
            assertThat(port).matches("[0-9]+");
            var base = URI.create("http://127.0.0.1:" + port);
            var json = ProgressTransportTests.JSON;
            var client = new ProgressHttpClient(base, ProgressTransportTests.TOKEN, Duration.ofSeconds(1), Duration.ofSeconds(3), json);
            var publisher = new HttpAttemptEventPublisher(client, json);
            var event = new AttemptEvent(1, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                    UUID.randomUUID(), ActivityFamily.QUIZ, "ATTEMPT_EVALUATED", 0.75, 517, ProgressTransportTests.NOW, "core-api");
            publisher.publish(event); // 201
            publisher.publish(event); // 200
            var reader = new HttpProgressReader(client);
            var page = reader.progress(event.studentId(), event.subjectId(), 20, null);
            assertThat(page.items()).singleElement().satisfies(item -> {
                assertThat(item.activityId()).isEqualTo(event.activityId());
                assertThat(item.attemptCount()).isEqualTo(1);
                assertThat(item.lastAttemptAt()).isEqualTo(event.occurredAt());
            });
            var from = Instant.parse("2026-11-30T00:00:00Z");
            assertThat(reader.indicators(event.studentId(), event.subjectId(), from, from.plusSeconds(86400)).attemptCount()).isZero();
            var wrongClient = new ProgressHttpClient(base, "x".repeat(40), Duration.ofSeconds(1), Duration.ofSeconds(3), json);
            assertThatThrownBy(() -> new HttpAttemptEventPublisher(wrongClient, json).publish(event)).isInstanceOf(ProgressUnavailable.class);
            var anonymous = java.net.http.HttpRequest.newBuilder(base.resolve("/internal/v1/attempts"))
                    .header("X-Request-Id", UUID.randomUUID().toString()).timeout(Duration.ofSeconds(2))
                    .POST(java.net.http.HttpRequest.BodyPublishers.noBody()).build();
            try (var bare = java.net.http.HttpClient.newHttpClient()) {
                assertThat(bare.send(anonymous, java.net.http.HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(401);
            }
            var conflict = new AttemptEvent(1, event.eventId(), event.attemptId(), event.studentId(), event.subjectId(),
                    event.activityId(), event.activityType(), event.eventType(), 0.5, event.durationMs(), event.occurredAt(), event.source());
            assertThatThrownBy(() -> publisher.publish(conflict)).isInstanceOf(ProgressUnavailable.class);
        } finally {
            process.destroy();
            if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly();
        }
    }
}
