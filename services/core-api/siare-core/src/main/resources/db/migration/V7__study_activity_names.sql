ALTER TABLE academic_activities ADD COLUMN display_title VARCHAR(160);
ALTER TABLE academic_drafts ADD COLUMN display_title VARCHAR(160);
ALTER TABLE academic_drafts ADD COLUMN requested_title VARCHAR(160);

-- An existing published AI draft keeps its current title and can display its provenance.
UPDATE academic_activities SET display_title = topic
WHERE id IN (SELECT published_activity_id FROM academic_drafts WHERE published_activity_id IS NOT NULL);

CREATE TABLE academic_activity_sequences (
    subject_id CHAR(36) NOT NULL,
    family VARCHAR(16) NOT NULL,
    last_number BIGINT NOT NULL,
    PRIMARY KEY (subject_id, family),
    CONSTRAINT fk_activity_sequence_subject FOREIGN KEY (subject_id) REFERENCES subjects(id),
    CONSTRAINT ck_activity_sequence_family CHECK (family IN ('QUIZ', 'CROSSWORD')),
    CONSTRAINT ck_activity_sequence_number CHECK (last_number > 0)
);

INSERT INTO academic_activity_sequences (subject_id, family, last_number)
SELECT subject_id, family, COUNT(*) FROM academic_activities GROUP BY subject_id, family;
