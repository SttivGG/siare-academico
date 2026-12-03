package com.siare.core.application.port.in;

import com.siare.core.domain.document.DocumentAiPermission;
import java.util.*;

public interface ManageDocumentAiUseCase {
    Map<UUID, DocumentAiPermission> permissions(UUID owner, Collection<UUID> documents);
    DocumentAiPermission setPermission(UUID owner, UUID document, boolean granted, String noticeVersion);
}
