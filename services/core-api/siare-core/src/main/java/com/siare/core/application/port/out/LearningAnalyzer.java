package com.siare.core.application.port.out;

import com.siare.core.domain.learning.Learning.Analysis;
import com.siare.core.domain.learning.Learning.Observation;
import java.util.List;
import java.util.UUID;

public interface LearningAnalyzer {
    Analysis analyze(UUID student, UUID subject, List<Observation> observations, int maxRecommendations);
}
