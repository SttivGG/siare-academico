package com.siare.core.infrastructure.adapter.out.progress;

import com.siare.core.application.port.out.ProgressReader;
import com.siare.core.domain.progress.Progress.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public final class HttpProgressReader implements ProgressReader {
    private final ProgressHttpClient client;

    public HttpProgressReader(ProgressHttpClient client) {
        this.client = client;
    }

    @Override
    public Page progress(UUID student, UUID subject, int limit, String cursor) {
        String path = path(student, subject, "progress") + "&limit=" + limit
                + (cursor == null ? "" : "&cursor=" + cursor);
        var reply = client.exchange(path, "progress", null, null);
        try {
            var body = envelope(reply, student, subject);
            var rows = body.path("items");
            if (!rows.isArray() || rows.size() > limit) throw new IllegalArgumentException();
            var items = new ArrayList<Activity>();
            for (var row : rows) {
                String rawId = text(row, "activityId");
                UUID activity = UUID.fromString(rawId);
                if (!activity.toString().equals(rawId)) throw new IllegalArgumentException();
                long count = integer(row, "attemptCount");
                if (count == 0) throw new IllegalArgumentException();
                items.add(new Activity(activity, count, score(row, "bestScore"), score(row, "lastScore"),
                        Instant.parse(text(row, "lastAttemptAt"))));
            }
            var tail = body.path("nextCursor");
            String next = tail.isNull() ? null : text(body, "nextCursor");
            if (next != null) {
                if (items.isEmpty() || items.size() != limit) throw new IllegalArgumentException();
                var key = student + "." + subject + "." + items.getLast().activityId();
                var expected = java.util.Base64.getUrlEncoder().withoutPadding()
                        .encodeToString(key.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
                if (!expected.equals(next)) throw new IllegalArgumentException();
            }
            return new Page(List.copyOf(items), next, Instant.parse(text(body, "asOf")));
        } catch (IllegalArgumentException | java.time.DateTimeException invalid) {
            throw ProgressHttpClient.failure("progress", reply.requestId(), "invalid_response");
        }
    }

    @Override
    public Indicators indicators(UUID student, UUID subject, Instant from, Instant to) {
        String path = path(student, subject, "indicators") + "&from=" + from + "&to=" + to;
        var reply = client.exchange(path, "indicators", null, null);
        try {
            var body = envelope(reply, student, subject);
            if (!from.equals(Instant.parse(text(body, "from"))) || !to.equals(Instant.parse(text(body, "to")))) {
                throw new IllegalArgumentException();
            }
            long count = integer(body, "attemptCount");
            long duration = integer(body, "totalDurationMs");
            if (count == 0) {
                if (duration != 0 || !body.path("averageScore").isNull()
                        || !body.path("asOf").isNull() || !body.path("ingestionLagMs").isNull()) {
                    throw new IllegalArgumentException();
                }
                return new Indicators(0, null, 0, null, null);
            }
            return new Indicators(count, score(body, "averageScore"), duration, Instant.parse(text(body, "asOf")),
                    integer(body, "ingestionLagMs"));
        } catch (IllegalArgumentException | java.time.DateTimeException invalid) {
            throw ProgressHttpClient.failure("indicators", reply.requestId(), "invalid_response");
        }
    }

    private static String path(UUID student, UUID subject, String resource) {
        return "/internal/v1/students/" + student + "/" + resource + "?subjectId=" + subject;
    }

    private static JsonNode envelope(ProgressHttpClient.Reply reply, UUID student, UUID subject) {
        var body = reply.body();
        if (body == null || !body.isObject() || integer(body, "schemaVersion") != 1
                || !reply.requestId().toString().equals(text(body, "requestId"))
                || !student.toString().equals(text(body, "studentId")) || !subject.toString().equals(text(body, "subjectId"))) {
            throw new IllegalArgumentException();
        }
        return body;
    }

    private static String text(JsonNode body, String key) {
        String value = body.path(key).textValue();
        if (value == null) throw new IllegalArgumentException();
        return value;
    }

    private static long integer(JsonNode body, String key) {
        var value = body.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() < 0) throw new IllegalArgumentException();
        return value.longValue();
    }

    private static double score(JsonNode body, String key) {
        var node = body.path(key);
        double numeric = node.doubleValue();
        if (!node.isNumber() || !Double.isFinite(numeric) || numeric < 0 || numeric > 1) throw new IllegalArgumentException();
        return numeric;
    }
}
