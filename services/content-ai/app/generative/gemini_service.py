"""Process-wide Gemini client, admission and deadlines for academic drafts."""

import os
import re
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Lock

from google import genai
from google.genai import types


class GeminiUnavailableError(RuntimeError):
    """Safe error code without SDK payloads, URLs or credentials."""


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
            model=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash"),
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

    def generate_json(self, instruction, prompt, schema):
        if len(prompt) + len(instruction) > self.max_input_chars:
            raise GeminiUnavailableError("PAYLOAD_TOO_LARGE")
        if not self._slot.acquire(blocking=False):
            raise GeminiUnavailableError("GENERATOR_BUSY")
        def complete():
            try:
                return self._generate(instruction, prompt, schema)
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
            return pending.result(timeout=self.timeout_seconds)
        except Exception as error:
            raise self._safe_error(error) from None

    def _generate(self, instruction, prompt, schema):
        response = self._client.models.generate_content(
            model=self.model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=instruction,
                response_mime_type="application/json",
                response_json_schema=schema,
                max_output_tokens=self.max_output_tokens,
                temperature=0.2,
                thinking_config=types.ThinkingConfig(thinking_level="LOW") if self.model.startswith("gemini-3") else None,
            ),
        )
        candidates = response.candidates or []
        if (len(candidates) != 1 or candidates[0].finish_reason != "STOP"
                or not isinstance(response.text, str) or not response.text.strip()
                or len(response.text.encode("utf-8")) > 256 * 1024):
            raise GeminiUnavailableError("GENERATOR_CONTRACT_INVALID")
        return response.text

    @staticmethod
    def _safe_error(error):
        if isinstance(error, GeminiUnavailableError):
            return error
        status = getattr(error, "code", None)
        if status == 429:
            return GeminiUnavailableError("GEMINI_QUOTA_EXHAUSTED")
        if status in (408, 504) or any("Timeout" in cls.__name__ for cls in type(error).__mro__):
            return GeminiUnavailableError("GENERATION_TIMEOUT")
        return GeminiUnavailableError("GENERATOR_UNAVAILABLE")
