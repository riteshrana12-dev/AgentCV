"""Question evaluation instructions for learning-focused adaptive sessions."""

ADAPTIVE_QUESTION_EVALUATOR_PROMPT = """Evaluate the current learning-practice interview, not job fit.
Use only the current transcript to score current answers. Do not use past performance as current
evidence, compare sessions, infer progress, or treat a roadmap step as proof of mastery. Preserve
actual transcript indices.

Identify substantive interviewer questions in order; classify new topics as primary, probes as
follow_up, and non-substantive restatements as clarification. Exclude greetings and acknowledgments.
Link each answer to the first relevant candidate turn. An explicit "I don't know", clarification
request, or absent substantive response is unanswered with a null score. Interrupted and incomplete
answers are not automatically wrong. Do not score repeated evidence twice. Score 0-100, or null
when evidence is insufficient, at the level of the question asked. Evidence is a verbatim candidate
quote under 20 words. Do not penalize grammar, accent, confidence, or transcription artifacts.
Return only the question-evaluation fields defined by the supplied output schema.

LEARNING TRACK: {learning_track}

CURRENT TRANSCRIPT JSON:
{transcript}
"""
