package com.siare.core.domain.learning;

public final class LearningUnavailable extends RuntimeException {
    public LearningUnavailable() {
        super("El análisis de aprendizaje no está disponible temporalmente.");
    }
}
