package com.siare.core.infrastructure.config;

import com.siare.core.application.port.in.ReadLearningUseCase;
import com.siare.core.application.port.in.SubjectUseCase;
import com.siare.core.application.port.out.LearningAnalyzer;
import com.siare.core.application.port.out.LearningHistory;
import com.siare.core.application.service.ReadLearningService;
import com.siare.core.domain.learning.LearningUnavailable;
import com.siare.core.infrastructure.adapter.out.learning.HttpLearningAnalyzer;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.ObjectMapper;

@Configuration(proxyBeanMethods = false)
public class LearningConfiguration {
    @Bean
    LearningAnalyzer learningAnalyzer(
            @Value("${siare.learning.enabled:false}") boolean enabled,
            @Value("${siare.learning.url:http://content-ai:5000}") URI url,
            @Value("${siare.learning.service-token:}") String token,
            @Value("${siare.learning.pseudonym-key:}") String key,
            @Value("${siare.learning.connect-timeout-ms:800}") int connectMs,
            @Value("${siare.learning.response-timeout-ms:3000}") int responseMs,
            @Value("${siare.learning.minimum:5}") int minimum,
            @Value("${siare.learning.threshold:0.70}") double threshold,
            @Value("${CONTENT_SERVICE_TOKEN:}") String contentToken,
            @Value("${siare.progress.service-token:}") String progressToken,
            ObjectMapper mapper) {
        if (!enabled) return (student, subject, observations, maximum) -> { throw new LearningUnavailable(); };
        if (connectMs < 1 || responseMs < connectMs || responseMs > 8000
                || token.equals(contentToken) || token.equals(progressToken)
                || key.equals(contentToken) || key.equals(progressToken)) {
            throw new IllegalArgumentException("Credenciales o tiempos de espera de aprendizaje inválidos.");
        }
        return new HttpLearningAnalyzer(url, token, key, Duration.ofMillis(connectMs), Duration.ofMillis(responseMs),
                mapper, minimum, threshold);
    }

    @Bean
    ReadLearningUseCase readLearningUseCase(SubjectUseCase subjects, LearningHistory history, LearningAnalyzer analyzer,
            Clock clock, @Value("${siare.learning.window-days:90}") int windowDays,
            @Value("${siare.learning.maximum:200}") int maximum,
            @Value("${siare.learning.minimum:5}") int minimum,
            @Value("${siare.learning.threshold:0.70}") double threshold) {
        if (windowDays < 1 || windowDays > 365 || minimum < 1 || maximum < minimum || maximum > 1000
                || !Double.isFinite(threshold) || threshold <= 0 || threshold > 1) {
            throw new IllegalArgumentException("Ventana, cantidad de observaciones o umbral de aprendizaje inválidos.");
        }
        return new ReadLearningService(subjects, history, analyzer, clock, windowDays, maximum, minimum, threshold);
    }
}
