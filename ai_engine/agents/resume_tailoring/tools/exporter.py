
"""ATS-safe, adaptive single-column resume exports."""

from __future__ import annotations

from dataclasses import dataclass, field
from html import escape
from io import BytesIO
import re
from urllib.parse import urlsplit

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from docx.opc.constants import RELATIONSHIP_TYPE as RT

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib import colors
from reportlab.platypus import HRFlowable, Paragraph, BaseDocTemplate, Frame, PageTemplate


PAGE_MARGIN = 0.4 * inch
SIDE_MARGIN = 0.4 * inch
DOCX_PAGE_MARGIN = Inches(0.4)
DOCX_SIDE_MARGIN = Inches(0.4)


@dataclass
class ResumeSection:
    title: str
    lines: list[str] = field(default_factory=list)


@dataclass
class ExportResumeData:
    """Normalized resume content shared by the DOCX and PDF renderers."""

    name: str
    contact: str = ""
    sections: list[ResumeSection] = field(default_factory=list)
    tailored_bullets: list[str] = field(default_factory=list)


SECTION_NAMES = {
    "SUMMARY": "Professional Summary",
    "PROFESSIONAL SUMMARY": "Professional Summary",
    "PROFILE": "Professional Summary",
    "SKILLS": "Skills",
    "TECHNICAL SKILLS": "Skills",
    "EXPERIENCE": "Experience",
    "WORK EXPERIENCE": "Experience",
    "PROFESSIONAL EXPERIENCE": "Experience",
    "INTERNSHIP": "Experience",
    "INTERNSHIPS": "Experience",
    "PROJECTS": "Projects",
    "PERSONAL PROJECTS": "Projects",
    "EDUCATION": "Education",
    "OPEN SOURCE CONTRIBUTION": "Open Source Contribution",
    "OPEN SOURCE CONTRIBUTIONS": "Open Source Contribution",
    "ACHIEVEMENTS": "Achievements",
    "CERTIFICATIONS": "Certifications",
}


