package com.siare.core.application.service;

import com.siare.core.application.port.in.ReadLearningUseCase;
import com.siare.core.application.port.in.SubjectUseCase;
import com.siare.core.application.port.out.LearningAnalyzer;
import com.siare.core.application.port.out.LearningHistory;
import com.siare.core.domain.learning.Learning.*;
import com.siare.core.domain.learning.LearningUnavailable;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import static com.siare.core.domain.learning.Learning.BASELINE;

public final class ReadLearningService implements ReadLearningUseCase {
    private final SubjectUseCase subjects;
    private final LearningHistory history;
    private final LearningAnalyzer analyzer;
    private final Clock clock;
    private final int windowDays;
    private final int limit;
    private final int minimum;
    private final double threshold;

    public ReadLearningService(SubjectUseCase subjects, LearningHistory history, LearningAnalyzer analyzer,
                               Clock clock, int windowDays, int limit, int minimum, double threshold) {
        this.subjects = subjects;
        this.history = history;
        this.analyzer = analyzer;
        this.clock = clock;
        this.windowDays = windowDays;
        this.limit = limit;
        this.minimum = minimum;
        this.threshold = threshold;
    }

    @Override
    public Recommendations recommendations(UUID student, UUID subject) {
        subjects.get(student, subject);
        var now = clock.instant();
        try {
            var attempts = history.recent(student, subject, now.minus(Duration.ofDays(windowDays)), now, limit);
            Map<String, Attempt> topics = new HashMap<>();
            List<Observation> observations = new ArrayList<>();
            for (var attempt : attempts) {
                var canonical = Normalizer.normalize(attempt.topic().strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFC);
                if (canonical.isBlank()) continue;
                var id = topicId(subject, canonical);
                topics.putIfAbsent(id, attempt);
                observations.add(new Observation(attempt.attemptId(), id, attempt.score(),
                        attempt.durationMs(), attempt.occurredAt()));
            }
            if (observations.isEmpty()) return empty(Availability.INSUFFICIENT_EVIDENCE);
            var analysis = analyzer.analyze(student, subject, observations, 10);
            var evidence = analysis.difficulties().stream().map(result -> {
                var source = topics.get(result.topicId());
                return new Topic(result.topicId(), source.topic(), source.activityId(), result.status(),
                        result.observationCount(), result.difficultyScore(), result.explanation());
            }).toList();
            var status = evidence.stream().allMatch(t -> t.status() == EvidenceStatus.INSUFFICIENT_EVIDENCE)
                    ? Availability.INSUFFICIENT_EVIDENCE : Availability.AVAILABLE;
            return new Recommendations(status, BASELINE, analysis.analyzedAt(), minimum, threshold, windowDays,
                    observations.size(), evidence, analysis.recommendations());
        } catch (LearningUnavailable unavailable) {
            return empty(Availability.UNAVAILABLE);
        }
    }

    private Recommendations empty(Availability status) {
        return new Recommendations(status, BASELINE, null, minimum, threshold, windowDays, 0, List.of(), List.of());
    }

    private static String topicId(UUID subject, String canonical) {
        try {
            var key = (subject + ":" + canonical).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
