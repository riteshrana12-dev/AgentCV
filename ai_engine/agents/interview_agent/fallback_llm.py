"""Gemini interview LLM with a streaming OpenRouter fallback."""

from __future__ import annotations

import logging
from contextlib import suppress

from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.frames.frames import LLMContextFrame
from pipecat.processors.frame_processor import FrameDirection
from pipecat.services.google.llm import GoogleLLMService
from pipecat.services.openrouter.llm import OpenRouterLLMService
from pipecat.utils.errors import ErrorCategory

logger = logging.getLogger(__name__)


class GeminiWithOpenRouterFallback(GoogleLLMService):
    """Use Gemini first; stream from OpenRouter only if Gemini fails before text."""

    def __init__(
        self,
        *,
        gemini_api_key: str,
        openrouter_api_key: str | None,
        fallback_model: str,
        settings: GoogleLLMService.Settings,
    ):
        super().__init__(api_key=gemini_api_key, settings=settings)
        self._fallback_model = fallback_model
        self._fallback_service: OpenRouterLLMService | None = None
        if openrouter_api_key:
            self._fallback_service = OpenRouterLLMService(
                api_key=openrouter_api_key,
                settings=OpenRouterLLMService.Settings(
                    model=fallback_model,
                    system_instruction=settings.system_instruction,
                    temperature=settings.temperature,
                    max_tokens=settings.max_tokens,
                ),
            )

        self._current_context: LLMContext | None = None
        self._primary_emitted_text = False
        self._fallback_attempted = False

    async def process_frame(self, frame, direction: FrameDirection):
        if isinstance(frame, LLMContextFrame):
            self._current_context = frame.context
            self._primary_emitted_text = False
            self._fallback_attempted = False
        await super().process_frame(frame, direction)

    async def _push_llm_text(self, text: str):
        if text:
            self._primary_emitted_text = True
        await super()._push_llm_text(text)

    async def push_error(
        self,
        error_msg: str,
        exception: Exception | None = None,
        fatal: bool = False,
        category: ErrorCategory | None = None,
        force_treat_as_permanent: bool = False,
    ):
        """Recover from a Gemini request failure before any answer was streamed."""
        if (
            self._fallback_service is not None
            and self._current_context is not None
            and not self._primary_emitted_text
            and not self._fallback_attempted
        ):
            self._fallback_attempted = True
            logger.warning(
                "Gemini interview response failed before its first text chunk; "
                "trying OpenRouter model %s (%s)",
                self._fallback_model,
                error_msg,
            )
            try:
                await self._stream_fallback(self._current_context)
                return
            except Exception as fallback_error:
                logger.exception(
                    "OpenRouter interview fallback failed for model %s",
                    self._fallback_model,
                )
                error_msg = f"{error_msg}; OpenRouter fallback failed: {fallback_error}"
                exception = fallback_error

        await super().push_error(
            error_msg=error_msg,
            exception=exception,
            fatal=fatal,
            category=category,
            force_treat_as_permanent=force_treat_as_permanent,
        )

    async def _stream_fallback(self, context: LLMContext) -> None:
        service = self._fallback_service
        if service is None:
            raise RuntimeError("OpenRouter fallback is not configured")

        stream = await service.get_chat_completions(context)
        emitted_text = False
        try:
            async for chunk in stream:
                choices = getattr(chunk, "choices", None)
                if not choices:
                    continue
                delta = getattr(choices[0], "delta", None)
                content = getattr(delta, "content", None) if delta else None
                if isinstance(content, str) and content:
                    if not emitted_text:
                        await self.stop_ttfb_metrics()
                        emitted_text = True
                    # Keep the existing Pipecat text -> TTS -> transcript flow.
                    await self._push_llm_text(content)
                elif isinstance(content, list):
                    for part in content:
                        text = getattr(part, "text", None)
                        if text:
                            if not emitted_text:
                                await self.stop_ttfb_metrics()
                                emitted_text = True
                            await self._push_llm_text(text)
        finally:
            close = getattr(stream, "close", None)
            if close:
                with suppress(Exception):
                    await close()

        if not emitted_text:
            raise RuntimeError("OpenRouter returned no interviewer text")

        logger.info("OpenRouter fallback produced a streamed interview response")

    async def cleanup(self):
        await super().cleanup()
        if self._fallback_service is not None:
            await self._fallback_service.cleanup()
