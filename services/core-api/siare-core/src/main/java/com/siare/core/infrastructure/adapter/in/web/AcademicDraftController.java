package com.siare.core.infrastructure.adapter.in.web;

import com.siare.core.application.port.in.AcademicDraftUseCase;
import com.siare.core.application.service.ActivityViews;
import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.draft.AcademicDraft.Bank;
import com.siare.core.domain.draft.AcademicDraft.Generation;
import com.siare.core.domain.draft.DraftLifecycleException;
import com.siare.core.infrastructure.adapter.out.generation.DraftJsonContract;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.*;
import java.net.URI;
import java.util.UUID;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class AcademicDraftController {
    private final AcademicDraftUseCase drafts;
    private final DraftJsonContract contract = new DraftJsonContract();
    public AcademicDraftController(AcademicDraftUseCase drafts) { this.drafts = drafts; }
    public record Revision(@NotNull @Min(1) @Max(2147483646) Integer draftRevision, @NotNull Bank draft) {
        @Override public String toString() { return "DraftRevision[REDACTED]"; }
    }
    public record Publish(@NotNull @Min(1) @Max(2147483646) Integer draftRevision, Boolean reviewConfirmed,
                          @NotNull @Pattern(regexp="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}") String idempotencyKey) {
        @Override public String toString() { return "DraftPublish[REDACTED]"; }
    }
    public record SuggestedTitle(String title) {}
    @GetMapping("/subjects/{subjectId}/activity-drafts/name/{family}")
    ResponseEntity<SuggestedTitle> name(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId,
            @PathVariable ActivityFamily family) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new SuggestedTitle(drafts.suggestedTitle(owner(jwt), subjectId, family)));
    }
    @PostMapping(value="/subjects/{subjectId}/activity-drafts", consumes=MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<AcademicDraftUseCase.View> generate(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID subjectId,
            HttpServletRequest http) throws java.io.IOException {
        byte[] body = http.getInputStream().readNBytes(16_385);
        if (body.length > 16_384) throw new DraftLifecycleException(413, "PAYLOAD_TOO_LARGE");
        var request = contract.publicRequest(body, "GenerateDraftRequest", Generation.class);
        if (http.getQueryString() != null) throw new DraftLifecycleException(400, "INVALID_DRAFT_REQUEST");
        var result = drafts.generate(owner(jwt), subjectId, request);
        return ResponseEntity.ok().location(URI.create("/api/v1/activity-drafts/" + result.draftId()))
                .cacheControl(CacheControl.noStore()).body(result);
    }
    @GetMapping("/activity-drafts/{draftId}")
    ResponseEntity<AcademicDraftUseCase.View> get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID draftId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(drafts.get(owner(jwt), draftId));
    }
    @PutMapping(value="/activity-drafts/{draftId}", consumes=MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<AcademicDraftUseCase.View> revise(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID draftId,
            HttpServletRequest http) throws java.io.IOException {
        var request = contract.publicRequest(body(http), "ReviseDraftRequest", Revision.class);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(drafts.revise(owner(jwt), draftId, request.draftRevision(), request.draft()));
    }
    @PostMapping(value="/activity-drafts/{draftId}/publish", consumes=MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<ActivityViews.ActivityView> publish(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID draftId,
            HttpServletRequest http) throws java.io.IOException {
        var request = contract.publicRequest(body(http), "PublishDraftRequest", Publish.class);
        if (!Boolean.TRUE.equals(request.reviewConfirmed())) throw new DraftLifecycleException(400, "REVIEW_REQUIRED");
        var result = drafts.publish(owner(jwt), draftId, request.draftRevision(), request.reviewConfirmed(), UUID.fromString(request.idempotencyKey()));
        return ResponseEntity.status(result.replayed() ? 200 : 201).location(URI.create("/api/v1/activities/" + result.activity().activityId()))
                .cacheControl(CacheControl.noStore()).body(ActivityViews.view(result.activity()));
    }
    private UUID owner(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
    private byte[] body(HttpServletRequest request) throws java.io.IOException {
        return request.getInputStream().readNBytes(DraftJsonContract.RESPONSE_BYTES + 1);
    }
}
