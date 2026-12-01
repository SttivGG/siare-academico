package com.siare.core.infrastructure.config;

import com.siare.core.application.port.in.*;
import com.siare.core.application.port.out.*;
import com.siare.core.application.service.*;
import com.siare.core.domain.draft.DraftGenerationException;
import java.time.Clock;
import java.time.Duration;
import java.net.URI;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;

@Configuration(proxyBeanMethods = false)
public class AcademicDraftConfiguration {
    @Bean AcademicDraftGenerator academicDraftGenerator(
            @Value("${siare.drafts.enabled:false}") boolean enabled,
            @Value("${siare.documents.processor-url:http://content-ai:5000}") URI contentAi,
            @Value("${siare.drafts.token:}") String token) {
        if (enabled) return new com.siare.core.infrastructure.adapter.out.generation.HttpAcademicDraftGenerator(
                contentAi, token, Duration.ofSeconds(27));
        return request -> { throw new DraftGenerationException(503, "GENERATION_DISABLED"); };
    }
    @Bean GenerateAcademicDraftService generateAcademicDraft(IdentityRepository identities, SubjectUseCase subjects,
            DocumentRepository documents, AcademicDraftGenerator generator, Clock clock) {
        return new GenerateAcademicDraftService(identities, subjects, documents, generator, new DraftAdmission(clock));
    }
    @Bean AcademicDraftUseCase academicDrafts(GenerateAcademicDraftService generation, AcademicDraftRepository drafts,
            ActivityUseCase activities, TransactionPort tx, Clock clock, GenerateActivityUseCase factory) {
        return new AcademicDraftService(generation, drafts, activities, tx, clock, factory);
    }
}
