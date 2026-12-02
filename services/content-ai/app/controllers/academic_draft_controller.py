"""Authenticated H5 draft generation. Only Spring can call this route."""

import hmac

from flask import Blueprint, current_app, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

from app.generative.drafts import decode, generate, validate_request
from app.generative.gemini_service import LOG, GeminiUnavailableError
from app.ml.contracts import validate_uuid

academic_drafts = Blueprint("academic_drafts", __name__)
MAX_REQUEST_BYTES = 512 * 1024
FAILURES = {
    "GENERATOR_BUSY": (429, 5),
    "GEMINI_QUOTA_EXHAUSTED": (429, 60),
    "GENERATOR_UNAVAILABLE": (503, 5),
    "GENERATION_TIMEOUT": (504, None),
    "GENERATOR_CONTRACT_INVALID": (502, None),
    "GEMINI_INVALID_JSON": (502, None),
    "GEMINI_INVALID_CONTENT": (502, None),
    "GEMINI_TRUNCATED": (502, None),
    "GEMINI_RESPONSE_BLOCKED": (502, None),
    "GEMINI_CREDENTIALS": (503, 60),
    "PAYLOAD_TOO_LARGE": (413, None),
}


def response(request_id, body, status, retry_after=None):
    result = jsonify(body)
    result.status_code = status
    result.headers["Cache-Control"] = "no-store"
    if request_id:
        result.headers["X-Request-Id"] = request_id
    if retry_after:
        result.headers["Retry-After"] = str(retry_after)
    return result


def error(request_id, status, code, details=None, retry_after=None):
    return response(request_id, {
        "schemaVersion": 1, "requestId": request_id, "status": status, "code": code,
        "message": "No se pudo preparar el borrador académico.", "details": details or {},
    }, status, retry_after)


@academic_drafts.post("/internal/v1/activity-bank-drafts")
def create_draft():
    try:
        request_id = validate_uuid(request.headers.get("X-Request-Id"), "X-Request-Id")
    except ValueError:
        request_id = None
    token = current_app.config["DRAFT_SERVICE_TOKEN"]
    authorization = request.headers.get("Authorization", "")
    if not token or not hmac.compare_digest(("Bearer " + token).encode(), authorization.encode()):
        return error(request_id, 401, "UNAUTHORIZED")
    if request_id is None or request.mimetype != "application/json" or request.args:
        return error(request_id, 400, "INVALID_DRAFT_REQUEST")
    try:
        request.max_content_length = MAX_REQUEST_BYTES + 1
        raw = request.stream.read(MAX_REQUEST_BYTES + 1)
        if len(raw) > MAX_REQUEST_BYTES:
            raise RequestEntityTooLarge()
        payload = decode(raw.decode("utf-8"))
        if not isinstance(payload, dict) or payload.get("requestId") != request_id:
            raise ValueError("Invalid draft")
        if type(payload.get("schemaVersion")) is not int or payload["schemaVersion"] != 1:
            return error(request_id, 400, "UNSUPPORTED_SCHEMA_VERSION")
        validate_request(payload, validate_uuid)
    except RequestEntityTooLarge:
        return error(request_id, 413, "PAYLOAD_TOO_LARGE")
    except (ValueError, TypeError, RecursionError):
        return error(request_id, 400, "INVALID_DRAFT_REQUEST")

    service = current_app.extensions.get("gemini_service")
    if service is None:
        LOG.warning("draft_failed requestId=%s code=GEMINI_CREDENTIALS", request_id)
        return error(request_id, 503, "GEMINI_CREDENTIALS", retry_after=60)
    try:
        draft = generate(payload, service)
    except GeminiUnavailableError as failure:
        status, retry_after = FAILURES.get(str(failure), (503, 5))
        code = str(failure) if str(failure) in FAILURES else "GENERATOR_UNAVAILABLE"
        LOG.warning("draft_failed requestId=%s code=%s", request_id, code)
        return error(request_id, status, code, retry_after=retry_after)
    if draft is None:
        return error(request_id, 422, "INSUFFICIENT_CONTENT", {"reasonCodes": ["NOT_ENOUGH_EVIDENCE"]})
    return response(request_id, draft, 200)
