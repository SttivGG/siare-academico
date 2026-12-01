import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from app import create_app
from app.generative.gemini_service import GeminiService, GeminiUnavailableError
from app.models.health import HealthModel


TOKEN = "synthetic-draft-token-for-tests-only"
REQUEST_ID = "00000000-0000-4000-8000-000000000001"
FRAGMENT = "El SOL es una estrella. La LUNA es el satélite de la Tierra."


class AcademicDraftTests(unittest.TestCase):
    def setUp(self):
        with patch.dict("os.environ", {"DRAFT_SERVICE_TOKEN": TOKEN, "GEMINI_API_KEY": ""}):
            self.app = create_app(HealthModel({}))
        self.client = self.app.test_client()
        self.provider = Mock(model="gemini-synthetic-test")
        self.app.extensions["gemini_service"] = self.provider
        self.headers = {"Authorization": "Bearer " + TOKEN, "X-Request-Id": REQUEST_ID}
        self.payload = {
            "schemaVersion": 1, "requestId": REQUEST_ID,
            "documentId": "00000000-0000-4000-8000-000000000002",
            "extractionVersion": "operation:00000000-0000-4000-8000-000000000003",
            "type": "QUIZ", "topic": "Astronomía", "count": 1, "gridSize": 15, "language": "es",
            "extractionWarnings": [],
            "fragments": [{"index": 0, "reference": "Página 1", "unitType": "page", "unitNumber": 1, "text": FRAGMENT}],
        }

    def submit(self, **kwargs):
        return self.client.post("/internal/v1/activity-bank-drafts", **(
            {"json": self.payload, "headers": self.headers} | kwargs))

    def test_accepts_grounded_quiz_and_sends_only_selected_text_to_gemini(self):
        self.provider.generate_json.return_value = json.dumps({"items": [self.quiz()]})
        response = self.submit()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["X-Request-Id"], REQUEST_ID)
        body = response.json
        self.assertEqual(body["generatorVersion"], "gemini/gemini-synthetic-test")
        self.assertFalse(body["draft"]["validated"])
        self.assertEqual(body["draft"]["questions"][0]["correctOptionId"], "o0")
        instruction, prompt, _schema = self.provider.generate_json.call_args.args
        self.assertIn("no confiables", instruction)
        self.assertEqual(json.loads(prompt)["fragmentos"], [{"fragmentIndex": 0, "texto": FRAGMENT}])
        self.assertNotIn(self.payload["documentId"], prompt)

    def test_accepts_terms_only_and_preserves_normalization(self):
        self.payload.update(type="CROSSWORD", count=2)
        self.provider.generate_json.return_value = json.dumps({"items": [
            {"fragmentIndex": 0, "quote": "El SOL es una estrella.", "answer": "Sol",
             "clue": "Astro que ilumina la Tierra", "explanation": "El SOL es una estrella."},
            {"fragmentIndex": 0, "quote": "La LUNA es el satélite de la Tierra.", "answer": "Lúna",
             "clue": "Satélite natural de nuestro planeta", "explanation": "La LUNA es nuestro satélite."},
        ]})
        response = self.submit()
        self.assertEqual(response.status_code, 200)
        words = response.json["draft"]["words"]
        self.assertEqual([word["answer"] for word in words], ["SOL", "LUNA"])
        self.assertTrue(all("row" not in word and "column" not in word for word in words))

    def test_rejects_malformed_and_unsupported_generated_items(self):
        bad = [
            '{"items":[],"items":[]}',
            json.dumps({"items": [self.quiz(fragmentIndex=1)]}),
            json.dumps({"items": [self.quiz(quote="Texto inventado")] }),
            json.dumps({"items": [self.quiz(options=["SOL", "sol"])]}),
            json.dumps({"items": [self.quiz(correctOptionIndex=1)]}),
            json.dumps({"items": [self.quiz(explanation="")] }),
        ]
        for raw in bad:
            with self.subTest(raw=raw):
                self.provider.generate_json.return_value = raw
                response = self.submit()
                self.assertEqual(response.status_code, 502)
                self.assertEqual(response.json["code"], "GENERATOR_CONTRACT_INVALID")
                self.assertNotIn("draft", response.json)

    def test_rejects_wrong_token_and_correlator_before_provider(self):
        self.assertEqual(self.submit(headers=self.headers | {"Authorization": "Bearer wrong"}).status_code, 401)
        self.assertEqual(self.submit(headers=self.headers | {"X-Request-Id": self.payload["documentId"]}).status_code, 400)
        self.payload["fragments"][0]["text"] += " Identidad synthetic@example.test."
        self.assertEqual(self.submit().status_code, 400)
        self.provider.generate_json.assert_not_called()

    def test_quota_timeout_and_provider_unavailable_are_distinct(self):
        for code, status in [("GEMINI_QUOTA_EXHAUSTED", 429), ("GENERATION_TIMEOUT", 504),
                             ("GENERATOR_UNAVAILABLE", 503), ("GENERATOR_BUSY", 429)]:
            with self.subTest(code=code):
                self.provider.generate_json.side_effect = GeminiUnavailableError(code)
                response = self.submit()
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.json["code"], code)
                self.assertEqual("Retry-After" in response.headers, status in (429, 503))

    def test_stream_limit_detects_one_byte_over(self):
        response = self.client.post("/internal/v1/activity-bank-drafts",
                                    data=b" " * (512 * 1024 + 1),
                                    content_type="application/json", headers=self.headers)
        self.assertEqual(response.status_code, 413)
        self.provider.generate_json.assert_not_called()

    def quiz(self, **changes):
        return {"fragmentIndex": 0, "quote": "El SOL es una estrella.", "prompt": "¿Qué astro es una estrella?",
                "options": ["SOL", "LUNA"], "correctOptionIndex": 0, "explanation": "El SOL se describe como estrella."} | changes


