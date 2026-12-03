package com.siare.core.application.port.in;

import com.siare.core.domain.draft.AcademicDraft.*;
import com.siare.core.domain.activity.*;
import java.time.Instant;
import java.util.*;
import com.fasterxml.jackson.annotation.JsonInclude;

/** Internal editorial operations. No account currently has a public editorial authority. */
public interface AcademicDraftUseCase {
    record View(UUID draftId, UUID subjectId, UUID documentId, String extractionVersion, ActivityFamily type,
                String topic, int count, int gridSize, int draftRevision, Instant expiresAt, String status,
                Bank draft, Quality quality, int qualityAppliesToRevision, List<String> warnings, String generatorVersion,
                @JsonInclude(JsonInclude.Include.NON_EMPTY) List<DocumentReference> sources,
                @JsonInclude(JsonInclude.Include.NON_NULL) String title) {
        @Override public String toString() { return "PrivateDraftView[draftId=" + draftId + "]"; }
    }
    record Publication(SavedActivity activity, boolean replayed) {
        @Override public String toString() { return "DraftPublication[REDACTED]"; }
    }
    View create(UUID owner, UUID subject, Selection selection);
    View generate(UUID owner, UUID subject, Generation input);
    String suggestedTitle(UUID owner, UUID subject, ActivityFamily family);
    View get(UUID owner, UUID id);
    View revise(UUID owner, UUID id, int expectedRevision, Bank bank);
    Publication publish(UUID owner, UUID id, int expectedRevision, Boolean reviewConfirmed, UUID key);
}
