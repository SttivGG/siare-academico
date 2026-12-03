package com.siare.core.infrastructure.config;

import com.siare.core.application.port.in.ReadProgressUseCase;
import com.siare.core.application.port.in.SubjectUseCase;
import com.siare.core.application.port.out.AcademicAttemptCounts;
import com.siare.core.application.port.out.AttemptEventPublisher;
import com.siare.core.application.port.out.ProgressReader;
import com.siare.core.application.service.ReadProgressService;
import com.siare.core.infrastructure.adapter.out.progress.*;
import java.net.URI;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
public class ProgressConfiguration {
    @Bean
    ProgressHttpClient progressHttpClient(
            @Value("${siare.progress.url:http://progress-api:3001}") URI url,
            @Value("${siare.progress.service-token:}") String token,
            @Value("${siare.progress.connect-timeout-ms:1500}") int connectMs,
            @Value("${siare.progress.response-timeout-ms:5000}") int responseMs,
            ObjectMapper mapper) {
        if (connectMs < 1 || connectMs > 3000 || responseMs < connectMs || responseMs > 8000) {
            throw new IllegalArgumentException("Los tiempos de espera de progreso están fuera del rango permitido.");
        }
        return new ProgressHttpClient(url, token, Duration.ofMillis(connectMs), Duration.ofMillis(responseMs), mapper);
    }

    @Bean
    @ConditionalOnProperty(name = "siare.progress.delivery-enabled", havingValue = "true")
    AttemptEventPublisher attemptEventPublisher(ProgressHttpClient client, ObjectMapper mapper,
            @Value("${siare.progress.service-token:}") String token) {
        if (token.isEmpty()) throw new IllegalArgumentException("La entrega de progreso requiere una credencial interna.");
        return new HttpAttemptEventPublisher(client, mapper);
    }

    @Bean
    ProgressReader progressReader(ProgressHttpClient client) {
        return new HttpProgressReader(client);
    }

    @Bean
    ReadProgressUseCase readProgressUseCase(SubjectUseCase subjects, AcademicAttemptCounts counts, ProgressReader reader) {
        return new ReadProgressService(subjects, counts, reader);
    }
}
