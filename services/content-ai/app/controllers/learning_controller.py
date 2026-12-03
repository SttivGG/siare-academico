"""Contrato interno de análisis de aprendizaje v1."""

import hmac
import json
import re
from datetime import UTC, datetime
from math import isfinite

from flask import Blueprint, current_app, request
from werkzeug.exceptions import RequestEntityTooLarge

from app.ml.contracts import Attempt, ContractValidationError, parse_timestamp, validate_uuid
from app.ml.inference.inference_service import LearningInferenceService
from app.views.learning_view import learning_response

learning_blueprint = Blueprint("learning", __name__)
BASELINE = "baseline-error-rate-v1"
FIELDS = {"requestId", "studentId", "subjectId", "schemaVersion", "modelVersion",
          "maxRecommendations", "observations"}
OBSERVATION_FIELDS = {"attemptId", "topicId", "score", "durationMs", "occurredAt"}


def distinct_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ContractValidationError("Propiedad JSON duplicada.")
    return result


def reject_constant(_):
    raise ContractValidationError("Los números deben ser finitos.")


def parse_v1_observation(raw, threshold):
    if not isinstance(raw, dict) or raw.keys() != OBSERVATION_FIELDS:
        raise ContractValidationError("Campos de observación inválidos.")
    attempt_id = validate_uuid(raw["attemptId"], "attemptId")
    topic_id, score, duration = raw["topicId"], raw["score"], raw["durationMs"]
    if not isinstance(topic_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}", topic_id):
        raise ContractValidationError("topicId inválido.")
    if type(score) not in (int, float) or not 0 <= score <= 1 or not isfinite(score):
        raise ContractValidationError("score debe estar entre 0 y 1.")
    if type(duration) is not int or not 0 <= duration <= 86400000:
        raise ContractValidationError("durationMs inválido.")
    occurred_at = parse_timestamp(raw["occurredAt"])
    return Attempt(attempt_id, topic_id, score >= threshold, float(score), 1.0, occurred_at)


@learning_blueprint.post("/internal/v1/learning/analyses")
def analyze_learning_v1():
    config = current_app.config
    secret = config["LEARNING_SERVICE_TOKEN"]
    authorization = request.headers.get("Authorization", "")
    if not secret or not hmac.compare_digest(("Bearer " + secret).encode(), authorization.encode()):
        return learning_response(None, {"errorCode": "UNAUTHORIZED"}, 401)
    if request.mimetype != "application/json":
        return learning_response(None, {"errorCode": "INVALID_CONTENT_TYPE"}, 415)

    request_id = None
    try:
        # Flask 3.1 enforces this on stream reads, including chunked requests.
        maximum = config["LEARNING_MAX_BYTES"]
        request.max_content_length = maximum + 1
        raw_body = request.stream.read(maximum + 1)
        if len(raw_body) > maximum:
            raise RequestEntityTooLarge()
        payload = json.loads(raw_body.decode("utf-8"),
                             object_pairs_hook=distinct_fields, parse_constant=reject_constant)
        if not isinstance(payload, dict) or payload.keys() != FIELDS:
            raise ContractValidationError("Campos de solicitud inválidos.")
        body_id = validate_uuid(payload["requestId"], "requestId")
        if validate_uuid(request.headers.get("X-Request-Id"), "X-Request-Id") != body_id:
            raise ContractValidationError("La correlación de la solicitud no coincide.")
        request_id = body_id
        student_id = validate_uuid(payload["studentId"], "studentId")
        subject_id = validate_uuid(payload["subjectId"], "subjectId")
        if type(payload["schemaVersion"]) is not int or payload["schemaVersion"] != 1:
            return learning_response(request_id, {"errorCode": "UNSUPPORTED_SCHEMA_VERSION"}, 400)
        version = payload["modelVersion"]
        if not isinstance(version, str) or not re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,63}", version):
            raise ContractValidationError("modelVersion inválida.")
        limit = payload["maxRecommendations"]
        observations = payload["observations"]
        if type(limit) is not int or not 1 <= limit <= 10:
            raise ContractValidationError("maxRecommendations inválido.")
        if not isinstance(observations, list) or len(observations) > config["LEARNING_MAX_OBSERVATIONS"]:
            raise ContractValidationError("Cantidad de observaciones inválida.")
        threshold = config["LEARNING_SUCCESS_SCORE"]
        attempts = [parse_v1_observation(raw, threshold) for raw in observations]
        if len({attempt.activity_id for attempt in attempts}) != len(attempts):
            raise ContractValidationError("attemptId duplicado.")
    except RequestEntityTooLarge:
        return learning_response(request_id, {"errorCode": "REQUEST_TOO_LARGE"}, 413)
    except (ValueError, OverflowError, RecursionError):
        return learning_response(request_id, {"errorCode": "VALIDATION"}, 400)

    registry = current_app.extensions.get("learning_model_registry")
    model = registry.resolve(version) if registry else None
    if version != BASELINE and model is None:
        return learning_response(request_id, {"errorCode": "MODEL_UNAVAILABLE"}, 503)
    try:
        minimum = config["LEARNING_MIN_TOPIC_OBSERVATIONS"]
        topics = LearningInferenceService(model, minimum).evidence(attempts)
    except (ValueError, RuntimeError, ArithmeticError):
        return learning_response(request_id, {"errorCode": "ANALYSIS_UNAVAILABLE"}, 503)

    actions = {"PRACTICE_TOPIC": 0, "REVIEW_TOPIC": 1, "COLLECT_EVIDENCE": 2, "MAINTAIN_LEVEL": 3}
    ordered = sorted(topics, key=lambda topic: (actions[topic["action"]],
                     -(topic["difficultyScore"] or 0), topic["topicId"]))
    recommendations = [
        {"topicId": topic["topicId"], "priority": index, "action": topic["action"],
         "reasonCode": topic["status"], "explanation": topic["explanation"],
         "observationCount": topic["observationCount"]}
        for index, topic in enumerate(ordered[:limit], start=1)
    ]
    difficulties = [{k: v for k, v in topic.items() if k != "action"} for topic in topics]
    return learning_response(request_id, {
        "schemaVersion": 1, "studentId": student_id, "subjectId": subject_id,
        "modelVersion": version, "analyzedAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "minimumObservations": minimum, "successThreshold": threshold,
        "insufficientEvidence": all(topic["status"] == "INSUFFICIENT_EVIDENCE" for topic in topics),
        "difficulties": difficulties, "recommendations": recommendations,
    }, 200 if topics else 422)
