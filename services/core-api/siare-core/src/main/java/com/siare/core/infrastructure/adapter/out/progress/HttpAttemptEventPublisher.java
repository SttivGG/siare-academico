package com.siare.core.infrastructure.adapter.out.progress;

import com.siare.core.application.port.out.AttemptEventPublisher;
import com.siare.core.domain.activity.AttemptEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

public final class HttpAttemptEventPublisher implements AttemptEventPublisher {
    private static final Logger LOG = LoggerFactory.getLogger(HttpAttemptEventPublisher.class);
    private final ProgressHttpClient client;
    private final ObjectMapper mapper;

    public HttpAttemptEventPublisher(ProgressHttpClient client, ObjectMapper mapper) {
        this.client = client;
        this.mapper = mapper;
    }

    @Override
    public void publish(AttemptEvent event) {
        // Keep the original record and its exact Instant, independent of the application's date mapper.
        var payload = mapper.valueToTree(event);
        if (!(payload instanceof tools.jackson.databind.node.ObjectNode json)) {
            throw new IllegalStateException("Attempt event must serialize to an object");
        }
        json.put("occurredAt", event.occurredAt().toString());
        var response = client.exchange("/internal/v1/attempts", "delivery", mapper.writeValueAsString(json), event.eventId());
        try {
            AttemptAcknowledgement.parse(response.body(), response.requestId(), event);
        } catch (IllegalArgumentException | java.time.DateTimeException invalid) {
            throw ProgressHttpClient.failure("delivery", response.requestId(), "invalid_acknowledgement");
        }
        LOG.info("Progress operation=delivery requestId={} outcome=acknowledged status={}", response.requestId(), response.status());
    }
}
