package com.siare.core.domain.learning;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class Learning {
    public static final String BASELINE = "baseline-error-rate-v1";

    private Learning() {}

    public enum Availability { AVAILABLE, INSUFFICIENT_EVIDENCE, UNAVAILABLE }
    public enum EvidenceStatus { SATISFACTORY, OBSERVED_DIFFICULTY, INSUFFICIENT_EVIDENCE }
    public enum Action { PRACTICE_TOPIC, REVIEW_TOPIC, COLLECT_EVIDENCE, MAINTAIN_LEVEL }

    public record Attempt(UUID attemptId, UUID activityId, String topic, double score,
                          long durationMs, Instant occurredAt) {}
    public record Observation(UUID attemptId, String topicId, double score, long durationMs,
                              Instant occurredAt) {}
    public record Evidence(String topicId, EvidenceStatus status, int observationCount,
                           Double difficultyScore, String explanation) {}
    public record Recommendation(String topicId, int priority, Action action, EvidenceStatus reasonCode,
                                 String explanation, int observationCount) {}
    public record Analysis(Instant analyzedAt, List<Evidence> difficulties, List<Recommendation> recommendations) {}
    public record Topic(String topicId, String topic, UUID activityId, EvidenceStatus status,
                        int observationCount, Double difficultyScore, String explanation) {}
    public record Recommendations(Availability status, String modelVersion, Instant analyzedAt,
                                  int minimumObservations, double successThreshold, int windowDays,
                                  int observationCount, List<Topic> topics, List<Recommendation> recommendations) {}
}
