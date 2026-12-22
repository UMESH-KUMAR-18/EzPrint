"""End-to-end storefront, ordering, payment and admin tests on an isolated SQLite database."""

import hashlib
import hmac
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import commerce, storage
from app.core.auth import create_access_token, hash_password
from app.core.config import settings
from app.core.db_setting import Base, get_db
from app.main import app
from app.models.user import User


def make_pdf(pages: int) -> bytes:
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=595, height=842)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


PNG_1PX = bytes.fromhex(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000"
    "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082"
)


class CommerceApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        media = Path(cls.tmp.name)
        cls.patches = [
            patch.object(storage, "MEDIA_DIR", media),
            patch.object(commerce, "MEDIA_DIR", media),
            patch.object(settings, "CLOUD_STORAGE_BUCKET", ""),
            patch.object(settings, "APP_ENV", "development"),
            patch.object(settings, "MERCHANT_UPI_ID", "ezprint@okaxis"),
            patch.object(settings, "UPI_WEBHOOK_SECRET", "whsec-test"),
            patch.object(settings, "ADMIN_EMAILS", ""),
        ]
        for p in cls.patches:
            p.start()
        cls.engine = create_engine(
            "sqlite+pysqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        cls.Session = sessionmaker(bind=cls.engine, autoflush=False, autocommit=False)
        Base.metadata.create_all(bind=cls.engine)

        def override_get_db():
            db = cls.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=cls.engine)
        cls.engine.dispose()
        for p in cls.patches:
            p.stop()
        cls.tmp.cleanup()

    def setUp(self) -> None:
        with self.Session() as db:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()
            commerce.seed_defaults(db)
            customer = User(email="student@example.edu", full_name="Asha")
            admin = User(email="ops@example.com", full_name="Ops", is_admin=True,
                         password_hash=hash_password("admin-password"))
            db.add_all([customer, admin])
            db.commit()
            self.customer_headers = {"Authorization": f"Bearer {create_access_token(customer)}"}
            self.admin_headers = {"Authorization": f"Bearer {create_access_token(admin)}"}

    # ------------------------------------------------------------------ helpers
    def upload_pdf(self, pages: int, headers: dict | None = None) -> dict:
        data = make_pdf(pages)
        presigned = self.client.post(
            "/api/v1/uploads/presign",
            json={"filename": "notes.pdf", "content_type": "application/pdf",
                  "size_bytes": len(data), "kind": "document"},
            headers=headers or {},
        )
        self.assertEqual(presigned.status_code, 200, presigned.text)
        body = presigned.json()
        put = self.client.put(body["upload_url"], content=data, headers=body["headers"])
        self.assertEqual(put.status_code, 204, put.text)
        done = self.client.post(f"/api/v1/uploads/{body['upload']['id']}/complete",
                                headers=headers or {})
        self.assertEqual(done.status_code, 200, done.text)
        return done.json()

    def upload_png(self, headers: dict | None = None) -> dict:
        data = PNG_1PX
        presigned = self.client.post(
            "/api/v1/uploads/presign",
            json={"filename": "certificate.png", "content_type": "image/png",
                  "size_bytes": len(data), "kind": "image"},
            headers=headers or {},
        ).json()
        self.client.put(presigned["upload_url"], content=data, headers=presigned["headers"])
        done = self.client.post(f"/api/v1/uploads/{presigned['upload']['id']}/complete",
                                headers=headers or {})
        self.assertEqual(done.status_code, 200, done.text)
        return done.json()

    def place_doc_order(self, address: dict, pages: int = 2) -> dict:
        upload = self.upload_pdf(pages, self.customer_headers)
        r = self.client.post("/api/v1/orders", headers=self.customer_headers, json={
            "service_slug": "document-printing", "upload_ids": [upload["id"]],
            "address_id": address["id"]})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def add_pin(self, pin: str = "110016", active: bool = True) -> dict:
        r = self.client.post("/api/v1/admin/pincodes", headers=self.admin_headers,
                             json={"pin_code": pin, "city": "New Delhi", "zone_name": "Hauz Khas",
                                   "is_active": active})
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def add_address(self, pin: str = "110016") -> dict:
        r = self.client.post("/api/v1/addresses", headers=self.customer_headers, json={
            "label": "Hostel", "full_name": "Asha Rao", "phone": "9876543210",
            "line1": "Room 204, Aravali Hostel", "city": "New Delhi", "state": "Delhi",
            "pin_code": pin,
        })
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    # ------------------------------------------------------------------ storefront
    def test_services_and_banner_targeting(self) -> None:
        services = self.client.get("/api/v1/services").json()
        self.assertEqual(
            [s["slug"] for s in services],
            ["document-printing", "project-binding", "photo-printing", "id-photos",
             "lamination", "polaroids"],
        )
        self.assertTrue(all(s["options"] for s in services))
        self.assertTrue(all(s["rate_card"] for s in services))
        doc = services[0]
        self.assertIn({"label": "B&W", "value": "₹2/page"}, doc["rate_card"])

        seeded = self.client.get("/api/v1/banners").json()
        self.assertEqual(len(seeded), 3)
        self.assertTrue(seeded[0]["image_url"].startswith("http://testserver/media/banners/"))

        created = self.client.post("/api/v1/admin/banners", headers=self.admin_headers, json={
            "title": "Hauz Khas launch", "image_url": "https://cdn.example.com/b.png",
            "action_type": "service", "action_value": "polaroids", "pin_codes": ["110016"],
        })
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(len(self.client.get("/api/v1/banners?pin_code=560034").json()), 3)
        local = self.client.get("/api/v1/banners?pin_code=110016").json()
        self.assertEqual(len(local), 4)
        self.assertIn("Hauz Khas launch", [b["title"] for b in local])

        bad = self.client.post("/api/v1/admin/banners", headers=self.admin_headers, json={
            "image_url": "https://x/y.png", "pin_codes": ["12"]})
        self.assertEqual(bad.status_code, 422)

        ids = [b["id"] for b in self.client.get("/api/v1/admin/banners",
                                                headers=self.admin_headers).json()]
        reordered = list(reversed(ids))
        self.assertEqual(self.client.post("/api/v1/admin/banners/reorder", headers=self.admin_headers,
                                          json={"ids": reordered}).status_code, 204)
        self.assertEqual([b["id"] for b in self.client.get(
            "/api/v1/admin/banners", headers=self.admin_headers).json()], reordered)

    def test_quote_pricing_rules(self) -> None:
        q = self.client.post("/api/v1/quote", json={
            "service_slug": "document-printing",
            "preferences": {"color": "bw", "sides": "single", "copies": 2},
            "files": [{"page_count": 10}],
        }).json()
        self.assertEqual(q["subtotal"], 10 * 200 * 2)  # 10 pages x ₹2 x 2 copies
        self.assertEqual(q["delivery_fee"], 2900)
        self.assertEqual(q["total"], 4000 + 2900)

        big = self.client.post("/api/v1/quote", json={
            "service_slug": "document-printing",
            "preferences": {"color": "color", "sides": "double", "binding": "spiral"},
            "files": [{"page_count": 30}],
        }).json()
        # 30 x ₹10 = 300, minus 10% = 270, + spiral ₹40 = 310 -> free delivery above ₹199
        self.assertEqual(big["subtotal"], 31000)
        self.assertEqual(big["delivery_fee"], 0)

        invalid = self.client.post("/api/v1/quote", json={
            "service_slug": "document-printing", "preferences": {"color": "neon"},
            "files": [{"page_count": 1}]})
        self.assertEqual(invalid.status_code, 422)
        no_files = self.client.post("/api/v1/quote", json={"service_slug": "photo-printing"})
        self.assertEqual(no_files.status_code, 422)
        self.assertEqual(self.client.post("/api/v1/quote", json={
            "service_slug": "scanning", "files": [{"page_count": 1}]}).status_code, 404)

    def test_new_print_shop_services(self) -> None:
        def quote(slug: str, prefs: dict, files: list[dict]) -> dict:
            r = self.client.post("/api/v1/quote", json={
                "service_slug": slug, "preferences": prefs, "files": files})
            self.assertEqual(r.status_code, 200, r.text)
            return r.json()

        # Mixed: 3 colour pages + 7 B&W pages, 2 copies -> (3*10 + 7*2) * 2 = ₹88
        mixed = quote("document-printing", {"color": "mixed", "color_pages": 3, "copies": 2},
                      [{"page_count": 10}])
        self.assertEqual(mixed["subtotal"], 8800)
        too_many = self.client.post("/api/v1/quote", json={
            "service_slug": "document-printing", "preferences": {"color": "mixed", "color_pages": 11},
            "files": [{"page_count": 10}]})
        self.assertEqual(too_many.status_code, 422)
        # colour_pages is ignored (and dropped) unless the mode is mixed
        plain = quote("document-printing", {"color": "bw", "color_pages": 99}, [{"page_count": 4}])
        self.assertNotIn("color_pages", plain["preferences"])

        # 4 pages per side: 10 pages -> 3 printed sides x ₹2
        handout = quote("document-printing", {"per_sheet": "4"}, [{"page_count": 10}])
        self.assertEqual(handout["subtotal"], 600)

        # Project: 40 B&W pages ₹80 + binding ₹50 + laminated cover ₹20 = ₹150 (+₹29 delivery)
        project = quote("project-binding", {"cover_lamination": "laminated"}, [{"page_count": 40}])
        self.assertEqual(project["subtotal"], 15000)
        self.assertEqual(project["total"], 15000 + 2900)

        # Laminated A4 photo: ₹60 + ₹25 lamination
        photo = quote("photo-printing", {"size": "A4", "lamination": "laminated"}, [{}])
        self.assertEqual(photo["subtotal"], 8500)

        # Print & Laminate: 2-page PDF -> 2 A4 colour pieces x (₹10 + ₹30)
        lam = quote("lamination", {"size": "a4", "color": "color"}, [{"page_count": 2}])
        self.assertEqual(lam["subtotal"], 8000)

    def test_lamination_accepts_pdf_and_photos(self) -> None:
        pdf = self.upload_pdf(1)
        png = self.upload_png()
        q = self.client.post("/api/v1/quote", json={
            "service_slug": "lamination", "preferences": {"size": "id", "color": "color"},
            "files": [{"upload_id": pdf["id"]}, {"upload_id": png["id"]}]})
        self.assertEqual(q.status_code, 200, q.text)
        self.assertEqual(q.json()["subtotal"], 2 * (1000 + 1500))
        # photo-only services still refuse PDFs
        bad = self.client.post("/api/v1/quote", json={
            "service_slug": "photo-printing", "files": [{"upload_id": pdf["id"]}]})
        self.assertEqual(bad.status_code, 422)

    def test_retired_services_are_hidden(self) -> None:
        from app.models.catalog import Service
        with self.Session() as db:
            db.add(Service(slug="scanning", name="Scanning", tagline="old", upload_kind="none",
                           pricing={}, sort_order=9, is_active=True))
            db.commit()
            commerce.seed_defaults(db)
            self.assertFalse(db.get(Service, "scanning").is_active)
        slugs = [s["slug"] for s in self.client.get("/api/v1/admin/services",
                                                    headers=self.admin_headers).json()]
        self.assertNotIn("scanning", slugs)

    def test_app_config_and_reorder(self) -> None:
        cfg = self.client.get("/api/v1/app-config")
        self.assertEqual(cfg.status_code, 200)
        self.assertIn("support_email", cfg.json())

        self.add_pin()
        address = self.add_address()
        first = self.place_doc_order(address, pages=3)
        again = self.client.post(f"/api/v1/orders/{first['id']}/reorder",
                                 headers=self.customer_headers)
        self.assertEqual(again.status_code, 201, again.text)
        body = again.json()
        self.assertNotEqual(body["code"], first["code"])
        self.assertEqual(body["status"], "awaiting_payment")
        self.assertEqual(body["total_paise"], first["total_paise"])
        self.assertEqual([f["upload_id"] for f in body["files"]],
                         [f["upload_id"] for f in first["files"]])
        self.assertIn(first["code"], body["status_history"][0]["note"])
        # someone else can't re-order my order
        self.assertEqual(self.client.post(f"/api/v1/orders/{first['id']}/reorder",
                                          headers=self.admin_headers).status_code, 404)

    def test_admin_pricing_change_applies_to_quotes(self) -> None:
        svc = next(s for s in self.client.get("/api/v1/admin/services",
                                               headers=self.admin_headers).json()
                   if s["slug"] == "document-printing")
        pricing = {**svc["pricing"], "bw_per_page": 1.5}
        r = self.client.put("/api/v1/admin/services/document-printing", headers=self.admin_headers,
                            json={"name": svc["name"], "tagline": svc["tagline"], "badge": None,
                                  "is_active": True, "sort_order": 1, "pricing": pricing})
        self.assertEqual(r.status_code, 200, r.text)
        q = self.client.post("/api/v1/quote", json={"service_slug": "document-printing",
                                                    "files": [{"page_count": 10}]}).json()
        self.assertEqual(q["subtotal"], 1500)

    # ------------------------------------------------------------------ uploads
    def test_pdf_upload_counts_pages_server_side(self) -> None:
        upload = self.upload_pdf(3)
        self.assertEqual(upload["status"], "uploaded")
        self.assertEqual(upload["page_count"], 3)
        # A lying client page count is ignored when the server knows better.
        q = self.client.post("/api/v1/quote", json={
            "service_slug": "document-printing",
            "files": [{"upload_id": upload["id"], "page_count": 1}],
        }).json()
        self.assertEqual(q["subtotal"], 3 * 200)

        rejected = self.client.post("/api/v1/uploads/presign", json={
            "filename": "virus.exe", "content_type": "application/x-msdownload",
            "size_bytes": 10, "kind": "document"})
        self.assertEqual(rejected.status_code, 415)

    # ------------------------------------------------------------------ account
    def test_profile_and_addresses(self) -> None:
        self.assertEqual(self.client.get("/api/v1/me").status_code, 401)
        me = self.client.patch("/api/v1/me", headers=self.customer_headers,
                               json={"full_name": "Asha Rao", "phone": "9876543210"}).json()
        self.assertEqual((me["full_name"], me["phone"]), ("Asha Rao", "9876543210"))

        first = self.add_address()
        self.assertTrue(first["is_default"])
        self.assertFalse(first["serviceable"])
        self.add_pin()
        second = self.add_address("110017")
        listed = self.client.get("/api/v1/addresses", headers=self.customer_headers).json()
        self.assertEqual(listed[0]["id"], first["id"])
        self.assertTrue(listed[0]["serviceable"])

        self.client.post(f"/api/v1/addresses/{second['id']}/default", headers=self.customer_headers)
        listed = self.client.get("/api/v1/addresses", headers=self.customer_headers).json()
        self.assertEqual(listed[0]["id"], second["id"])

        self.assertEqual(self.client.delete(f"/api/v1/addresses/{second['id']}",
                                            headers=self.customer_headers).status_code, 204)
        listed = self.client.get("/api/v1/addresses", headers=self.customer_headers).json()
        self.assertEqual(len(listed), 1)
        self.assertTrue(listed[0]["is_default"])

    # ------------------------------------------------------------------ orders
    def test_full_order_payment_and_fulfilment_flow(self) -> None:
        upload = self.upload_pdf(4)  # uploaded as a guest, claimed at checkout
        address = self.add_address()
        order_body = {"service_slug": "document-printing",
                      "preferences": {"color": "bw", "copies": 1},
                      "upload_ids": [upload["id"]], "address_id": address["id"]}

        blocked = self.client.post("/api/v1/orders", headers=self.customer_headers, json=order_body)
        self.assertEqual(blocked.status_code, 409)
        self.assertIn("expanding", blocked.json()["detail"])

        self.add_pin()
        created = self.client.post("/api/v1/orders", headers=self.customer_headers, json=order_body)
        self.assertEqual(created.status_code, 201, created.text)
        order = created.json()
        self.assertEqual(order["status"], "awaiting_payment")
        self.assertEqual(order["total_paise"], 4 * 200 + 2900)
        self.assertTrue(order["payment"]["upi_url"].startswith("upi://pay?pa=ezprint%40okaxis"))
        self.assertIn(order["code"], order["payment"]["upi_url"])

        history = self.client.get("/api/v1/orders", headers=self.customer_headers).json()
        self.assertEqual([o["id"] for o in history], [order["id"]])

        confirmed = self.client.post(f"/api/v1/orders/{order['id']}/payment/confirm",
                                     headers=self.customer_headers,
                                     json={"reference": "412345678901"}).json()
        self.assertEqual(confirmed["payment_status"], "verifying")

        stats = self.client.get("/api/v1/admin/stats", headers=self.admin_headers).json()
        self.assertEqual(stats["payments_to_verify"], 1)

        early = self.client.patch(f"/api/v1/admin/orders/{order['id']}", headers=self.admin_headers,
                                  json={"status": "printing"})
        self.assertEqual(early.status_code, 409)
        paid = self.client.patch(f"/api/v1/admin/orders/{order['id']}", headers=self.admin_headers,
                                 json={"payment_status": "paid"}).json()
        self.assertEqual((paid["payment_status"], paid["status"]), ("paid", "confirmed"))
        self.assertIsNotNone(paid["sla_deadline"])
        printing = self.client.patch(f"/api/v1/admin/orders/{order['id']}",
                                     headers=self.admin_headers, json={"status": "printing"}).json()
        self.assertEqual(printing["status"], "printing")
        self.assertEqual([h["status"] for h in printing["status_history"]],
                         ["awaiting_payment", "confirmed", "printing"])

        link = self.client.get(f"/api/v1/admin/uploads/{upload['id']}/link",
                               headers=self.admin_headers).json()
        file_resp = self.client.get(link["url"])
        self.assertEqual(file_resp.status_code, 200)
        self.assertTrue(file_resp.content.startswith(b"%PDF"))

        found = self.client.get("/api/v1/admin/orders?q=" + order["code"],
                                headers=self.admin_headers).json()
        self.assertEqual(found["total"], 1)
        self.assertEqual(found["items"][0]["customer"]["email"], "student@example.edu")

    def test_simulated_payment_and_cancel(self) -> None:
        self.add_pin()
        address = self.add_address()
        a = self.place_doc_order(address)
        sim = self.client.post(f"/api/v1/orders/{a['id']}/payment/simulate",
                               headers=self.customer_headers).json()
        self.assertEqual((sim["payment_status"], sim["status"]), ("paid", "confirmed"))
        self.assertIsNone(sim["payment"])

        b = self.place_doc_order(address)
        cancelled = self.client.post(f"/api/v1/orders/{b['id']}/cancel",
                                     headers=self.customer_headers).json()
        self.assertEqual(cancelled["status"], "cancelled")
        self.assertEqual(self.client.post(f"/api/v1/orders/{a['id']}/cancel",
                                          headers=self.customer_headers).status_code, 409)

    def test_payment_webhook_requires_valid_signature(self) -> None:
        self.add_pin()
        address = self.add_address()
        order = self.place_doc_order(address)
        payload = json.dumps({"order_code": order["code"], "status": "paid",
                              "amount_paise": order["total_paise"], "reference": "UTR1"}).encode()
        bad = self.client.post("/api/v1/payments/webhook", content=payload,
                               headers={"X-EzPrint-Signature": "nope"})
        self.assertEqual(bad.status_code, 401)
        sig = hmac.new(b"whsec-test", payload, hashlib.sha256).hexdigest()
        ok = self.client.post("/api/v1/payments/webhook", content=payload,
                              headers={"X-EzPrint-Signature": sig})
        self.assertEqual(ok.status_code, 204)
        fetched = self.client.get(f"/api/v1/orders/{order['id']}",
                                  headers=self.customer_headers).json()
        self.assertEqual(fetched["payment_status"], "paid")

    def test_orders_are_private_to_their_owner(self) -> None:
        self.add_pin()
        address = self.add_address()
        order = self.place_doc_order(address)
        self.assertEqual(self.client.get(f"/api/v1/orders/{order['id']}",
                                         headers=self.admin_headers).status_code, 404)

    # ------------------------------------------------------------------ admin
    def test_admin_access_control_login_and_bulk_pins(self) -> None:
        self.assertEqual(self.client.get("/api/v1/admin/stats",
                                         headers=self.customer_headers).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/admin/stats").status_code, 401)
        login = self.client.post("/api/v1/admin/login",
                                 json={"email": "OPS@example.com", "password": "admin-password"})
        self.assertEqual(login.status_code, 200, login.text)
        self.assertTrue(login.json()["user"]["is_admin"])

        bulk = self.client.post("/api/v1/admin/pincodes/bulk", headers=self.admin_headers, json={
            "text": "110016, New Delhi, Hauz Khas\n560034,Bengaluru,Koramangala\nabc,x\n400001"})
        self.assertEqual(bulk.json()["created"], 2)
        self.assertEqual(len(bulk.json()["errors"]), 2)
        check = self.client.get("/api/v1/serviceability/check/560034").json()
        self.assertTrue(check["serviceable"])
        self.assertEqual(check["city"], "Bengaluru")
        dup = self.client.post("/api/v1/admin/pincodes", headers=self.admin_headers,
                               json={"pin_code": "110016", "city": "Delhi"})
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(self.client.get("/admin/").status_code, 200)


if __name__ == "__main__":
    unittest.main()
