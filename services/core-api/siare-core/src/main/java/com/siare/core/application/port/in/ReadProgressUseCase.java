package com.siare.core.application.port.in;

import com.siare.core.domain.progress.Progress.*;
import java.time.Instant;
import java.util.UUID;

public interface ReadProgressUseCase {
    Summary progress(UUID student, UUID subject, int limit, String cursor);
    Analytics indicators(UUID student, UUID subject, Instant from, Instant to);
}
