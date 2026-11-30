package com.siare.core.application.service;

import com.siare.core.application.port.in.ReadProgressUseCase;
import com.siare.core.application.port.in.SubjectUseCase;
import com.siare.core.application.port.out.AcademicAttemptCounts;
import com.siare.core.application.port.out.ProgressReader;
import com.siare.core.domain.account.BusinessException;
import com.siare.core.domain.progress.Progress.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;
import static com.siare.core.domain.account.BusinessException.Kind.VALIDATION;

public final class ReadProgressService implements ReadProgressUseCase {
    private static final Instant EARLIEST = Instant.parse("1900-01-01T00:00:00Z");
    private static final Instant LATEST = Instant.parse("2300-01-01T00:00:00Z");
    private final SubjectUseCase subjects;
    private final AcademicAttemptCounts attempts;
    private final ProgressReader reader;

    public ReadProgressService(SubjectUseCase subjects, AcademicAttemptCounts attempts, ProgressReader reader) {
        this.subjects = subjects;
        this.attempts = attempts;
        this.reader = reader;
    }

    @Override
    public Summary progress(UUID student, UUID subject, int limit, String cursor) {
        subjects.get(student, subject);
        if (limit < 1 || limit > 100 || (cursor != null && !validCursor(student, subject, cursor))) {
            throw new BusinessException(VALIDATION, "Cursor o límite de página inválido.");
        }
        boolean attempted = attempts.exists(student, subject);
        var page = reader.progress(student, subject, limit, cursor);
        Status status = !page.items().isEmpty() || (cursor != null && attempted) ? Status.AVAILABLE
                : attempted ? Status.PENDING_INGESTION : Status.NO_DATA;
        return new Summary(status, page.items(), page.nextCursor(), page.asOf());
    }

    @Override
    public Analytics indicators(UUID student, UUID subject, Instant from, Instant to) {
        subjects.get(student, subject);
        if (from.isBefore(EARLIEST) || !to.isBefore(LATEST) || !from.isBefore(to)
                || Duration.between(from, to).compareTo(Duration.ofDays(31)) > 0
                || !from.equals(from.truncatedTo(ChronoUnit.MILLIS)) || !to.equals(to.truncatedTo(ChronoUnit.MILLIS))) {
            throw new BusinessException(VALIDATION, "Indica un intervalo UTC válido de hasta 31 días y precisión de milisegundos.");
        }
        // The window is half-open in both stores. Keep partial aggregates out of the public response.
        long expected = attempts.count(student, subject, from, to);
        var metrics = reader.indicators(student, subject, from, to);
        if (metrics.attemptCount() < expected) return new Analytics(Status.PENDING_INGESTION, from, to, null);
        if (metrics.attemptCount() == 0) return new Analytics(Status.NO_DATA, from, to, null);
        return new Analytics(Status.AVAILABLE, from, to, metrics);
    }

    private boolean validCursor(UUID student, UUID subject, String cursor) {
        if (!cursor.matches("[A-Za-z0-9_-]{147}")) return false;
        byte[] bytes = Base64.getUrlDecoder().decode(cursor);
        String decoded = new String(bytes, StandardCharsets.US_ASCII);
        return decoded.matches(student + "\\." + subject + "\\.[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
                && Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(cursor);
    }
}
