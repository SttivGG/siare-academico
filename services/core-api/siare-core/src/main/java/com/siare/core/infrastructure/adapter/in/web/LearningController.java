package com.siare.core.infrastructure.adapter.in.web;

import com.siare.core.application.port.in.ReadLearningUseCase;
import com.siare.core.domain.learning.Learning.Availability;
import com.siare.core.domain.learning.Learning.Recommendations;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class LearningController {
    private final ReadLearningUseCase learning;

    public LearningController(ReadLearningUseCase learning) {
        this.learning = learning;
    }

    @GetMapping("/api/v1/subjects/{subjectId}/learning/recommendations")
    ResponseEntity<Recommendations> recommendations(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId) {
        var result = learning.recommendations(UUID.fromString(jwt.getSubject()), subjectId);
        var response = result.status() == Availability.UNAVAILABLE
                ? ResponseEntity.status(503).header("Retry-After", "1") : ResponseEntity.ok();
        return response.cacheControl(CacheControl.noStore()).body(result);
    }
}
