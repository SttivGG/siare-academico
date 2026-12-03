package com.siare.core.domain.progress;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class Progress {
    private Progress() {}

    public enum Status { NO_DATA, AVAILABLE, PENDING_INGESTION }

    public record Activity(UUID activityId, long attemptCount, double bestScore, double lastScore, Instant lastAttemptAt) {}
    public record Page(List<Activity> items, String nextCursor, Instant asOf) {}
    public record Indicators(long attemptCount, Double averageScore, long totalDurationMs, Instant asOf, Long ingestionLagMs) {}
    public record Summary(Status status, List<Activity> items, String nextCursor, Instant asOf) {}
    public record Analytics(Status status, Instant from, Instant to, Indicators indicators) {}
}
