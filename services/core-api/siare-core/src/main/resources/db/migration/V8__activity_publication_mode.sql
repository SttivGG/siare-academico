ALTER TABLE academic_drafts ADD COLUMN publication_mode VARCHAR(16);
ALTER TABLE academic_drafts DROP CONSTRAINT ck_draft_publication;
UPDATE academic_drafts SET publication_mode = 'HUMAN_REVIEW'
    WHERE status = 'PUBLISHED' AND review_confirmed = TRUE;
ALTER TABLE academic_drafts ADD CONSTRAINT ck_draft_publication CHECK (
    (status = 'AWAITING_REVIEW' AND review_confirmed = FALSE AND publication_mode IS NULL
        AND published_activity_id IS NULL AND publication_key IS NULL AND publication_fingerprint IS NULL)
    OR (status = 'PUBLISHED' AND published_activity_id IS NOT NULL AND publication_key IS NOT NULL
        AND publication_fingerprint IS NOT NULL
        AND ((review_confirmed = TRUE AND COALESCE(publication_mode, 'HUMAN_REVIEW') = 'HUMAN_REVIEW')
            OR (review_confirmed = FALSE AND COALESCE(publication_mode, '') = 'AUTOMATIC'))));
