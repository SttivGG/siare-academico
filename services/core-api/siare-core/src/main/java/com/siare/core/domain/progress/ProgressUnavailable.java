package com.siare.core.domain.progress;

public final class ProgressUnavailable extends RuntimeException {
    public ProgressUnavailable() {
        super("El servicio de progreso no está disponible temporalmente.");
    }
}
