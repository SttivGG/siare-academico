package com.siare.core.application.port.out;

import com.siare.core.domain.progress.Progress.*;
import java.time.Instant;
import java.util.UUID;

public interface ProgressReader {
    Page progress(UUID student, UUID subject, int limit, String cursor);
    Indicators indicators(UUID student, UUID subject, Instant from, Instant to);
}
