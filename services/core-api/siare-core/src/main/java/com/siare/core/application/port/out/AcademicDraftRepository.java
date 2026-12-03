package com.siare.core.application.port.out;

import com.siare.core.domain.draft.StoredAcademicDraft;
import com.siare.core.domain.activity.ActivityFamily;
import java.time.Instant;
import java.util.*;

public interface AcademicDraftRepository {
    void insert(StoredAcademicDraft draft);
    Optional<StoredAcademicDraft> find(UUID id, boolean lock);
    /** Current locking read: prevents subject archival/ownership changes until commit. */
    boolean lockActiveSubject(UUID owner, UUID subject);
    long nextNumber(UUID subject, ActivityFamily family);
    /** Allocate while holding the subject row lock, in the same transaction as the new draft. */
    long allocateNumber(UUID subject, ActivityFamily family);
    boolean updateRevision(StoredAcademicDraft edited, int expectedRevision);
    enum PublicationMode { AUTOMATIC, HUMAN_REVIEW }
    boolean markPublished(UUID id, int revision, UUID key, String fingerprint, UUID activity, Instant now, PublicationMode mode);
}
