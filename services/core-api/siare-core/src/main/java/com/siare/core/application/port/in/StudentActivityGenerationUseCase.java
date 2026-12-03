package com.siare.core.application.port.in;

import com.siare.core.domain.activity.ActivityFamily;
import com.siare.core.domain.activity.SavedActivity;
import com.siare.core.domain.draft.AcademicDraft.Generation;
import java.util.UUID;

public interface StudentActivityGenerationUseCase {
    AcademicDraftUseCase.Publication generateAndPublish(UUID student, UUID subject, Generation input);
    SavedActivity publishedActivity(UUID student, UUID subject, UUID requestId);
    String suggestedActivityTitle(UUID student, UUID subject, ActivityFamily family);
}
