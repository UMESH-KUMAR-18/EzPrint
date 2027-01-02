"""Ordering several services in one go: one bill, one delivery fee, one payment."""

import unittest

from sqlalchemy import create_engine, inspect, text
from unittest.mock import patch

from app.core import db_setting
from app.models.order import Order, Upload
from app.schemas.commerce import QuoteLine, QuoteOut
from app.core.commerce import combine_quotes
from tests import test_commerce_api as storefront


def priced(subtotal: int, fee: int = 2900, free_above: int | None = 19900) -> QuoteOut:
    """A single-service quote, with the same delivery rule as catalog.compute_quote."""
    delivery = 0 if free_above and subtotal >= free_above else fee
    return QuoteOut(lines=[QuoteLine(label="Print", amount=subtotal)], subtotal=subtotal,
                    delivery_fee=delivery, delivery_label="Delivery",
                    free_delivery_above=free_above, total=subtotal + delivery, summary="1 page")


class CombineQuotesTests(unittest.TestCase):
    def test_delivery_is_charged_once(self) -> None:
        bill = combine_quotes([("A", priced(1000)), ("B", priced(2000))])
        self.assertEqual((bill.subtotal, bill.delivery_fee, bill.total), (3000, 2900, 5900))
        self.assertEqual([(line.label, line.amount) for line in bill.lines],
                         [("A", 1000), ("B", 2000)])
        self.assertEqual(bill.free_delivery_above, 19900)

    def test_items_together_can_earn_free_delivery(self) -> None:
        bill = combine_quotes([("A", priced(10000)), ("B", priced(9900))])
        self.assertEqual((bill.delivery_fee, bill.total), (0, 19900))

    def test_different_rates_never_cost_more_than_separate_orders(self) -> None:
        cases = [
            [priced(1000, 2900), priced(1000, 4900, 50000)],
            [priced(25000), priced(1000, 4900, 50000)],
            [priced(25000), priced(1000, 4900, None)],
            [priced(1000, 0, None), priced(1000)],
            [priced(1000, 0, None), priced(1000, 0, None)],
        ]
        fees = []
        for quotes in cases:
            bill = combine_quotes([(str(n), q) for n, q in enumerate(quotes)])
            self.assertEqual(bill.total, bill.subtotal + bill.delivery_fee)
            self.assertLessEqual(bill.total, sum(q.total for q in quotes))
            fees.append(bill.delivery_fee)
        self.assertEqual(fees, [4900, 4900, 4900, 2900, 0])

    def test_one_item_keeps_its_itemised_bill(self) -> None:
        quote = priced(1000)
        self.assertIs(combine_quotes([("A", quote)]), quote)


