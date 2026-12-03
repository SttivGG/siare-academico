package com.siare.core.infrastructure.adapter.in.web;

import com.siare.core.application.port.in.StudentActivityGenerationUseCase;
import com.siare.core.application.service.ActivityViews;
import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.draft.AcademicDraft.Generation;
import com.siare.core.domain.draft.DraftGenerationException;
import com.siare.core.infrastructure.adapter.out.generation.DraftJsonContract;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/subjects/{subjectId}/activity-generation")
public class StudentActivityGenerationController {
    private static final int MAX_REQUEST_BYTES = 16_384;
    private final StudentActivityGenerationUseCase generation;
    private final DraftJsonContract contract = new DraftJsonContract();

    public StudentActivityGenerationController(StudentActivityGenerationUseCase generation) {
        this.generation = generation;
    }

    public record SuggestedTitle(String title) {}

    @GetMapping("/name/{family}")
    ResponseEntity<SuggestedTitle> name(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId,
            @PathVariable ActivityFamily family) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new SuggestedTitle(generation.suggestedActivityTitle(owner(jwt), subjectId, family)));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<ActivityViews.ActivityView> generate(@AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID subjectId, HttpServletRequest http) throws IOException {
        if (http.getQueryString() != null) throw new DraftGenerationException(400, "INVALID_DRAFT_REQUEST");
        byte[] body = http.getInputStream().readNBytes(MAX_REQUEST_BYTES + 1);
        if (body.length > MAX_REQUEST_BYTES) throw new DraftGenerationException(413, "PAYLOAD_TOO_LARGE");
        var request = contract.publicRequest(body, "GenerateDraftRequest", Generation.class);
        var result = generation.generateAndPublish(owner(jwt), subjectId, request);
        return ResponseEntity.status(result.replayed() ? 200 : 201)
                .location(URI.create("/api/v1/activities/" + result.activity().activityId()))
                .cacheControl(CacheControl.noStore()).body(ActivityViews.view(result.activity()));
    }

    @GetMapping("/{requestId}")
    ResponseEntity<ActivityViews.ActivityView> published(@AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID subjectId, @PathVariable UUID requestId) {
        var activity = generation.publishedActivity(owner(jwt), subjectId, requestId);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ActivityViews.view(activity));
    }

    private UUID owner(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
}
