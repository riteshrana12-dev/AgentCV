import json
import re

from ai_engine.agents.resume_tailoring.state import AgentState
from ai_engine.agents.resume_tailoring.prompts.tailor_resume_prompt import TAILOR_RESUME_PROMPT
from ai_engine.agents.resume_tailoring.schemas.tailor_resume_schema import TailoredResumeResponse
from ai_engine.services.llm_service import generate_json

_LINK = re.compile(r'\[([^\]\n]+)\]\(((?:https?://|mailto:)[^\s)]+)\)', re.I)
_URL = re.compile(r'(?:https?://|mailto:)[^\s<>|\])]+', re.I)

# BUILD PROMPT
def _json_prompt(state: AgentState) -> str:
    requirements = {
        "matched_skills": state.get("matched_skills", []),
        "missing_skills": state.get("missing_skills", {}),
        "requirement_analysis": state.get("requirement_analysis", []),
        "experience_evidence": state.get("experience_evidence", []),
    }

    prompt = TAILOR_RESUME_PROMPT.format(
        requirements=json.dumps(requirements,indent=2),
        tailored_bullets=json.dumps(state.get("tailored_bullets", []), indent=2),
        raw_resume=state["raw_resume"],
        raw_jd=state["raw_jd"],
        formatting_alerts=json.dumps(state.get("formatting_alerts",[]),indent=2),
        weak_verbs=json.dumps(state.get("weak_verbs" ,[]),indent=2),
        curation_signals=json.dumps(state.get("curation_signals", {}),indent=2)
    )
    return prompt + "\nPreserve original Markdown hyperlinks [label](URL) exactly wherever their associated content is retained. Never invent URLs or change their destinations."


# NORMALIZE RESULT
def _normalize_result(result: dict) -> dict:
    sections = []
    for section in result.get("sections", []):
        title = str(section.get("title", "")).strip()
        lines = [str(line).strip() for line in section.get("lines", []) if str(line).strip()]
        if title and lines:
            sections.append({"title": title, "lines": lines})
    return {
        "name": str(result.get("name", "Candidate")).strip() or "Candidate",
        "contact": str(result.get("contact", "")).strip(),
        "sections": sections,
    }



def _restore_links(result: dict, original: str) -> dict:
    mapping = {}
    for label, url in _LINK.findall(original):
        mapping.setdefault(label.casefold(), set()).add(url)
    allowed = {url.rstrip('.,;') for url in _URL.findall(original)}

    def restore(text):
        # Strip generated link markup, then restore only verified label/URL pairs.
        text = _LINK.sub(lambda m: m[1] if m[2] not in mapping.get(m[1].casefold(), set()) else m[0], text)
        protected = []
        def protect(m):
            protected.append(m[0])
            return f'\x00{len(protected)-1}\x00'
        text = _LINK.sub(protect, text)
        text = _URL.sub(lambda m: m[0] if m[0].rstrip('.,;') in allowed else '', text)
        for label, urls in sorted(mapping.items(), key=lambda item: -len(item[0])):
            if len(urls) != 1:
                continue
            pattern = re.compile(r'(?<![\w/])' + re.escape(label) + r'(?![\w/])', re.I)
            matches = list(pattern.finditer(text))
            if len(matches) == 1:
                match = matches[0]
                protected.append(f'[{match[0]}]({next(iter(urls))})')
                text = text[:match.start()] + f'\x00{len(protected)-1}\x00' + text[match.end():]
        return re.sub(r'\x00(\d+)\x00', lambda m: protected[int(m[1])], text)

    result['contact'] = restore(result['contact'])
    for section in result['sections']:
        section['lines'] = [restore(line) for line in section['lines']]
    return result



# TAILOR RESUME NODE
def tailor_resume_node(state: AgentState) -> dict:
    """Build the complete JD-aligned resume consumed by the exporter."""

    # 1. Prepare existing prompt

    prompt = _json_prompt(state)

    # 2. Generate tailored resume with fallback
    result = generate_json(
        prompt=prompt,
        temperature=0.2,
        operation="resume_tailoring",
        schema=TailoredResumeResponse
    )

    # 3. Normalize structured resume

    tailored_resume = _normalize_result(result)
    tailored_resume = _restore_links(tailored_resume, state['raw_resume'])
    # 4. Return updated state
    return {"tailored_resume": tailored_resume}
