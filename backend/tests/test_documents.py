"""Word conversion and page previews, on an isolated SQLite database and media folder."""

from http.server import BaseHTTPRequestHandler, HTTPServer
import io
import threading
import unittest
from unittest.mock import patch
import zipfile

from PIL import Image

from app.core import documents, storage
from app.core.auth import create_access_token
from app.core.config import settings
from app.core.documents import WORD_DOCX
from app.models.order import Order, Upload
from app.models.user import User
import tests.test_commerce_api as commerce_tests

HAS_LIBREOFFICE = documents.find_libreoffice() is not None


def make_docx(pages: int = 1, linked_picture: str | None = None) -> bytes:
    """A minimal real .docx, optionally with a picture that lives on another server."""
    w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    body = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'.join(
        f"<w:p><w:r><w:t>Page {n + 1}</w:t></w:r></w:p>" for n in range(pages)
    )
    rels = ""
    if linked_picture:
        # A linked (not embedded) DrawingML picture: LibreOffice fetches it unless told not to.
        drawing = "http://schemas.openxmlformats.org/drawingml/2006"
        body += (
            f'<w:p><w:r><w:drawing><wp:inline xmlns:wp="{drawing}/wordprocessingDrawing">'
            '<wp:extent cx="1000000" cy="1000000"/><wp:docPr id="1" name="p"/>'
            f'<a:graphic xmlns:a="{drawing}/main"><a:graphicData uri="{drawing}/picture">'
            f'<pic:pic xmlns:pic="{drawing}/picture"><pic:nvPicPr><pic:cNvPr id="1" name="p"/>'
            "<pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="
            '"http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:link="rIdX"/>'
            '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/>'
            '<a:ext cx="1000000" cy="1000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/>'
            "</a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>"
            "</w:r></w:p>"
        )
        rels = (
            '<Relationship Id="rIdX" Type="http://schemas.openxmlformats.org/officeDocument/2006/'
            f'relationships/image" Target="{linked_picture}" TargetMode="External"/>'
        )
    ns = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"'
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr(
            "[Content_Types].xml",
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" '
            'ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-'
            'officedocument.wordprocessingml.document.main+xml"/></Types>',
        )
        z.writestr(
            "_rels/.rels",
            f'<Relationships {ns}><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/'
            'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            "</Relationships>",
        )
        z.writestr("word/_rels/document.xml.rels", f"<Relationships {ns}>{rels}</Relationships>")
        z.writestr("word/document.xml", f"<w:document {w}><w:body>{body}</w:body></w:document>")
    return buffer.getvalue()


