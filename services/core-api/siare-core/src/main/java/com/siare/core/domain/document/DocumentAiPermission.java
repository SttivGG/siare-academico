package com.siare.core.domain.document;

import java.time.Instant;
import java.util.UUID;

public record DocumentAiPermission(UUID userId, String noticeVersion, String scope, Instant grantedAt, Instant revokedAt) {
    public static final String NOTICE_VERSION = "gemini-study-v1";
    public static final String SCOPE = "ACADEMIC_ACTIVITY_GENERATION";

    public static void validateNotice(String version) {
        if (!NOTICE_VERSION.equals(version))
            throw new DocumentException(400, "INVALID_AI_NOTICE", "Vuelve a abrir el aviso y revisa las condiciones actuales.");
    }

    public static DocumentAiPermission grant(UUID owner, String version, Instant now) {
        validateNotice(version);
        return new DocumentAiPermission(owner, version, SCOPE, now, null);
    }

    public boolean permits(UUID owner) {
        return owner.equals(userId) && revokedAt == null && NOTICE_VERSION.equals(noticeVersion) && SCOPE.equals(scope);
    }
}
