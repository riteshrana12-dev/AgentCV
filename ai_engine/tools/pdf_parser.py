import re
from io import BytesIO
from urllib.parse import urlsplit

import pymupdf
from langchain_community.document_loaders.blob_loaders import Blob
from langchain_community.document_loaders.parsers.pdf import PyPDFParser
from pypdf import PdfReader


def _normalize_pdf_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t\f\v]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_with_langchain(file_bytes: bytes) -> str:
    blob = Blob.from_data(file_bytes, mime_type="application/pdf")
    parser = PyPDFParser()
    pages = [doc.page_content or "" for doc in parser.lazy_parse(blob)]
    return "\n\n".join(pages)


def _extract_with_pypdf(file_bytes: bytes) -> str:
    reader = PdfReader(BytesIO(file_bytes))
    pages = []
    for page in reader.pages:
        page_text = page.extract_text() or ""
        if page_text:
            pages.append(page_text)
    return "\n\n".join(pages)



def _preserve_hyperlinks(file_bytes: bytes, text: str) -> str:
    links = {}
    with pymupdf.open(stream=file_bytes, filetype="pdf") as document:
        for page in document:
            for link in page.get_links():
                url = link.get("uri", "")
                try:
                    parsed = urlsplit(url)
                    if not ((parsed.scheme in ("http", "https") and parsed.hostname) or parsed.scheme == "mailto"):
                        continue
                except ValueError:
                    continue
                label = " ".join(page.get_textbox(link["from"]).split())
                if label and not any(c in label for c in "[]"):
                    links.setdefault(label, set()).add(url)
    # Only replace unambiguous labels. Never guess between repeated links.
    replacements = []
    for label, urls in links.items():
        if len(urls) != 1:
            continue
        pattern = r"(?<!\w)" + r"\s+".join(map(re.escape, label.split())) + r"(?!\w)"
        matches = list(re.finditer(pattern, text))
        if len(matches) == 1:
            match = matches[0]
            url = next(iter(urls)).replace("(", "%28").replace(")", "%29").replace(" ", "%20").replace("|", "%7C")
            replacements.append((match.start(), match.end(), f"[{label}]({url})"))
    end = len(text)
    for start, stop, value in sorted(replacements, reverse=True):
        if stop <= end:
            text = text[:start] + value + text[stop:]
            end = start
    return text



def extract_text_from_pdf(file_bytes: bytes) -> str:
    text = _extract_with_langchain(file_bytes)
    if not text or not text.strip():
        text = _extract_with_pypdf(file_bytes)
    if text and text.strip():
        return _preserve_hyperlinks(file_bytes, _normalize_pdf_text(text))
    raise ValueError(
        "Unable to extract readable text from the uploaded PDF. "
        "It may be scanned/image-based, password-protected, or corrupted."
    )

