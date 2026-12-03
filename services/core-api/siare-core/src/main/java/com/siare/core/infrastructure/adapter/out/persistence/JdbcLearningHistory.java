package com.siare.core.infrastructure.adapter.out.persistence;

import com.siare.core.application.port.out.LearningHistory;
import com.siare.core.domain.learning.Learning.Attempt;
import com.siare.core.domain.learning.LearningUnavailable;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcLearningHistory implements LearningHistory {
    private final JdbcTemplate db;

    public JdbcLearningHistory(JdbcTemplate db) {
        this.db = db;
    }

    @Override
    public List<Attempt> recent(UUID student, UUID subject, Instant from, Instant to, int limit) {
        try {
            // Quiz y crucigrama seleccionan elementos de un único tema antes de guardar la actividad.
            return db.query("""
                    SELECT t.id, t.activity_id, a.topic, t.score, t.duration_ms, t.occurred_at
                    FROM academic_activities a JOIN academic_attempts t ON t.activity_id = a.id
                    WHERE a.subject_id = ? AND t.student_id = ?
                      AND a.family IN ('QUIZ', 'CROSSWORD') AND a.status = 'AVAILABLE'
                      AND t.occurred_at >= ? AND t.occurred_at < ?
                    ORDER BY t.occurred_at DESC, t.id DESC
                    LIMIT ?
                    """, (row, index) -> new Attempt(UUID.fromString(row.getString("id")),
                    UUID.fromString(row.getString("activity_id")), row.getString("topic"),
                    row.getDouble("score"), row.getLong("duration_ms"), row.getTimestamp("occurred_at").toInstant()),
                    subject.toString(), student.toString(), Timestamp.from(from), Timestamp.from(to), limit);
        } catch (DataAccessException failure) {
            throw new LearningUnavailable();
        }
    }
}
