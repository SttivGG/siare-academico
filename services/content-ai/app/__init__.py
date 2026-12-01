import os
import re
from pathlib import Path
from flask import Flask

from app.controllers.health_controller import health_blueprint
from app.models.health import HealthModel, build_health_model
from app.controllers.extraction_controller import extraction_blueprint
from app.controllers.learning_controller import learning_blueprint
from app.controllers.academic_draft_controller import academic_drafts
from app.generative.gemini_service import GeminiService
from app.models.extraction_model import ExtractionModel


def create_app(health_model: HealthModel | None = None) -> Flask:
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = int(os.environ.get("DOCUMENT_MAX_BYTES", "15728640"))
    app.config["CONTENT_SERVICE_TOKEN"] = os.environ.get("CONTENT_SERVICE_TOKEN", "")
    app.config.update(
        LEARNING_SERVICE_TOKEN=os.environ.get("LEARNING_SERVICE_TOKEN", ""),
        LEARNING_MAX_BYTES=int(os.environ.get("LEARNING_MAX_BYTES", "65536")),
        LEARNING_MAX_OBSERVATIONS=int(os.environ.get("LEARNING_MAX_OBSERVATIONS", "200")),
        LEARNING_MIN_TOPIC_OBSERVATIONS=int(os.environ.get("LEARNING_MIN_TOPIC_OBSERVATIONS", "5")),
        LEARNING_SUCCESS_SCORE=float(os.environ.get("LEARNING_SUCCESS_SCORE", "0.70")),
    )
    token = app.config["LEARNING_SERVICE_TOKEN"]
    if token and (not re.fullmatch(r"[!-~]{32,256}", token) or token == app.config["CONTENT_SERVICE_TOKEN"]):
        raise ValueError("LEARNING_SERVICE_TOKEN debe ser una credencial interna independiente.")
    if not (1024 <= app.config["LEARNING_MAX_BYTES"] <= 262144
            and 1 <= app.config["LEARNING_MIN_TOPIC_OBSERVATIONS"] <= app.config["LEARNING_MAX_OBSERVATIONS"] <= 1000
            and 0 < app.config["LEARNING_SUCCESS_SCORE"] <= 1):
        raise ValueError("Configuración inválida de aprendizaje.")
    if os.environ.get("LEARNING_EXPERIMENTAL_MODEL", "") == "ml-v1":
        from app.ml.inference.model_registry import ModelRegistry

        registry = ModelRegistry(str(Path(__file__).parent / "ml" / "artifacts" / "ml-v1.json"))
        registry.load_artifact()
        app.extensions["learning_model_registry"] = registry

    draft_token = os.environ.get("DRAFT_SERVICE_TOKEN", "")
    if draft_token and (not re.fullmatch(r"[!-~]{32,256}", draft_token)
                        or draft_token in (token, app.config["CONTENT_SERVICE_TOKEN"])):
        raise ValueError("DRAFT_SERVICE_TOKEN debe ser una credencial interna independiente.")
    app.config["DRAFT_SERVICE_TOKEN"] = draft_token
    if draft_token and os.environ.get("GEMINI_API_KEY"):
        app.extensions["gemini_service"] = GeminiService.from_environment()

    app.extensions["extraction_model"] = ExtractionModel()
    app.extensions["health_model"] = health_model if health_model is not None else build_health_model()
    app.register_blueprint(health_blueprint)
    app.register_blueprint(extraction_blueprint)
    app.register_blueprint(learning_blueprint)
    app.register_blueprint(academic_drafts)
    return app
