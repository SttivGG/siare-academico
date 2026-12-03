package com.siare.core.application.port.out;

import com.siare.core.domain.learning.Learning.Attempt;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface LearningHistory {
    List<Attempt> recent(UUID student, UUID subject, Instant from, Instant to, int limit);
}
