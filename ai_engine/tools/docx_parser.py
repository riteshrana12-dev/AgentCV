import io
from typing import Iterator
from urllib.parse import urlsplit
from docx import Document as DocxDocument
from docx.oxml.ns import qn
from docx.text.run import Run
from langchain_community.document_loaders.blob_loaders import Blob
from langchain_core.document_loaders import BaseBlobParser
from langchain_core.documents import Document as LCDocument



def _paragraph_text(paragraph) -> str:
    parts = []
    for child in paragraph._p:
        if child.tag == qn("w:r"):
            parts.append(Run(child, paragraph).text)
        elif child.tag == qn("w:hyperlink"):
            label = "".join(Run(run, paragraph).text for run in child.findall(qn("w:r")))
            rid = child.get(qn("r:id"))
            rel = paragraph.part.rels.get(rid) if rid else None
            url = rel.target_ref if rel is not None and rel.is_external else ""
            try:
                parsed = urlsplit(url)
                valid = (parsed.scheme in ("http", "https") and parsed.hostname) or parsed.scheme == "mailto"
            except ValueError:
                valid = False
            if valid and label.strip() and not any(c in label for c in "[]\n"):
                url = url.replace("(", "%28").replace(")", "%29").replace(" ", "%20").replace("|", "%7C")
                parts.append(f"[{label}]({url})")
            else:
                parts.append(label)
    return "".join(parts)



class InMemoryDocxParser(BaseBlobParser):

    def lazy_parse(self, blob: Blob) -> Iterator[LCDocument]:
        """
        Parses a Blob containing DOCX byte data into a LangChain Document.
        """
        try:
            # Wrap in-memory byte stream
            file_stream = io.BytesIO(blob.as_bytes())
            doc = DocxDocument(file_stream)
            
            # Extract main paragraph text
            paragraphs_text = [text for p in doc.paragraphs if (text := _paragraph_text(p)).strip()]
            
            # Extract text embedded inside tables (frequently used in ATS resumes)
            table_text = []
            for table in doc.tables:
                for row in table.rows:
                    row_data = []
                    for cell in row.cells:
                        text = "\n".join(_paragraph_text(p) for p in cell.paragraphs).strip()
                        if text:
                            row_data.append(text)
                    if row_data:
                        table_text.append(" | ".join(row_data))

            # Combine all text content with double newlines to retain paragraph separation
            full_text = "\n\n".join(paragraphs_text + table_text)
            
            # Metadata propagation
            metadata = blob.metadata if blob.metadata else {}
            
            yield LCDocument(page_content=full_text, metadata=metadata)
            
        except Exception as e:
            raise ValueError(f"Failed to parse DOCX file '{blob.source}': {str(e)}") from e