class DocumentTests(unittest.TestCase):
    """Reuses the storefront fixtures without re-running the storefront tests."""

    setUpClass = classmethod(commerce_tests.CommerceApiTests.setUpClass.__func__)
    tearDownClass = classmethod(commerce_tests.CommerceApiTests.tearDownClass.__func__)
    setUp = commerce_tests.CommerceApiTests.setUp
    upload_pdf = commerce_tests.CommerceApiTests.upload_pdf
    upload_png = commerce_tests.CommerceApiTests.upload_png

    def presign(self, data: bytes, name: str = "essay.docx", content_type: str = WORD_DOCX):
        return self.client.post("/api/v1/uploads/presign", json={
            "filename": name, "content_type": content_type, "size_bytes": len(data),
            "kind": "document"}, headers=self.customer_headers)

    def page(self, token: str, page: int = 1, width: int = 360):
        return self.client.get(f"/api/v1/uploads/preview/{token}?page={page}&width={width}")

    # ------------------------------------------------------------------ previews
    def test_every_pdf_page_can_be_previewed_and_no_further(self) -> None:
        done = self.upload_pdf(3, self.customer_headers)
        token = done["preview_token"]
        for number in (1, 2, 3):
            r = self.page(token, number)
            self.assertEqual((r.status_code, r.headers["content-type"]), (200, "image/jpeg"))
            self.assertIn("private", r.headers["cache-control"])
            self.assertEqual(Image.open(io.BytesIO(r.content)).width, documents.THUMB_WIDTH)
        full = Image.open(io.BytesIO(self.page(token, 1, 1440).content))
        self.assertEqual(full.width, 1440)
        self.assertAlmostEqual(full.height / full.width, 842 / 595, places=2)
        self.assertEqual(self.page(token, 4).status_code, 422)
        self.assertEqual(self.page(token, 0).status_code, 422)

    def test_preview_needs_a_valid_token_from_the_owner(self) -> None:
        done = self.upload_pdf(1, self.customer_headers)
        self.assertEqual(self.page("not-a-token").status_code, 403)
        # Another kind of signed token must not open a file.
        self.assertEqual(self.page(storage.create_local_upload_token(done["id"])).status_code, 403)
        with patch.object(documents, "PREVIEW_TOKEN_MINUTES", -1):
            expired = documents.create_preview_token(done["id"])
        self.assertEqual(self.page(expired).status_code, 403)
        # Only the owner can get a token.
        self.assertEqual(self.client.post(f"/api/v1/uploads/{done['id']}/complete").status_code, 403)
        with self.Session() as db:
            other = User(email="other@example.edu", full_name="Other")
            db.add(other)
            db.commit()
            headers = {"Authorization": f"Bearer {create_access_token(other)}"}
        r = self.client.post(f"/api/v1/uploads/{done['id']}/complete", headers=headers)
        self.assertEqual(r.status_code, 403)
        self.assertIsNone(self.upload_png(self.customer_headers)["preview_token"])

    def test_damaged_pdf_says_so_instead_of_faking_a_preview(self) -> None:
        data = b"%PDF-1.7 this is not really a pdf"
        body = self.presign(data, "broken.pdf", "application/pdf").json()
        self.client.put(body["upload_url"], content=data)
        done = self.client.post(f"/api/v1/uploads/{body['upload']['id']}/complete",
                                headers=self.customer_headers).json()
        r = self.page(done["preview_token"])
        self.assertEqual(r.status_code, 422)
        self.assertIn("can't preview", r.json()["detail"])

    def test_cloud_previews_are_cached_briefly_and_then_removed(self) -> None:
        upload_id = self.upload_pdf(2, self.customer_headers)["id"]
        with self.Session() as db:
            key = db.get(Upload, upload_id).storage_key
        source = storage.local_path(key).read_bytes()
        fetched = []

        def fake_copy(storage_key, target):
            fetched.append(storage_key)
            target.write_bytes(source)

        cache = storage.MEDIA_DIR / "preview-cache"
        with patch.object(settings, "CLOUD_STORAGE_BUCKET", "private-bucket"), \
                patch.object(documents, "CACHE_DIR", cache), \
                patch.object(storage, "copy_to_file", fake_copy):
            for number in (1, 2):
                documents.render_page(upload_id, key, "application/pdf", number, 360)
            self.assertEqual(fetched, [key])  # paging doesn't download again
            self.assertEqual(len(list(cache.iterdir())), 1)
            documents.clear_cached_preview(upload_id)
            self.assertEqual(list(cache.iterdir()), [])

    # ------------------------------------------------------------------ word
    def test_word_is_refused_when_it_cannot_be_converted(self) -> None:
        with patch.object(documents, "find_libreoffice", lambda: None):
            self.assertFalse(self.client.get("/api/v1/app-config").json()["accepts_word"])
            r = self.presign(make_docx())
        self.assertEqual(r.status_code, 415)
        self.assertIn("PDF", r.json()["detail"])

    def test_only_real_word_files_reach_the_converter(self) -> None:
        with patch.object(documents, "find_libreoffice", lambda: "soffice"), \
                patch.object(documents, "_run") as run:
            data = b"<html><img src='http://internal/'></html>"
            body = self.presign(data).json()
            r = self.client.put(body["upload_url"], content=data)
            self.assertEqual(r.status_code, 422)
            run.assert_not_called()
        with self.Session() as db:
            upload = db.get(Upload, body["upload"]["id"])
            self.assertEqual(upload.status, "pending")
            self.assertIsNone(storage.stored_size(upload.storage_key))

    @unittest.skipUnless(HAS_LIBREOFFICE, "LibreOffice is not installed")
    def test_word_is_priced_previewed_printed_and_deleted_as_its_pdf(self) -> None:
        data = make_docx(pages=3)
        body = self.presign(data).json()
        self.assertEqual(self.client.put(body["upload_url"], content=data).status_code, 204)
        upload_id = body["upload"]["id"]
        done = self.client.post(f"/api/v1/uploads/{upload_id}/complete",
                                headers=self.customer_headers).json()
        self.assertEqual((done["page_count"], done["status"]), (3, "uploaded"))
        self.assertEqual(self.page(done["preview_token"], 3).status_code, 200)
        quote = self.client.post("/api/v1/quote", headers=self.customer_headers, json={
            "service_slug": "document-printing", "preferences": {},
            "files": [{"upload_id": upload_id, "page_count": 1}]}).json()
        self.assertIn("3 pages", quote["summary"])

        link = self.client.get(f"/api/v1/admin/uploads/{upload_id}/link",
                               headers=self.admin_headers).json()
        self.assertEqual(link["filename"], "essay.docx.pdf")
        opened = self.client.get(link["url"])
        self.assertEqual(opened.headers["content-type"], "application/pdf")
        self.assertTrue(opened.content.startswith(b"%PDF"))

        with self.Session() as db:
            upload = db.get(Upload, upload_id)
            keys = documents.stored_keys(upload.storage_key, upload.content_type)
            self.assertTrue(all(storage.stored_size(k) for k in keys))
            order = Order(files=[{"upload_id": upload_id}])
            self.assertEqual(commerce_tests.commerce.purge_delivered_files(db, order), 1)
            db.commit()
            self.assertEqual([storage.stored_size(k) for k in keys], [None, None])
        self.assertEqual(self.page(done["preview_token"]).status_code, 404)

    @unittest.skipUnless(HAS_LIBREOFFICE, "LibreOffice is not installed")
    def test_word_conversion_never_fetches_linked_pictures(self) -> None:
        hits: list[str] = []

        class Trap(BaseHTTPRequestHandler):
            def do_GET(self):  # noqa: N802
                hits.append(self.path)
                self.send_response(404)
                self.end_headers()

            do_HEAD = do_OPTIONS = do_GET  # noqa: N815

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Trap)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            data = make_docx(linked_picture=f"http://127.0.0.1:{server.server_port}/leak.png")
            body = self.presign(data).json()
            self.assertEqual(self.client.put(body["upload_url"], content=data).status_code, 204)
        finally:
            server.shutdown()
            server.server_close()
        self.assertEqual(hits, [])


if __name__ == "__main__":
    unittest.main()
