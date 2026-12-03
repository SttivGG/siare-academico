package com.siare.core.application.port.out;

import java.time.Instant;
import java.util.UUID;

public interface AcademicAttemptCounts {
    boolean exists(UUID student, UUID subject);
    long count(UUID student, UUID subject, Instant from, Instant to);
}