class CartApiTests(storefront.CommerceApiTests):
    """Runs on the storefront test's isolated database; its own tests are not repeated here."""

    def cart(self, headers: dict | None = None) -> list[dict]:
        pdf = self.upload_pdf(4, headers)
        photo = self.upload_png(headers)
        return [
            {"service_slug": "document-printing", "preferences": {"color": "bw", "copies": 2},
             "upload_ids": [pdf["id"]], "notes": "Staple please"},
            {"service_slug": "photo-printing", "preferences": {"size": "4x6", "copies": 3},
             "upload_ids": [photo["id"]]},
        ]

    def test_guest_cart_is_priced_with_one_delivery_fee(self) -> None:
        r = self.client.post("/api/v1/cart/quote", json={"items": self.cart()})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertEqual([i["quote"]["subtotal"] for i in body["items"]], [1600, 3600])
        self.assertEqual(body["quote"]["delivery_fee"], 2900)
        self.assertEqual(body["quote"]["total"], 1600 + 3600 + 2900)

    def test_item_that_cannot_be_ordered_does_not_hide_the_rest(self) -> None:
        items = self.cart()
        items[1]["upload_ids"] = ["missing"]
        body = self.client.post("/api/v1/cart/quote", json={"items": items}).json()
        self.assertIsNone(body["items"][0]["error"])
        self.assertIn("couldn't be found", body["items"][1]["error"])
        self.assertEqual(body["quote"]["subtotal"], 1600)

        # Nobody can price another customer's file.
        private = self.cart(self.customer_headers)
        body = self.client.post("/api/v1/cart/quote", json={"items": private}).json()
        self.assertTrue(all(i["error"] for i in body["items"]))
        self.assertIsNone(body["quote"])

    def test_order_with_several_services(self) -> None:
        self.add_zone()
        address = self.add_address()
        items = self.cart()  # uploaded as a guest, claimed when the order is placed
        r = self.client.post("/api/v1/orders", headers=self.customer_headers,
                             json={"items": items, "address_id": address["id"]})
        self.assertEqual(r.status_code, 201, r.text)
        order = r.json()
        self.assertEqual(order["service_name"], "Document Printing + 1 more")
        self.assertEqual(order["total_paise"], 8100)
        self.assertEqual(order["payment"]["amount"], 8100)
        self.assertEqual(len(order["files"]), 2)
        first, second = order["items"]
        self.assertEqual((first["service_slug"], first["subtotal"], first["notes"]),
                         ("document-printing", 1600, "Staple please"))
        self.assertIn("2 copies", first["preference_labels"])
        self.assertEqual((second["service_slug"], second["subtotal"], second["notes"]),
                         ("photo-printing", 3600, None))
        self.assertEqual([f["upload_id"] for f in second["files"]], items[1]["upload_ids"])

        # The same services again, as one new order.
        again = self.client.post(f"/api/v1/orders/{order['id']}/reorder",
                                 headers=self.customer_headers).json()
        self.assertEqual([i["service_slug"] for i in again["items"]],
                         ["document-printing", "photo-printing"])
        self.assertEqual(again["total_paise"], 8100)
        self.client.post(f"/api/v1/orders/{again['id']}/cancel", headers=self.customer_headers)

        # One payment confirms everything; the shop sees each item; delivery deletes every file.
        paid = self.client.post(f"/api/v1/orders/{order['id']}/payment/simulate",
                                headers=self.customer_headers).json()
        self.assertEqual((paid["status"], paid["payment_status"]), ("confirmed", "paid"))
        seen = self.client.get(f"/api/v1/admin/orders/{order['id']}",
                               headers=self.admin_headers).json()
        self.assertEqual([i["service_name"] for i in seen["items"]],
                         ["Document Printing", "Photo Printing"])
        done = self.client.patch(f"/api/v1/admin/orders/{order['id']}",
                                 headers=self.admin_headers, json={"status": "delivered"})
        self.assertEqual(done.status_code, 200, done.text)
        with self.Session() as db:
            for f in order["files"]:
                self.assertEqual(db.get(Upload, f["upload_id"]).status, "deleted")

    def test_one_bad_item_places_nothing(self) -> None:
        self.add_zone()
        address = self.add_address()
        items = self.cart()
        items[1]["upload_ids"] = []
        r = self.client.post("/api/v1/orders", headers=self.customer_headers,
                             json={"items": items, "address_id": address["id"]})
        self.assertEqual(r.status_code, 422)
        with self.Session() as db:
            self.assertEqual(db.query(Order).count(), 0)
            self.assertIsNone(db.get(Upload, items[0]["upload_ids"][0]).user_id)

    def test_request_needs_items_or_a_service(self) -> None:
        for body in ({}, {"items": []}, {"items": self.cart(), "service_slug": "menus"},
                     {"items": self.cart()[:1] * 11}):
            r = self.client.post("/api/v1/orders", headers=self.customer_headers,
                                 json={"address_id": 1, **body})
            self.assertEqual(r.status_code, 422, r.text)

    def test_orders_from_before_the_cart_still_list_their_service(self) -> None:
        self.add_zone()
        order = self.place_doc_order(self.add_address(), pages=3)
        with self.Session() as db:
            db.get(Order, order["id"]).items = None
            db.commit()
        old = self.client.get(f"/api/v1/orders/{order['id']}", headers=self.customer_headers).json()
        self.assertEqual(len(old["items"]), 1)
        self.assertEqual(old["items"][0]["service_slug"], "document-printing")
        self.assertEqual(old["items"][0]["subtotal"], 600)
        self.assertEqual(old["items"][0]["files"], old["files"])


# Inherit the helpers and database, not the tests.
for _name in dir(storefront.CommerceApiTests):
    if _name.startswith("test_") and _name not in CartApiTests.__dict__:
        setattr(CartApiTests, _name, None)


class UpgradeTests(unittest.TestCase):
    def test_existing_orders_table_gains_the_items_column(self) -> None:
        engine = create_engine("sqlite+pysqlite://")
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE orders (id INTEGER PRIMARY KEY)"))
        with patch.object(db_setting, "engine", engine):
            db_setting._add_missing_columns()
            db_setting._add_missing_columns()  # safe to run on every start
        self.assertIn("items", {c["name"] for c in inspect(engine).get_columns("orders")})


# Importing the module must not collect its tests a second time.
del storefront