def _clean_line(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\u2022", "").strip())


def _heading_key(value: str) -> str:
    return re.sub(r"[^A-Z ]", "", value.strip().upper()).strip()


def _is_section_heading(value: str) -> bool:
    key = _heading_key(value)
    return key in SECTION_NAMES or (
        value.strip().isupper() and 2 <= len(value.split()) <= 5
    )


def _is_bullet(value: str) -> bool:
    return value.lstrip().startswith(
        ("-", "*", "\u2022")
    ) or bool(re.match(r"^\d+[.)]\s", value))


def parse_resume_text(
    raw_resume: str,
    tailored_bullets: list[str] | None = None,
    candidate_name: str | None = None,
) -> ExportResumeData:
    """Extract common resume sections while retaining unknown content."""

    lines = [
        _clean_line(line)
        for line in raw_resume.splitlines()
        if _clean_line(line)
    ]

    if not lines:
        return ExportResumeData(
            name=candidate_name or "Candidate"
        )

    name = candidate_name or lines[0]
    contact = ""
    start = 1

    if len(lines) > 1 and (
        "@" in lines[1]
        or re.search(r"\+?\d[\d ()-]{7,}", lines[1])
    ):
        contact = lines[1]
        start = 2

    sections: list[ResumeSection] = []
    current: ResumeSection | None = None

    for line in lines[start:]:
        if _is_section_heading(line):
            title = SECTION_NAMES.get(
                _heading_key(line),
                line.title(),
            )

            current = ResumeSection(title)
            sections.append(current)

        else:
            if current is None:
                current = ResumeSection("Professional Summary")
                sections.append(current)

            current.lines.append(line)

    if tailored_bullets:
        experience = next(
            (
                item
                for item in sections
                if item.title == "Experience"
            ),
            None,
        )

        if experience is None:
            experience = ResumeSection("Experience")
            sections.insert(0, experience)

        existing = {
            _clean_line(line).lower()
            for line in experience.lines
        }

        additions = [
            f"- {bullet}"
            for bullet in tailored_bullets
            if _clean_line(bullet).lower() not in existing
        ]

        experience.lines = additions + experience.lines

    # IMPORTANT:
    # Do not sort sections here.
    # The original resume structure should remain in its
    # original order when this parser is used.
    return ExportResumeData(
        name=name,
        contact=contact,
        sections=sections,
        tailored_bullets=tailored_bullets or [],
    )


def parse_tailored_structure(
    tailored_structure: dict,
    candidate_name: str | None = None,
) -> ExportResumeData:
    """
    Convert the AI-generated tailored resume structure directly
    into ExportResumeData.

    The AI-generated section order is preserved exactly.

    Multiple sections with the same title are also preserved.
    For example, multiple "Projects" sections will all be
    rendered instead of one overwriting another.
    """

    sections: list[ResumeSection] = []

    for section in tailored_structure.get("sections", []):
        if not isinstance(section, dict):
            continue

        title = str(section.get("title", "")).strip()

        if not title:
            continue

        raw_lines = section.get("lines", [])

        if not isinstance(raw_lines, list):
            raw_lines = [raw_lines]

        lines = [
            _clean_line(str(line))
            for line in raw_lines
            if _clean_line(str(line))
        ]

        if not lines:
            continue

        sections.append(
            ResumeSection(
                title=title,
                lines=lines,
            )
        )

    return ExportResumeData(
        name=(
            tailored_structure.get("name")
            or candidate_name
            or "Candidate"
        ),
        contact=str(
            tailored_structure.get("contact", "")
        ).strip(),
        sections=sections,
    )


def _content_lines(
    data: ExportResumeData,
) -> list[tuple[str, str, bool]]:

    content: list[tuple[str, str, bool]] = []

    for section in data.sections:
        lines = [
            line
            for line in section.lines
            if _clean_line(line)
        ]

        if not lines:
            continue

        content.append(
            (
                section.title,
                section.title.upper(),
                True,
            )
        )

        for line in lines:
            text = _clean_line(line)
            bullet = _is_bullet(line)

            if (
                section.title == "Projects"
                and not _entry_line(
                    section.title,
                    text,
                    bullet,
                )
            ):
                bullet = True

            content.append(
                (
                    section.title,
                    text,
                    bullet,
                )
            )

    return content


def _entry_line(
    section: str,
    text: str,
    bullet: bool,
) -> bool:

    if bullet:
        return False

    if section == "Projects":
        return "|" in text

    return section in {
        "Experience",
        "Education",
        "Open Source Contribution",
    } and (
        "|" in text
        or len(text) <= 90
    )


# Shared presentation rules for both export formats.
BODY_SIZE = 10.5
BODY_LEADING = 11.8
BULLET_INDENT = 12
BULLET_HANG = 9


def _section_kind(title: str) -> str:
    key = _heading_key(title)
    normalized = SECTION_NAMES.get(key, title).lower()
    if 'skill' in normalized or 'competenc' in normalized:
        return 'skills'
    if 'project' in normalized:
        return 'projects'
    if any(word in normalized for word in ('experience', 'employment', 'education', 'contribution', 'research', 'internship')):
        return 'entries'
    return 'body'


def _strip_bullet(text: str) -> str:
    return re.sub(r'^\s*(?:[-*]\s+|[•●▪]\s*|\d+[.)]\s+)', '', text).strip()


def _plain(text: str) -> str:
    return re.sub(r'\*\*(.+?)\*\*|__(.+?)__', lambda m: m.group(1) or m.group(2), text)


def _inline_parts(text: str, bold=False, italic=False):
    """Preserve explicit emphasis without printing markdown delimiters."""
    for part in re.split(r'(\*\*[^*]+\*\*|__[^_]+__)', text):
        if not part:
            continue
        marked = part.startswith(('**', '__')) and part.endswith(('**', '__'))
        yield part[2:-2] if marked else part, bold or marked, italic


def _styled_parts(section: str, text: str, role: str):
    if role == 'entry' and _section_kind(section) == 'projects' and '|' in text:
        name, stack = text.split('|', 1)
        yield from _inline_parts(name.rstrip(), bold=True)
        yield ' | ', False, False
        yield from _inline_parts(stack.strip(), bold=True, italic=True)
    elif _section_kind(section) == 'skills' and ':' in text and role != 'heading':
        label, value = text.split(':', 1)
        if len(label) <= 65:
            yield from _inline_parts(label + ':', bold=True)
            yield from _inline_parts(' ' + value.strip())
        else:
            yield from _inline_parts(text)
    elif role in ('body', 'bullet') and _section_kind(section) in ('projects', 'entries'):
        yield from _highlight_parts(text)
    else:
        yield from _inline_parts(text, bold=role in ('entry', 'heading'))


# Match only actual supplied contact destinations, never invent profiles.
_CONTACT_TOKEN = re.compile(
    r"(?:(?:LinkedIn|GitHub)\s*:\s*)?(?:https?://|www\.|(?:[\w-]+\.)?(?:linkedin\.com|github\.com)/)[^\s|<>]+"
    r"|[A-Za-z0-9.!#$%&'*+/=?^_`{\|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",
    re.I,
)


def _contact_parts(text):
    cursor = 0
    for match in _CONTACT_TOKEN.finditer(text):
        yield text[cursor:match.start()], None
        raw = match.group()
        value = re.sub(r"^(?:LinkedIn|GitHub)\s*:\s*", "", raw, flags=re.I)
        value = value.rstrip(".,;)")
        suffix = raw[len(raw.rstrip(".,;)")):]
        if "@" in value and not re.match(r"(?:https?://|www\.)", value, re.I) and "/" not in value:
            yield value, "mailto:" + value
        else:
            target = value if re.match(r"https?://", value, re.I) else "https://" + value
            try:
                host = (urlsplit(target).hostname or "").lower()
            except ValueError:
                host = ""
            if host == "linkedin.com" or host.endswith(".linkedin.com"):
                label = "LinkedIn"
            elif host == "github.com" or host.endswith(".github.com"):
                label = "GitHub"
            else:
                label = value
            yield label, target if host else None
        yield suffix, None
        cursor = match.end()
    yield text[cursor:], None


_MARKDOWN_LINK = re.compile(r'\[([^\]\n]+)\]\(((?:https?://|mailto:)[^\s)]+)\)', re.I)


def _link_parts(text, contact=False):
    cursor = 0
    for match in _MARKDOWN_LINK.finditer(text):
        prefix = text[cursor:match.start()]
        if contact:
            yield from _contact_parts(prefix)
        else:
            yield prefix, None
        label, target = match.groups()
        try:
            parsed = urlsplit(target)
            host = (parsed.hostname or '').lower()
            valid = (parsed.scheme in ('http', 'https') and host) or parsed.scheme == 'mailto'
        except ValueError:
            valid = False
            host = ''
        if contact and valid:
            if host == 'linkedin.com' or host.endswith('.linkedin.com'):
                label = 'LinkedIn'
            elif host == 'github.com' or host.endswith('.github.com'):
                label = 'GitHub'
            elif parsed.scheme in ('http', 'https'):
                label = target
        yield label, target if valid else None
        cursor = match.end()
    if contact:
        yield from _contact_parts(text[cursor:])
    else:
        yield text[cursor:], None


def _linked_styled_parts(section, text, role):
    # Protect complete links from bold/metric/technology-stack parsing.
    links = []
    def protect(match):
        links.append(match.group())
        return '\x00' + chr(0xE000 + len(links)-1) + '\x00'
    masked = _MARKDOWN_LINK.sub(protect, text)
    if role == "heading":
        masked = masked.upper()
    for value, bold, italic in _styled_parts(section, masked, role):
        for part in re.split(r'(\x00[\ue000-\uf8ff]\x00)', value):
            if not part:
                continue
            if re.fullmatch(r'\x00[\ue000-\uf8ff]\x00', part):
                for label, target in _link_parts(links[ord(part[1])-0xE000]):
                    if label:
                        yield label, bold, italic, target
            else:
                yield part, bold, italic, None


def _docx_link(paragraph, label, target, size, bold=False, italic=False):
    link = OxmlElement('w:hyperlink')
    link.set(qn('r:id'), paragraph.part.relate_to(target, RT.HYPERLINK, is_external=True))
    run = _docx_run(paragraph, label, size, bold, italic)
    run.underline = True
    run.font.color.rgb = RGBColor.from_string('24566B')
    link.append(run._r)
    paragraph._p.append(link)


def _docx_contact(paragraph, text):
    for label, target in _link_parts(text, contact=True):
        if label:
            if target:
                _docx_link(paragraph, label, target, 9.5)
            else:
                _docx_run(paragraph, label, 9.5)


def _pdf_contact(text, style):
    parts = []
    for label, target in _link_parts(text, contact=True):
        label = escape(label).replace("\n", "<br/>")
        if target:
            label = f'<link href="{escape(target, quote=True)}" color="#24566B"><u>{label}</u></link>'
        parts.append(label)
    return Paragraph("".join(parts), style)


# Conservative fallback: emphasize measurable quantities when the AI has
# not supplied explicit emphasis. No technology or candidate-specific list.
_METRIC = re.compile(r"(?<!\w)\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:%|ms\b|GB\b|MB\b|seconds?\b|minutes?\b|hours?\b|pages?\b|users?\b|requests?\b|projects?\b|x\b)", re.I)


def _highlight_parts(text):
    if re.search(r"\*\*.+?\*\*|__.+?__", text):
        yield from _inline_parts(text)
        return
    cursor = 0
    budget = max(1, int(len(text) * 0.25))
    used = 0
    for match in _METRIC.finditer(text):
        if used + len(match.group()) > budget:
            continue
        yield text[cursor:match.start()], False, False
        yield match.group(), True, False
        cursor = match.end()
        used += len(match.group())
    yield text[cursor:], False, False



def _render_lines(data: ExportResumeData):
    for section, text, bullet in _content_lines(data):
        if text == section.upper():
            yield section, text, "heading"
        elif bullet:
            yield section, _strip_bullet(text) or text, "bullet"
        elif _heading_key(section) in {"ACHIEVEMENTS", "ACHIEVEMENT", "AWARDS AND ACHIEVEMENTS", "HONORS AND AWARDS"}:
            yield section, _strip_bullet(text) or text, "bullet"
        elif SECTION_NAMES.get(_heading_key(section), section).lower() in {
            "experience", "open source contribution", "employment history",
            "work history", "internship experience", "relevant experience",
        }:
            # Keep the existing entry recognition, except for explicitly
            # marked bullets and longer descriptions.
            if not re.match(r"^\s*[●▪]", text) and not (
                re.match(r"^(?:Built|Developed|Implemented|Designed|Fixed|Resolved|Created|Improved|Managed|Led|Worked|Engineered|Reduced|Increased|Collaborated|Contributed|Added|Optimized|Delivered|Maintained|Tested|Supported|Integrated|Automated|Diagnosed|Architected|Assisted|Conducted|Performed|Achieved|Enhanced|Deployed|Refactored|Wrote)\b", text, re.I)
                and " | " not in text
            ) and _entry_line(SECTION_NAMES.get(_heading_key(section), section), text, False):
                yield section, text, "entry"
            else:
                yield section, _strip_bullet(text) or text, "bullet"
        elif _entry_line(section, text, bullet):
            yield section, text, "entry"
        else:
            yield section, text, "body"

def _add_docx_border(paragraph) -> None:
    properties = paragraph._p.get_or_add_pPr()
    borders = OxmlElement('w:pBdr')
    bottom = OxmlElement('w:bottom')
    for key, value in {'val':'single','sz':'4','space':'2','color':'000000'}.items():
        bottom.set(qn('w:' + key), value)
    borders.append(bottom)
    properties.append(borders)


def _docx_run(paragraph, text, size, bold=False, italic=False):
    run = paragraph.add_run(text)
    run.font.name = 'Arial'
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    return run


def export_docx(
    data: ExportResumeData | None = None,
    *,
    candidate_name: str | None = None,
    bullets: list[str] | None = None,
    raw_resume: str | None = None,
) -> bytes:
    data = data or parse_resume_text(raw_resume or '', bullets, candidate_name)
    document = Document()
    page = document.sections[0]
    page.page_width = Pt(A4[0])
    page.page_height = Pt(A4[1])
    page.top_margin = page.bottom_margin = DOCX_PAGE_MARGIN
    page.left_margin = page.right_margin = DOCX_SIDE_MARGIN
    normal = document.styles['Normal']
    normal.font.name = 'Arial'
    normal.font.size = Pt(BODY_SIZE)
    normal.paragraph_format.space_after = Pt(0.5)
    normal.paragraph_format.line_spacing = Pt(BODY_LEADING)
    header = document.add_paragraph()
    header.alignment = WD_ALIGN_PARAGRAPH.CENTER
    header.paragraph_format.line_spacing = Pt(22)
    header.paragraph_format.space_after = Pt(2)
    header.paragraph_format.keep_with_next = True
    _docx_run(header, data.name, 18, bold=True)
    if data.contact:
        contact = document.add_paragraph()
        contact.alignment = WD_ALIGN_PARAGRAPH.CENTER
        contact.paragraph_format.line_spacing = Pt(11.5)
        contact.paragraph_format.space_after = Pt(5)
        contact.paragraph_format.keep_with_next = True
        _docx_contact(contact, data.contact)
    for section, text, role in _render_lines(data):
        p = document.add_paragraph()
        fmt = p.paragraph_format
        fmt.keep_together = True
        if role == 'heading':
            fmt.space_before = Pt(6)
            fmt.space_after = Pt(3)
            fmt.line_spacing = Pt(13)
            fmt.keep_with_next = True
            _add_docx_border(p)
        elif role == 'entry':
            fmt.space_before = Pt(5)
            fmt.keep_with_next = True
        elif role == 'bullet':
            fmt.left_indent = Pt(BULLET_INDENT)
            fmt.first_line_indent = Pt(-BULLET_HANG)
            fmt.tab_stops.add_tab_stop(Pt(BULLET_INDENT))
            _docx_run(p, '•\t', BODY_SIZE)
        for value, bold, italic, target in _linked_styled_parts(section, text, role):
            size = 11 if role == 'heading' else BODY_SIZE
            if target:
                _docx_link(p, value, target, size, bold, italic)
            else:
                _docx_run(p, value, size, bold, italic)
    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def _pdf_styles():
    base = ParagraphStyle('ResumeBase', fontName='Helvetica', fontSize=BODY_SIZE,
                          leading=BODY_LEADING, spaceAfter=0.5, textColor=colors.black)
    return {
        'name': ParagraphStyle('ResumeName', parent=base, fontName='Helvetica-Bold', fontSize=18, leading=22, alignment=1, spaceAfter=2, keepWithNext=True),
        'contact': ParagraphStyle('ResumeContact', parent=base, fontSize=9.5, leading=11.5, alignment=1, spaceAfter=5, keepWithNext=True),
        'heading': ParagraphStyle('ResumeHeading', parent=base, fontSize=11, leading=13, spaceBefore=6, spaceAfter=2, keepWithNext=True),
        'entry': ParagraphStyle('ResumeEntry', parent=base, spaceBefore=5, keepWithNext=True),
        'body': base,
        'bullet': ParagraphStyle('ResumeBullet', parent=base, leftIndent=BULLET_INDENT, bulletIndent=BULLET_INDENT-BULLET_HANG, bulletFontName='Helvetica', bulletFontSize=BODY_SIZE),
    }


def _paragraph(text, style):
    return Paragraph(escape(text).replace('\n', '<br/>') or ' ', style)


def export_pdf(
    data: ExportResumeData | None = None,
    *,
    candidate_name: str | None = None,
    bullets: list[str] | None = None,
    raw_resume: str | None = None,
) -> bytes:
    data = data or parse_resume_text(raw_resume or '', bullets, candidate_name)
    styles = _pdf_styles()
    story = [_paragraph(data.name, styles['name'])]
    if data.contact:
        story.append(_pdf_contact(data.contact, styles['contact']))
    for section, text, role in _render_lines(data):
        parts = []
        for value, bold, italic, target in _linked_styled_parts(section, text, role):
            value = escape(value)
            if bold:
                value = '<b>' + value + '</b>'
            if italic:
                value = '<i>' + value + '</i>'
            if target:
                value = f'<link href="{escape(target, quote=True)}" color="#24566B"><u>{value}</u></link>'
            parts.append(value)
        story.append(Paragraph(''.join(parts), styles[role], bulletText='•' if role == 'bullet' else None))
        if role == 'heading':
            rule = HRFlowable(width='100%', thickness=0.5, color=colors.black, spaceBefore=0, spaceAfter=3)
            rule.keepWithNext = True
            story.append(rule)
    buffer = BytesIO()
    document = BaseDocTemplate(buffer, pagesize=A4, leftMargin=SIDE_MARGIN,
        rightMargin=SIDE_MARGIN, topMargin=PAGE_MARGIN, bottomMargin=PAGE_MARGIN)
    frame = Frame(document.leftMargin, document.bottomMargin, document.width, document.height,
                  leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    document.addPageTemplates(PageTemplate(id="Resume", frames=[frame]))
    # Allow natural pagination rather than clipping or rejecting longer resumes.
    document.build(story)
    return buffer.getvalue()
