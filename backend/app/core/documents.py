"""Print-ready documents: Word → PDF conversion and page previews.

Everything happens on our own server; customer files are never sent to a third party.

* A Word upload is converted once, with LibreOffice, and the PDF is stored next to the original.
  That PDF is what we count pages on, price, preview and print, so all four always agree.
* Previews are JPEG pictures of the real PDF pages, reached through a short-lived signed token.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import lru_cache
import io
import logging
import os
from pathlib import Path
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import uuid
import zipfile

from jose import JWTError, jwt

from app.core import storage
from app.core.config import settings

logger = logging.getLogger(__name__)

WORD_DOC = "application/msword"
WORD_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
WORD_TYPES = {WORD_DOC, WORD_DOCX}

CONVERT_TIMEOUT_SECONDS = 90
PREVIEW_TOKEN_MINUTES = 120
# The app asks for a thumbnail or a full page; anything else is rounded to one of these.
THUMB_WIDTH = 360
PAGE_WIDTH = 1440
MAX_ASPECT = 4  # caps the picture height for freakishly tall pages

CACHE_DIR = Path(tempfile.gettempdir()) / "ezprint-preview"
CACHE_SECONDS = 15 * 60

_convert_lock = threading.Lock()  # LibreOffice is heavy: one conversion at a time per process
_render_lock = threading.Lock()  # PDFium is not thread-safe


class DocumentError(Exception):
    """The file can't be used. The message is safe to show to the customer."""


# ------------------------------------------------------------------------------ word → pdf
@lru_cache
def find_libreoffice() -> str | None:
    """LIBREOFFICE_PATH, or the usual install locations. None = Word uploads are switched off."""
    configured = settings.LIBREOFFICE_PATH.strip()
    if configured:
        if Path(configured).is_file():
            return configured
        logger.warning("LIBREOFFICE_PATH does not exist; Word uploads are off.")
        return None
    candidates = [shutil.which("soffice"), shutil.which("libreoffice")]
    for root in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)")):
        if root:
            candidates.append(str(Path(root) / "LibreOffice" / "program" / "soffice.exe"))
    candidates.append("/Applications/LibreOffice.app/Contents/MacOS/soffice")
    return next((c for c in candidates if c and Path(c).is_file()), None)


def accepts_word() -> bool:
    return find_libreoffice() is not None


def printable_key(storage_key: str, content_type: str) -> str:
    """The PDF we print and preview: the upload itself, or a Word file's converted copy."""
    return f"{storage_key}.pdf" if content_type in WORD_TYPES else storage_key


def stored_keys(storage_key: str, content_type: str) -> list[str]:
    """Every object kept for an upload, so deleting a customer's file leaves nothing behind."""
    return list(dict.fromkeys([storage_key, printable_key(storage_key, content_type)]))


