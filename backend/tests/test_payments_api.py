"""Cashfree payment lifecycle, against an in-memory stand-in for Cashfree's API."""

import json
import unittest
from unittest.mock import patch

import httpx

from app.core import cashfree
from app.core.cashfree import CashfreeConfigError, load_config, signature_for
from app.core.config import settings
from app.models.order import Order
from app.models.payment import Payment
from tests.test_commerce_api import CommerceApiTests

SECRET = "cfsk_ma_test_secret"


class FakeCashfree:
    """Answers the same requests, with the same shapes, as Cashfree's documented API."""

    def __init__(self) -> None:
        self.orders: dict[str, dict] = {}
        self.payments: dict[str, list] = {}
        self.refunds: dict[str, list] = {}
        self.calls: list[tuple] = []
        self.fail: int | str | None = None
        self.lose_create_reply = False
        self.next_id = 1000

    def request(self, method, url, *, json=None, headers=None, timeout=None):
        self.calls.append((method, url, json, headers))
        assert url.startswith("https://sandbox.cashfree.com/pg"), url
        if self.fail == "timeout":
            raise httpx.ReadTimeout("slow")
        if self.fail:
            return httpx.Response(self.fail, json={"code": "some_error"})
        parts = url.split("/pg/")[1].split("/")
        if method == "POST":
            oid = json["order_id"]
            if oid in self.orders:
                return httpx.Response(409, json={"code": "order_already_exists"})
            self.orders[oid] = {**json, "order_status": "ACTIVE", "payment_session_id": f"session_{oid}"}
            self.payments[oid] = []
            if self.lose_create_reply:
                self.lose_create_reply = False
                raise httpx.ReadTimeout("slow")
            return httpx.Response(200, json=self.orders[oid])
        order = self.orders[parts[1]]
        if method == "PATCH":
            order["order_status"] = json["order_status"]
        if len(parts) == 2:
            return httpx.Response(200, json=order)
        store = self.payments if parts[2] == "payments" else self.refunds
        return httpx.Response(200, json=store.get(parts[1], []))

    def pay(self, oid, status="SUCCESS", amount=None, currency="INR"):
        self.next_id += 1
        entry = {"cf_payment_id": str(self.next_id), "order_id": oid, "payment_status": status,
                 "payment_amount": amount or self.orders[oid]["order_amount"],
                 "payment_currency": currency, "payment_group": "upi", "is_captured": status == "SUCCESS",
                 "payment_time": f"2026-12-28T10:00:00+05:30", "bank_reference": f"UTR{self.next_id}"}
        self.payments[oid].append(entry)
        if status == "SUCCESS":
            self.orders[oid]["order_status"] = "PAID"
        return entry

    def created(self) -> int:
        return sum(1 for c in self.calls if c[0] == "POST")


