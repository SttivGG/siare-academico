"""Agrupa intentos y analiza cada tema con un modelo ya cargado."""

from collections import defaultdict

from app.ml.baseline.error_rate import MINIMUM_BASELINE_SAMPLES, error_rate_risk
from app.ml.contracts import Attempt
from app.ml.feature_pipeline import build_topic_features
from app.ml.models.base import RiskModel
from app.ml.training.dataset import feature_row


class LearningInferenceService:
    def __init__(self, model: RiskModel | None = None, minimum: int = MINIMUM_BASELINE_SAMPLES):
        self.model = model
        self.minimum = minimum

    def evidence(self, attempts: list[Attempt]) -> list[dict]:
        by_topic = defaultdict(list)
        for attempt in attempts:
            by_topic[attempt.topic_id].append(attempt)
        return [self.analyze_topic(topic, items) for topic, items in sorted(by_topic.items())]

    def analyze_topic(self, topic_id: str, attempts: list[Attempt]) -> dict:
        baseline = error_rate_risk(attempts, self.minimum)
        count = baseline["sampleCount"]
        difficulty = baseline["riskScore"]
        prediction = None
        if difficulty is None:
            status, action = "INSUFFICIENT_EVIDENCE", "COLLECT_EVIDENCE"
            observed = "Se consideró un intento." if count == 1 else f"Se consideraron {count} intentos."
            explanation = f"{observed} Completa al menos {self.minimum} en este tema."
        else:
            successful = sum(attempt.correct for attempt in attempts)
            if self.model is not None:
                cut = max(attempt.occurred_at for attempt in attempts)
                prediction = self.model.predict_risk(feature_row(build_topic_features(attempts, topic_id, cut)))
                if not 0 <= prediction <= 1:
                    raise ValueError("Resultado supervisado inválido.")
            explanation = f"{successful} de {count} intentos alcanzaron el umbral de éxito."
            if successful == count:
                status, action = "SATISFACTORY", "MAINTAIN_LEVEL"
            else:
                status = "OBSERVED_DIFFICULTY"
                criterion = difficulty if prediction is None else prediction
                action = "PRACTICE_TOPIC" if criterion >= 0.5 else "REVIEW_TOPIC"
        result = {"topicId": topic_id, "difficultyScore": difficulty, "observationCount": count,
                  "status": status, "action": action, "explanation": explanation}
        if self.model is not None:
            result["experimentalRiskScore"] = prediction
        return result
