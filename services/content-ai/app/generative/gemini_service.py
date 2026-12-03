"""Process-wide Gemini client, admission and deadlines for academic drafts."""

import logging
import os
import re
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Lock

from google import genai
from google.genai import types

LOG = logging.getLogger("gunicorn.error")


class GeminiUnavailableError(RuntimeError):
    """Safe error code without SDK payloads, URLs or credentials."""


class GeminiOutputError(GeminiUnavailableError):
    def __init__(self, code, field, rule):
        super().__init__(code)
        self.field = field
        self.rule = rule


class GeminiService:
    def __init__(self, api_key, model, timeout_seconds, max_input_chars,
                 max_output_tokens, max_requests_per_minute):
        if (not re.fullmatch(r"gemini-[a-z0-9][a-z0-9.-]{0,90}", model)
                or not 1 <= timeout_seconds <= 22
                or not 1024 <= max_input_chars <= 220000
                or not 1024 <= max_output_tokens <= 32768
                or not 1 <= max_requests_per_minute <= 60):
            raise ValueError("Configuración inválida de Gemini.")
        self.model = model
        self.timeout_seconds = timeout_seconds
        self.max_input_chars = max_input_chars
        self.max_output_tokens = max_output_tokens
        self.max_requests_per_minute = max_requests_per_minute
        self._lock = Lock()
        self._timestamps: deque[float] = deque()
        self._slot = BoundedSemaphore(1)
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="gemini")
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=int(timeout_seconds * 1000),
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )

    @classmethod
    def from_environment(cls):
        return cls(
            api_key=os.environ["GEMINI_API_KEY"],
            model=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
            timeout_seconds=float(os.environ.get("GEMINI_TIMEOUT_SECONDS", "21")),
            max_input_chars=int(os.environ.get("GEMINI_MAX_INPUT_CHARS", "150000")),
            max_output_tokens=int(os.environ.get("GEMINI_MAX_OUTPUT_TOKENS", "16384")),
            max_requests_per_minute=int(os.environ.get("GEMINI_MAX_REQUESTS_PER_MINUTE", "15")),
        )

    def check_model(self):
        """Verify the configured credential can access a generateContent model."""
        try:
            model = self._client.models.get(model=self.model)
            if "generateContent" not in (model.supported_actions or []):
                raise GeminiUnavailableError("GENERATOR_UNAVAILABLE")
        except Exception as error:
            raise self._safe_error(error) from None

    def _reserve_quota(self):
        with self._lock:
            now = time.monotonic()
            while self._timestamps and now - self._timestamps[0] >= 60:
                self._timestamps.popleft()
            if len(self._timestamps) >= self.max_requests_per_minute:
                raise GeminiUnavailableError("GENERATOR_BUSY")
            self._timestamps.append(now)

    def generate_json(self, instruction, prompt, schema, *, request_id=None, validate=None):
        if len(prompt) + len(instruction) > self.max_input_chars:
            raise GeminiUnavailableError("PAYLOAD_TOO_LARGE")
        if not self._slot.acquire(blocking=False):
            raise GeminiUnavailableError("GENERATOR_BUSY")
        deadline = time.monotonic() + self.timeout_seconds

        def complete():
            try:
                return self._generate_validated(instruction, prompt, schema, request_id, validate, deadline)
            finally:
                self._slot.release()

        try:
            self._reserve_quota()
            pending = self._executor.submit(complete)
        except BaseException:
            self._slot.release()
            raise
        # A late SDK reply cannot free the slot early, become a draft or trigger another call.
        try:
            return pending.result(timeout=max(0, deadline - time.monotonic()))
        except Exception as error:
            raise self._safe_error(error) from None

    def _generate_validated(self, instruction, prompt, schema, request_id, validate, deadline):
        for attempt in (1, 2):
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise GeminiUnavailableError("GENERATION_TIMEOUT")
            try:
                result = self._generate(instruction, prompt, schema, request_id, attempt, remaining)
                return validate(result) if validate else result
            except GeminiOutputError as error:
                LOG.warning("draft_output requestId=%s attempt=%s code=%s field=%s rule=%s",
                            request_id, attempt, error, error.field, error.rule)
                if attempt == 2 or deadline - time.monotonic() < 4:
                    raise
                correction = (
                    f"\nLa primera salida falló en {error.field}, regla {error.rule}. "
                    "Emite el JSON completo de nuevo, partiendo de los fragmentos originales. "
                    "Usa citas literales breves y respuestas cortas que aparezcan en la cita "
                    "y en la explicación. Si un ítem no tiene evidencia, elige otro hecho "
                    "distinto del material. Si no puedes completar la cantidad, devuelve items vacío."
                )
                if len(prompt) + len(instruction) + len(correction) > self.max_input_chars:
                    raise
                try:
                    self._reserve_quota()
                except GeminiUnavailableError:
                    raise error from None
                instruction += correction

    def _generate(self, instruction, prompt, schema, request_id, attempt, remaining):
        response = self._client.models.generate_content(
            model=self.model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=instruction,
                response_mime_type="application/json",
                response_json_schema=schema,
                max_output_tokens=self.max_output_tokens,
                temperature=0.2,
                http_options=types.HttpOptions(timeout=max(1, int(remaining * 1000))),
                thinking_config=types.ThinkingConfig(thinking_level="LOW") if self.model.startswith("gemini-3") else None,
            ),
        )
        candidates = response.candidates or []
        finish = candidates[0].finish_reason if candidates else None
        block = getattr(getattr(response, "prompt_feedback", None), "block_reason", None)
        usage = getattr(response, "usage_metadata", None)
        LOG.info("gemini_response requestId=%s attempt=%s finish=%s inputTokens=%s outputTokens=%s "
                 "thoughtTokens=%s totalTokens=%s outputLimit=%s",
                 request_id, attempt, finish, getattr(usage, "prompt_token_count", None),
                 getattr(usage, "candidates_token_count", None), getattr(usage, "thoughts_token_count", None),
                 getattr(usage, "total_token_count", None), self.max_output_tokens)
        if finish in ("MAX_TOKENS", "CONTINUATION"):
            raise GeminiOutputError("GEMINI_TRUNCATED", "items", "output_token_limit")
        if block or finish not in (None, "STOP", "MALFORMED_RESPONSE"):
            raise GeminiUnavailableError("GEMINI_RESPONSE_BLOCKED")
        raw = response.text
        if (len(candidates) != 1 or finish != "STOP" or not isinstance(raw, str) or not raw.strip()
                or len(raw.encode("utf-8")) > 256 * 1024):
            raise GeminiOutputError("GEMINI_INVALID_JSON", "items", "complete_json")
        return raw

    @staticmethod
    def _safe_error(error):
        if isinstance(error, GeminiUnavailableError):
            return error
        status = getattr(error, "code", None)
        if status == 429:
            return GeminiUnavailableError("GEMINI_QUOTA_EXHAUSTED")
        details = getattr(error, "details", None)
        if status in (401, 403) or (status == 400 and isinstance(details, list) and any(
                isinstance(detail, dict) and detail.get("reason") in {"API_KEY_INVALID", "API_KEY_EXPIRED"}
                for detail in details)):
            return GeminiUnavailableError("GEMINI_CREDENTIALS")
        if status in (408, 504) or any("Timeout" in cls.__name__ for cls in type(error).__mro__):
            return GeminiUnavailableError("GENERATION_TIMEOUT")
        return GeminiUnavailableError("GENERATOR_UNAVAILABLE")