# Uploaded documents are untrusted: no macros, and never fetch links or linked pictures.
_LOCKED_DOWN_PROFILE = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
</oor:items>
"""


def _is_word_file(path: Path, content_type: str) -> bool:
    """Check the real contents, so nothing but a Word document ever reaches LibreOffice."""
    if content_type == WORD_DOC:
        with path.open("rb") as handle:
            return handle.read(8) == bytes.fromhex("d0cf11e0a1b11ae1")
    try:
        with zipfile.ZipFile(path) as archive:
            return "word/document.xml" in archive.namelist()
    except (zipfile.BadZipFile, OSError):
        return False


def _run(command: list[str], cwd: Path) -> None:
    """Run LibreOffice and, on a timeout, stop the whole process tree it started."""
    flags = (
        {"creationflags": subprocess.CREATE_NO_WINDOW}
        if os.name == "nt"
        else {"start_new_session": True}
    )
    process = subprocess.Popen(
        command, cwd=cwd, stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **flags,
    )
    try:
        process.wait(timeout=CONVERT_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired:
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(process.pid)],
                           capture_output=True, check=False)
        else:
            os.killpg(process.pid, signal.SIGKILL)
        process.wait(timeout=10)
        raise


def convert_word(storage_key: str, content_type: str) -> None:
    """Convert a stored Word file to PDF and store the result at its ``printable_key``."""
    target = printable_key(storage_key, content_type)
    if storage.stored_size(target):
        return
    soffice = find_libreoffice()
    if not soffice:
        raise DocumentError("Word files aren't available right now. Save it as a PDF and upload that.")
    failed = DocumentError("We couldn't open this Word file. Save it as a PDF and upload that instead.")
    with _convert_lock, tempfile.TemporaryDirectory(
        prefix="ezprint-word-", ignore_cleanup_errors=True
    ) as tmp:
        work = Path(tmp)
        source = work / ("document.doc" if content_type == WORD_DOC else "document.docx")
        storage.copy_to_file(storage_key, source)
        if not _is_word_file(source, content_type):
            raise failed
        profile = work / "profile"
        (profile / "user").mkdir(parents=True)
        (profile / "user" / "registrymodifications.xcu").write_text(
            _LOCKED_DOWN_PROFILE, encoding="utf-8"
        )
        try:
            _run(
                [soffice, f"-env:UserInstallation={profile.as_uri()}", "--headless", "--norestore",
                 "--nolockcheck", "--convert-to", "pdf:writer_pdf_Export",
                 "--outdir", str(work), str(source)],
                work,
            )
        except (subprocess.TimeoutExpired, OSError) as exc:
            logger.warning("Word conversion failed for %s (%s)", storage_key, type(exc).__name__)
            raise failed from exc
        result = work / "document.pdf"
        if not result.is_file() or result.stat().st_size == 0:
            logger.warning("LibreOffice produced no PDF for %s", storage_key)
            raise failed
        storage.store_file(result, target, "application/pdf")


# ------------------------------------------------------------------------------ previews
def create_preview_token(upload_id: str) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {"type": "preview", "uid": upload_id, "iat": now,
         "exp": now + timedelta(minutes=PREVIEW_TOKEN_MINUTES)},
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def read_preview_token(token: str) -> str | None:
    try:
        claims = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError:
        return None
    uid = claims.get("uid")
    return uid if claims.get("type") == "preview" and isinstance(uid, str) else None


def _cache_path(upload_id: str) -> Path:
    return CACHE_DIR / f"{uuid.UUID(upload_id)}.pdf"


def clear_cached_preview(upload_id: str) -> None:
    _cache_path(upload_id).unlink(missing_ok=True)


def _prune_cache() -> None:
    cutoff = time.time() - CACHE_SECONDS
    for path in CACHE_DIR.glob("*"):
        try:
            if path.stat().st_mtime < cutoff:
                path.unlink()
        except OSError:  # another request is reading or removing it
            continue


def _local_pdf(upload_id: str, key: str) -> Path:
    """The PDF on this machine. Cloud files are kept briefly so paging through stays quick."""
    if not settings.uses_cloud_storage:
        path = storage.local_path(key)
        if not path.exists():
            raise DocumentError("This file is no longer available.")
        return path
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    _prune_cache()
    cached = _cache_path(upload_id)
    if not cached.exists():
        partial = cached.with_suffix(f".{uuid.uuid4().hex}.part")
        try:
            storage.copy_to_file(key, partial)
            partial.replace(cached)
        finally:
            partial.unlink(missing_ok=True)
    return cached


def render_page(
    upload_id: str, storage_key: str, content_type: str, page: int, width: int
) -> bytes:
    """A JPEG of one page (1-based) of the PDF that will be printed."""
    import pypdfium2 as pdfium  # imported lazily: only previews need it

    path = _local_pdf(upload_id, printable_key(storage_key, content_type))
    target = THUMB_WIDTH if width <= THUMB_WIDTH else PAGE_WIDTH
    with _render_lock:
        try:
            document = pdfium.PdfDocument(path)
        except pdfium.PdfiumError as exc:
            raise DocumentError(
                "We can't preview this PDF. It may be damaged or locked with a password."
            ) from exc
        try:
            if not 1 <= page <= len(document):
                raise DocumentError("That page doesn't exist.")
            document.init_forms()  # filled-in form fields print, so they must show here too
            sheet = document[page - 1]
            page_width, page_height = sheet.get_size()
            scale = min(target / page_width, target * MAX_ASPECT / page_height)
            picture = sheet.render(scale=scale).to_pil().convert("RGB")
        except pdfium.PdfiumError as exc:
            raise DocumentError("We can't preview this page.") from exc
        finally:
            document.close()
    buffer = io.BytesIO()
    picture.save(buffer, "JPEG", quality=85, optimize=target == THUMB_WIDTH)
    return buffer.getvalue()
