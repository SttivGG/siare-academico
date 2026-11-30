package com.siare.core.infrastructure.adapter.in.web;

import com.siare.core.application.port.in.ReadProgressUseCase;
import com.siare.core.domain.account.BusinessException;
import com.siare.core.domain.progress.Progress.Analytics;
import com.siare.core.domain.progress.Progress.Summary;
import com.siare.core.domain.progress.ProgressUnavailable;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/subjects/{subjectId}")
public class ProgressController {
    private final ReadProgressUseCase progress;

    public ProgressController(ReadProgressUseCase progress) {
        this.progress = progress;
    }

    @GetMapping("/progress")
    ResponseEntity<Summary> progress(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId,
            @RequestParam(defaultValue = "20") int limit, @RequestParam(required = false) String cursor) {
        var page = progress.progress(UUID.fromString(jwt.getSubject()), subjectId, limit, cursor);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(page);
    }

    @GetMapping("/indicators")
    ResponseEntity<Analytics> indicators(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId,
            @RequestParam String from, @RequestParam String to) {
        var result = progress.indicators(UUID.fromString(jwt.getSubject()), subjectId, utc(from), utc(to));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(result);
    }

    @ExceptionHandler(ProgressUnavailable.class)
    ResponseEntity<ApiError> unavailable(ProgressUnavailable exception) {
        return ResponseEntity.status(503).cacheControl(CacheControl.noStore()).header("Retry-After", "1")
                .body(ApiError.of(503, "SERVICE_UNAVAILABLE", exception.getMessage()));
    }

    private static Instant utc(String value) {
        if (value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,3})?Z")) {
            try {
                return java.time.LocalDateTime.parse(value.substring(0, value.length() - 1))
                        .toInstant(java.time.ZoneOffset.UTC);
            } catch (DateTimeParseException invalid) {
                // Return the same validation error for an impossible date.
            }
        }
        throw new BusinessException(BusinessException.Kind.VALIDATION, "Indica una fecha UTC con precisión de milisegundos.");
    }
}