class PaymentTests(CommerceApiTests):
    """Reuses the storefront fixtures; the inherited tests are filtered out by load_tests."""

    def setUp(self) -> None:
        super().setUp()
        self.gateway = FakeCashfree()
        for p in (
            patch.object(settings, "CASHFREE_ENV", "SANDBOX"),
            patch.object(settings, "CASHFREE_CLIENT_ID", "TEST123"),
            patch.object(settings, "CASHFREE_CLIENT_SECRET", SECRET),
            patch.object(settings, "CASHFREE_API_VERSION", "2026-01-01"),
            patch.object(settings, "CASHFREE_WEBHOOK_SECRET", ""),
            patch.object(cashfree.httpx, "request", self.gateway.request),
        ):
            p.start()
            self.addCleanup(p.stop)
        self.add_zone()
        self.order = self.place_doc_order(self.add_address())
        self.oid = f"{self.order['code']}-1"

    # ---------------------------------------------------------------- helpers
    def post(self, path, headers=None, **kw):
        return self.client.post(f"/api/v1{path}", headers=headers or self.customer_headers, **kw)

    def start(self):
        return self.post(f"/orders/{self.order['id']}/payment/start")

    def verify(self) -> dict:
        response = self.post(f"/orders/{self.order['id']}/payment/verify")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def hook(self, status="SUCCESS", type_="PAYMENT_SUCCESS_WEBHOOK", oid=None, secret=SECRET, data=None):
        body = json.dumps({"type": type_, "event_time": "x", "data": data or {
            "order": {"order_id": oid or self.oid}, "payment": {"payment_status": status}}}).encode()
        ts = "1746427759733"
        return self.client.post("/api/v1/payments/cashfree/webhook", content=body, headers={
            "x-webhook-timestamp": ts, "x-webhook-signature": signature_for(secret, ts, body)})

    def row(self) -> Order:
        with self.Session() as db:
            return db.get(Order, self.order["id"])

    def rows(self) -> list[Payment]:
        with self.Session() as db:
            return db.query(Payment).order_by(Payment.attempt).all()

    # ---------------------------------------------------------------- checkout
    def test_start_uses_server_amount_and_hides_secrets(self) -> None:
        response = self.start()
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["checkout"], {"environment": "SANDBOX", "session_id": f"session_{self.oid}",
                                            "gateway_order_id": self.oid})
        self.assertNotIn(SECRET, response.text)
        method, url, sent, headers = self.gateway.calls[0]
        self.assertEqual((method, url), ("POST", "https://sandbox.cashfree.com/pg/orders"))
        self.assertEqual(round(sent["order_amount"] * 100), self.order["total_paise"])
        self.assertRegex(sent["customer_details"]["customer_phone"], r"^\d{10}$")
        self.assertRegex(sent["customer_details"]["customer_id"], r"^[a-z0-9]+$")
        self.assertEqual(headers["x-api-version"], "2026-01-01")

    def test_client_cannot_set_amount_or_status(self) -> None:
        self.post(f"/orders/{self.order['id']}/payment/start", json={"amount": 1, "status": "SUCCESS"})
        self.assertEqual(round(self.gateway.orders[self.oid]["order_amount"] * 100), self.order["total_paise"])
        self.assertEqual(self.post(f"/orders/{self.order['id']}/payment/confirm",
                                   json={"reference": "123"}).status_code, 409)
        self.assertEqual(self.row().payment_status, "pending")

    def test_only_the_owner_can_pay_or_verify(self) -> None:
        for action in ("start", "verify"):
            path = f"/orders/{self.order['id']}/payment/{action}"
            self.assertEqual(self.post(path, headers=self.admin_headers).status_code, 404)
            self.assertEqual(self.client.post(f"/api/v1{path}").status_code, 401)

    def test_duplicate_start_reuses_the_checkout(self) -> None:
        first, second = self.start().json(), self.start().json()
        self.assertEqual(first["checkout"], second["checkout"])
        self.assertEqual(self.gateway.created(), 1)

    def test_lost_create_reply_is_recovered(self) -> None:
        self.gateway.lose_create_reply = True
        self.assertEqual(self.start().status_code, 503)
        self.assertEqual(self.start().json()["checkout"]["session_id"], f"session_{self.oid}")
        posts = [c for c in self.gateway.calls if c[0] == "POST"]
        self.assertEqual(posts[0][2], posts[1][2])
        self.assertEqual(posts[0][3]["x-idempotency-key"], posts[1][3]["x-idempotency-key"])
        self.assertEqual(len(self.rows()), 1)

    def test_rejected_create_gets_a_fresh_id_next_time(self) -> None:
        self.gateway.fail = 401
        self.assertEqual(self.start().status_code, 503)
        self.gateway.fail = None
        self.assertEqual(self.start().json()["checkout"]["gateway_order_id"], f"{self.order['code']}-2")

    def test_expired_checkout_is_replaced(self) -> None:
        self.start()
        self.gateway.orders[self.oid]["order_status"] = "EXPIRED"
        self.assertEqual(self.start().json()["checkout"]["gateway_order_id"], f"{self.order['code']}-2")

    # ---------------------------------------------------------------- verification
    def test_success_is_verified_and_recorded(self) -> None:
        self.start()
        self.assertEqual(self.verify()["order"]["payment_status"], "pending")  # nothing paid yet
        self.gateway.pay(self.oid)
        result = self.verify()
        self.assertEqual((result["order"]["payment_status"], result["order"]["status"]), ("paid", "confirmed"))
        self.assertIsNotNone(result["order"]["sla_deadline"])
        row = self.rows()[0]
        self.assertEqual((row.status, row.method, row.environment, row.gateway_payment_id),
                         ("SUCCESS", "upi", "SANDBOX", "1001"))
        self.assertIsNotNone(row.verified_at)
        self.assertIsNone(self.start().json()["checkout"])

    def test_failed_and_dropped_payments_can_be_retried(self) -> None:
        self.start()
        self.gateway.pay(self.oid, "FAILED")
        self.assertEqual(self.verify()["order"]["payment_status"], "failed")
        self.gateway.pay(self.oid, "USER_DROPPED")
        result = self.verify()
        self.assertEqual((result["attempt_status"], result["order"]["payment_status"]),
                         ("USER_CANCELLED", "pending"))
        self.assertIsNotNone(self.start().json()["checkout"])
        self.gateway.pay(self.oid)
        self.assertEqual(self.verify()["order"]["payment_status"], "paid")

    def test_pending_blocks_a_second_payment_then_resolves(self) -> None:
        self.start()
        entry = self.gateway.pay(self.oid, "PENDING")
        self.assertEqual(self.verify()["order"]["payment_status"], "verifying")
        self.assertIsNone(self.start().json()["checkout"])
        self.assertEqual(self.post(f"/orders/{self.order['id']}/cancel").status_code, 409)
        entry.update(payment_status="SUCCESS", is_captured=True)
        self.assertEqual(self.verify()["order"]["payment_status"], "paid")

    def test_wrong_amount_or_currency_is_never_accepted(self) -> None:
        self.start()
        entry = self.gateway.pay(self.oid, amount=1)
        self.assertEqual(self.verify()["order"]["status"], "awaiting_payment")
        entry.update(payment_amount=self.gateway.orders[self.oid]["order_amount"], payment_currency="USD")
        self.assertEqual(self.verify()["order"]["status"], "awaiting_payment")
        self.assertIn("doesn't match", self.rows()[0].review_note)

    def test_gateway_outage_changes_nothing(self) -> None:
        self.start()
        for failure in (500, "timeout"):
            self.gateway.fail = failure
            self.assertEqual(self.post(f"/orders/{self.order['id']}/payment/verify").status_code, 503)
        self.assertEqual(self.row().payment_status, "pending")

    # ---------------------------------------------------------------- webhooks
    def test_webhook_confirms_when_the_app_was_closed(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        self.assertEqual(self.hook().json(), {"result": "SUCCESS"})
        self.assertEqual(self.row().payment_status, "paid")

    def test_duplicate_and_stale_webhooks_change_nothing(self) -> None:
        self.start()
        self.gateway.pay(self.oid, "FAILED")
        self.gateway.pay(self.oid)
        self.hook()
        before = self.row()
        for _ in range(3):
            self.assertEqual(self.hook().status_code, 200)
        self.assertEqual(self.hook("FAILED", "PAYMENT_FAILED_WEBHOOK").json(), {"result": "SUCCESS"})
        after = self.row()
        self.assertEqual(after.status_history, before.status_history)
        self.assertEqual(after.sla_deadline, before.sla_deadline)
        self.assertEqual([h["status"] for h in after.status_history], ["awaiting_payment", "confirmed"])

    def test_webhook_needs_a_valid_signature_and_a_real_payment(self) -> None:
        self.start()
        self.assertEqual(self.hook(secret="wrong").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/payments/cashfree/webhook", content=b"{}").status_code, 401)
        # Correctly signed, but Cashfree's API shows no payment: still not paid.
        self.assertEqual(self.hook().status_code, 200)
        self.assertEqual(self.row().payment_status, "pending")
        self.assertEqual(self.hook(oid="unknown-order").json(), {"result": "ignored"})

    def test_webhook_asks_for_a_retry_when_it_cannot_verify(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        self.gateway.fail = "timeout"
        self.assertEqual(self.hook().status_code, 503)
        self.gateway.fail = None
        self.assertEqual(self.hook().status_code, 200)
        self.assertEqual(self.row().payment_status, "paid")

    def test_previous_secret_works_during_rotation(self) -> None:
        with patch.object(settings, "CASHFREE_WEBHOOK_SECRET", "old-secret"):
            self.assertEqual(self.hook(secret="old-secret").status_code, 200)

    def test_refunds(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        self.hook()
        total = self.order["total_paise"] / 100
        data = {"refund": {"order_id": self.oid}}
        self.gateway.refunds[self.oid] = [{"refund_status": "SUCCESS", "refund_amount": 1}]
        self.hook(type_="REFUND_STATUS_WEBHOOK", data=data)
        self.assertEqual(self.row().payment_status, "paid")
        self.assertIn("Partly refunded", self.rows()[0].review_note)
        self.gateway.refunds[self.oid].append({"refund_status": "SUCCESS", "refund_amount": total - 1})
        self.hook(type_="REFUND_STATUS_WEBHOOK", data=data)
        self.assertEqual((self.row().payment_status, self.rows()[0].status), ("refunded", "REFUNDED"))

    # ---------------------------------------------------------------- cancelling and duplicates
    def test_cancel_closes_the_checkout_and_late_money_is_flagged(self) -> None:
        self.start()
        self.assertEqual(self.post(f"/orders/{self.order['id']}/cancel").json()["status"], "cancelled")
        self.assertEqual(self.gateway.orders[self.oid]["order_status"], "TERMINATED")
        self.assertEqual(self.start().status_code, 409)
        self.gateway.pay(self.oid)
        self.hook()
        self.assertEqual((self.row().status, self.row().payment_status), ("cancelled", "paid"))
        self.assertIn("Refund", self.rows()[0].review_note)

    def test_cancel_is_refused_when_the_payment_already_went_through(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        self.assertEqual(self.post(f"/orders/{self.order['id']}/cancel").status_code, 409)
        self.assertEqual((self.row().status, self.row().payment_status), ("confirmed", "paid"))

    def test_second_successful_payment_never_fulfils_twice(self) -> None:
        self.start()
        self.gateway.orders[self.oid]["order_status"] = "EXPIRED"
        self.start()
        second = f"{self.order['code']}-2"
        self.gateway.pay(second)
        self.hook(oid=second)
        self.gateway.pay(self.oid)
        self.hook()
        self.assertEqual([h["status"] for h in self.row().status_history], ["awaiting_payment", "confirmed"])
        self.assertIn("paid twice", self.rows()[0].review_note)

    # ---------------------------------------------------------------- admin and configuration
    def test_admin_sees_and_checks_payments(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        path = f"/orders/{self.order['id']}/payment/check"
        self.assertEqual(self.post("/admin" + path).status_code, 403)
        checked = self.post("/admin" + path, headers=self.admin_headers).json()
        self.assertEqual((checked["payment_status"], checked["payments"][0]["status"]), ("paid", "SUCCESS"))
        self.assertNotIn("session", json.dumps(checked["payments"]))

    def test_configuration_never_falls_back(self) -> None:
        def config(**values):
            patches = [patch.object(settings, k, v) for k, v in values.items()]
            for p in patches:
                p.start()
            try:
                return load_config()
            finally:
                for p in patches:
                    p.stop()

        for bad in ({"CASHFREE_ENV": "LIVE"}, {"CASHFREE_ENV": ""}, {"CASHFREE_CLIENT_SECRET": ""},
                    {"CASHFREE_API_VERSION": ""}, {"CASHFREE_ENV": "PRODUCTION"},
                    {"CASHFREE_CLIENT_SECRET": "cfsk_ma_prod_x"}, {"APP_ENV": "production"}):
            with self.subTest(bad), self.assertRaises(CashfreeConfigError) as caught:
                config(**bad)
            self.assertNotIn(SECRET, str(caught.exception))
        self.assertIsNone(config(CASHFREE_ENV="", CASHFREE_CLIENT_ID="", CASHFREE_CLIENT_SECRET=""))
        live = config(CASHFREE_ENV="PRODUCTION", CASHFREE_CLIENT_SECRET="cfsk_ma_prod_x", APP_ENV="production")
        self.assertEqual(live.base_url, "https://api.cashfree.com/pg")
        self.assertNotIn("cfsk", repr(live))

    def test_broken_configuration_turns_payments_off(self) -> None:
        with patch.object(settings, "CASHFREE_ENV", "LIVE"):
            self.assertEqual(self.start().status_code, 503)
            info = self.client.get(f"/api/v1/orders/{self.order['id']}", headers=self.customer_headers).json()
        self.assertEqual((info["payment"]["provider"], info["payment"]["configured"], info["payment"]["upi_url"]),
                         ("cashfree", False, None))

    def test_sandbox_payments_do_not_count_in_production(self) -> None:
        self.start()
        self.gateway.pay(self.oid)
        with patch.object(settings, "CASHFREE_ENV", "PRODUCTION"), \
             patch.object(settings, "CASHFREE_CLIENT_SECRET", "cfsk_ma_prod_x"):
            self.assertIsNone(self.verify()["attempt_status"])
            self.assertEqual(self.post(f"/orders/{self.order['id']}/payment/simulate").status_code, 404)
        self.assertEqual(self.row().payment_status, "pending")


def load_tests(loader, _tests, _pattern):
    own = [name for name in vars(PaymentTests) if name.startswith("test_")]
    return unittest.TestSuite(PaymentTests(name) for name in own)


if __name__ == "__main__":
    unittest.main()
