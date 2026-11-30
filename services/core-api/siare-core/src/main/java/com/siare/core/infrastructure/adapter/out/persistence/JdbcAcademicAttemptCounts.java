package com.siare.core.infrastructure.adapter.out.persistence;

import com.siare.core.application.port.out.AcademicAttemptCounts;
import com.siare.core.domain.progress.ProgressUnavailable;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class JdbcAcademicAttemptCounts implements AcademicAttemptCounts {
    private static final String SCOPE = """
             FROM academic_activities a JOIN academic_attempts t ON t.activity_id=a.id
             WHERE a.subject_id=? AND t.student_id=?
            """;
    private final JdbcTemplate db;

    public JdbcAcademicAttemptCounts(JdbcTemplate db) {
        this.db = db;
    }

    @Override
    public boolean exists(UUID student, UUID subject) {
        try {
            return Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1" + SCOPE + ")",
                    Boolean.class, subject.toString(), student.toString()));
        } catch (DataAccessException failure) {
            throw new ProgressUnavailable();
        }
    }

    @Override
    public long count(UUID student, UUID subject, Instant from, Instant to) {
        try {
            return db.queryForObject("SELECT COUNT(*)" + SCOPE + " AND t.occurred_at>=? AND t.occurred_at<?",
                    Long.class, subject.toString(), student.toString(), Timestamp.from(from), Timestamp.from(to));
        } catch (DataAccessException failure) {
            throw new ProgressUnavailable();
        }
    }
}
