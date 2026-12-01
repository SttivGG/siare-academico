package com.siare.core.application.port.in;

import com.siare.core.domain.learning.Learning.Recommendations;
import java.util.UUID;

public interface ReadLearningUseCase {
    Recommendations recommendations(UUID student, UUID subject);
}