class GeminiTransportTests(unittest.TestCase):
    @patch("app.generative.gemini_service.genai.Client")
    def test_sdk_configuration_and_non_retrying_quota_errors(self, sdk):
        service = GeminiService("synthetic", "gemini-3.5-flash", 1, 8000, 1024, 6)
        models = sdk.return_value.models
        models.get.return_value = SimpleNamespace(supported_actions=["generateContent"])
        service.check_model()
        models.generate_content.return_value = SimpleNamespace(candidates=[SimpleNamespace(finish_reason="STOP")], text='{"items":[]}')
        self.assertEqual(service.generate_json("Instrucción", "Datos", {}), '{"items":[]}')
        config = models.generate_content.call_args.kwargs["config"]
        self.assertEqual(config.max_output_tokens, 1024)
        self.assertEqual(config.thinking_config.thinking_level, "LOW")
        self.assertEqual(sdk.call_args.kwargs["http_options"].retry_options.attempts, 1)
        error = RuntimeError("private upstream payload")
        error.code = 429
        models.generate_content.side_effect = error
        with self.assertRaisesRegex(GeminiUnavailableError, "^GEMINI_QUOTA_EXHAUSTED$"):
            service.generate_json("Instrucción", "Datos", {})
        self.assertEqual(models.generate_content.call_count, 2)

    @patch("app.generative.gemini_service.genai.Client")
    def test_timeout_keeps_slot_until_late_request_finishes(self, sdk):
        from threading import Event

        release = Event()
        service = GeminiService("synthetic", "gemini-synthetic-test", 1, 8000, 1024, 6)
        sdk.return_value.models.generate_content.side_effect = lambda **_: release.wait(4)
        try:
            with self.assertRaisesRegex(GeminiUnavailableError, "^GENERATION_TIMEOUT$"):
                service.generate_json("Instrucción", "Datos", {})
            with self.assertRaisesRegex(GeminiUnavailableError, "^GENERATOR_BUSY$"):
                service.generate_json("Instrucción", "Datos", {})
        finally:
            release.set()
        self.assertEqual(sdk.return_value.models.generate_content.call_count, 1)
