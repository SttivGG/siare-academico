package com.siare.core.infrastructure.adapter.out.progress;

import com.siare.core.domain.activity.AttemptEvent;
import java.time.Instant;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

record AttemptAcknowledgement(int schemaVersion, UUID requestId, UUID eventId, UUID attemptId,
                              String status, Instant recordedAt, String analyticsStatus) {
    static AttemptAcknowledgement parse(JsonNode body, UUID requestId, AttemptEvent event) {
        if (body == null || !body.isObject() || body.size() != 7
                || !body.path("schemaVersion").isIntegralNumber() || !body.path("schemaVersion").canConvertToInt()
                || body.path("schemaVersion").intValue() != 1
                || !matches(body, "requestId", requestId.toString())
                || !matches(body, "eventId", event.eventId().toString())
                || !matches(body, "attemptId", event.attemptId().toString())
                || !matches(body, "status", "RECORDED") || !matches(body, "analyticsStatus", "PENDING")) {
            throw new IllegalArgumentException("Unexpected acknowledgement");
        }
        String recorded = body.path("recordedAt").textValue();
        if (recorded == null || !recorded.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z")) {
            throw new IllegalArgumentException("Invalid recording date");
        }
        Instant instant = Instant.parse(recorded);
        if (!new java.time.format.DateTimeFormatterBuilder().appendInstant(3).toFormatter().format(instant).equals(recorded)) {
            throw new IllegalArgumentException("Non-canonical recording date");
        }
        return new AttemptAcknowledgement(1, requestId, event.eventId(), event.attemptId(), "RECORDED", instant, "PENDING");
    }

    private static boolean matches(JsonNode body, String key, String expected) {
        return expected.equals(body.path(key).textValue());
    }
}
