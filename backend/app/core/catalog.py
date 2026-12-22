"""Service catalogue (option schemas + default rates) and the server-side price engine.

The catalogue mirrors what the shop can physically produce with its equipment:

* B&W laser printer   → document / project printing
* Colour printer      → colour & mixed documents, photos, ID photos, polaroids
* Lamination machine  → Print & Laminate, laminated photos, laminated project covers
* Spiral binder       → spiral-bound documents and project/thesis binding

Rates are stored in rupees inside ``Service.pricing`` so admins can edit them, while every
computed amount is an integer number of paise.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Callable

# ---------------------------------------------------------------------------
# Option schemas. The mobile app renders these generically as pill toggles and steppers.
#   show_if      – only shown (and only priced) when another option has a given value
#   cap_to_pages – the app caps the stepper at the number of uploaded pages
# ---------------------------------------------------------------------------


def _choice(key: str, label: str, choices: list[tuple[str, str, str | None]], default: str,
            show_if: dict[str, str] | None = None):
    option: dict[str, Any] = {
        "key": key,
        "label": label,
        "type": "choice",
        "default": default,
        "choices": [{"value": v, "label": lbl, "hint": hint} for v, lbl, hint in choices],
    }
    if show_if:
        option["show_if"] = show_if
    return option


def _stepper(key: str, label: str, default: int, minimum: int, maximum: int, step: int = 1,
             unit: str | None = None, show_if: dict[str, str] | None = None,
             cap_to_pages: bool = False):
    option: dict[str, Any] = {
        "key": key,
        "label": label,
        "type": "stepper",
        "default": default,
        "min": minimum,
        "max": maximum,
        "step": step,
        "unit": unit,
    }
    if show_if:
        option["show_if"] = show_if
    if cap_to_pages:
        option["cap_to_pages"] = True
    return option


_COLOUR_MODE = _choice(
    "color",
    "Print colour",
    [("bw", "B&W", "Crisp text"), ("color", "Colour", "Every page"),
     ("mixed", "Mixed", "Some pages")],
    "bw",
)
_COLOUR_PAGES = _stepper(
    "color_pages", "Colour pages", 1, 1, 2000, unit="page",
    show_if={"key": "color", "value": "mixed"}, cap_to_pages=True,
)
_SIDES = _choice(
    "sides", "Sides",
    [("single", "Single-sided", None), ("double", "Double-sided", "Saves paper")], "single",
)
_DELIVERY = {"delivery_fee": 29, "free_delivery_above": 199}

SERVICE_DEFINITIONS: list[dict[str, Any]] = [
    {
        "slug": "document-printing",
        "name": "Document Printing",
        "tagline": "Notes, assignments & reports in B&W or colour",
        "upload_kind": "pdf",
        "badge": "Most popular",
        "max_files": 10,
        "sort_order": 1,
        "options": [
            _COLOUR_MODE,
            _COLOUR_PAGES,
            _SIDES,
            _choice("per_sheet", "Pages per side",
                    [("1", "1", "Standard"), ("2", "2", "Handouts"), ("4", "4", "Notes")], "1"),
            _choice("binding", "Finishing",
                    [("none", "Loose", None), ("staple", "Stapled", None), ("spiral", "Spiral bound", None)],
                    "none"),
            _stepper("copies", "Copies", 1, 1, 50, unit="copy"),
        ],
        "pricing": {
            "bw_per_page": 2,
            "color_per_page": 10,
            "double_sided_discount_pct": 10,
            "staple_per_set": 5,
            "spiral_per_set": 40,
            **_DELIVERY,
        },
    },
    {
        "slug": "project-binding",
        "name": "Project & Thesis Binding",
        "tagline": "Printed, spiral-bound & ready to submit",
        "upload_kind": "pdf",
        "badge": "For students",
        "max_files": 3,
        "sort_order": 2,
        "options": [
            _COLOUR_MODE,
            _COLOUR_PAGES,
            _SIDES,
            _choice("back_cover", "Back cover", [("black", "Black", None), ("blue", "Blue", None)], "black"),
            _choice("cover_lamination", "Front cover",
                    [("none", "Clear sheet", "Included"), ("laminated", "Laminated", "Spill-proof")], "none"),
            _stepper("copies", "Copies", 1, 1, 10, unit="copy"),
        ],
        "pricing": {
            "bw_per_page": 2,
            "color_per_page": 10,
            "double_sided_discount_pct": 10,
            "binding_per_set": 50,
            "laminated_cover_per_set": 20,
            **_DELIVERY,
        },
    },
    {
        "slug": "photo-printing",
        "name": "Photo Printing",
        "tagline": "Glossy & matte prints of your memories",
        "upload_kind": "image",
        "badge": None,
        "max_files": 30,
        "sort_order": 3,
        "options": [
            _choice("size", "Print size",
                    [("4x6", "4×6 in", "Postcard"), ("5x7", "5×7 in", "Frame-ready"), ("A4", "A4", "Poster")], "4x6"),
            _choice("finish", "Finish", [("glossy", "Glossy", "Rich colour"), ("matte", "Matte", "No glare")], "glossy"),
            _choice("lamination", "Lamination", [("none", "None", None), ("laminated", "Laminated", "Water-resistant")], "none"),
            _stepper("copies", "Copies of each", 1, 1, 20, unit="copy"),
        ],
        "pricing": {
            "size_4x6": 12,
            "size_5x7": 25,
            "size_a4": 60,
            "matte_extra": 3,
            "laminate_small": 10,
            "laminate_a4": 25,
            **_DELIVERY,
        },
    },
    {
        "slug": "id-photos",
        "name": "ID & Passport Photos",
        "tagline": "Govt-spec sizes, sharp & compliant",
        "upload_kind": "image",
        "badge": "Fast",
        "max_files": 1,
        "sort_order": 4,
        "options": [
            _choice("format", "Photo format",
                    [("passport", "Passport", "35×45mm · 8 pcs"), ("stamp", "Stamp", "20×25mm · 16 pcs"),
                     ("visa", "US Visa", "2×2in · 6 pcs")], "passport"),
            _choice("background", "Background",
                    [("white", "White", None), ("blue", "Light blue", None), ("original", "As uploaded", None)], "white"),
            _stepper("sets", "Sheets", 1, 1, 10, unit="sheet"),
        ],
        "pricing": {
            "passport_set": 79,
            "stamp_set": 59,
            "visa_set": 99,
            "background_edit": 20,
            **_DELIVERY,
        },
    },
    {
        "slug": "lamination",
        "name": "Print & Laminate",
        "tagline": "Certificates, ID cards & marksheets, sealed to last",
        "upload_kind": "any",
        "badge": "New",
        "max_files": 10,
        "sort_order": 5,
        "options": [
            _choice("size", "Size",
                    [("id", "ID card", "8.6×5.4 cm"), ("a5", "A5", "Half page"), ("a4", "A4", "Full page")], "a4"),
            _choice("color", "Print colour", [("color", "Colour", None), ("bw", "B&W", None)], "color"),
            _stepper("copies", "Copies of each", 1, 1, 20, unit="copy"),
        ],
        "pricing": {
            "print_bw": 2,
            "print_color": 10,
            "laminate_id": 15,
            "laminate_a5": 20,
            "laminate_a4": 30,
            **_DELIVERY,
        },
    },
    {
        "slug": "polaroids",
        "name": "Polaroids",
        "tagline": "Retro instant-style prints for your wall",
        "upload_kind": "image",
        "badge": None,
        "max_files": 30,
        "sort_order": 6,
        "options": [
            _choice("style", "Style",
                    [("classic", "Classic", "3.5×4.2 in"), ("mini", "Mini", "2.1×3.4 in"), ("square", "Square", "3.1×3.6 in")],
                    "classic"),
            _choice("border", "Frame", [("white", "White", None), ("black", "Black", None)], "white"),
            _stepper("copies", "Copies of each", 1, 1, 10, unit="copy"),
        ],
        "pricing": {
            "classic": 25,
            "mini": 15,
            "square": 20,
            **_DELIVERY,
        },
    },
]

DEFINITIONS_BY_SLUG = {d["slug"]: d for d in SERVICE_DEFINITIONS}

_LAMINATION_SIZE_LABEL = {"id": "ID card", "a5": "A5", "a4": "A4"}


class QuoteError(ValueError):
    """Raised when preferences or files are invalid for a service."""


@dataclass
class QuoteFile:
    page_count: int = 1


def _paise(rupees: float | int) -> int:
    return int(round(float(rupees) * 100))


def _rupee_label(rupees: float | int) -> str:
    value = float(rupees)
    return f"₹{int(value)}" if value.is_integer() else f"₹{value:.2f}"


def upload_kinds_for(definition: dict[str, Any]) -> set[str]:
    """Upload record kinds a service accepts."""
    return {"pdf": {"document"}, "image": {"image"}, "any": {"document", "image"}}.get(
        definition["upload_kind"], set()
    )


def merged_rates(slug: str, stored: dict[str, Any] | None) -> dict[str, float]:
    """Catalogue defaults overlaid with admin-edited rates (unknown legacy keys dropped)."""
    defaults = DEFINITIONS_BY_SLUG[slug]["pricing"]
    stored = stored or {}
    return {key: stored.get(key, value) for key, value in defaults.items()}


def normalize_preferences(slug: str, raw: dict[str, Any]) -> dict[str, Any]:
    """Validate preferences against the option schema, filling defaults.

    Options whose ``show_if`` condition is not met are dropped, so they never affect the price.
    """
    definition = DEFINITIONS_BY_SLUG.get(slug)
    if not definition:
        raise QuoteError("Unknown service.")
    clean: dict[str, Any] = {}
    for option in definition["options"]:
        key = option["key"]
        condition = option.get("show_if")
        if condition and clean.get(condition["key"]) != condition["value"]:
            continue
        value = raw.get(key, option["default"])
        if option["type"] == "choice":
            value = str(value)
            allowed = {c["value"] for c in option["choices"]}
            if value not in allowed:
                raise QuoteError(f"Choose a valid {option['label'].lower()}.")
        else:
            try:
                value = int(value)
            except (TypeError, ValueError) as exc:
                raise QuoteError(f"{option['label']} must be a number.") from exc
            if not option["min"] <= value <= option["max"]:
                raise QuoteError(
                    f"{option['label']} must be between {option['min']} and {option['max']}."
                )
        clean[key] = value
    return clean


def _plural(n: int, word: str, plural: str | None = None) -> str:
    return f"{n} {word if n == 1 else (plural or word + 's')}"


def _printing_lines(rates: dict[str, Any], files: list[QuoteFile], p: dict[str, Any],
                    per_sheet: int = 1) -> tuple[list[dict[str, Any]], int]:
    """B&W / colour / mixed printing lines (+ double-sided saving). Returns (lines, printed pages)."""
    printed = sum(math.ceil(max(1, f.page_count) / per_sheet) for f in files)
    copies = p["copies"]
    bw_rate = _paise(rates["bw_per_page"])
    color_rate = _paise(rates["color_per_page"])
    lines: list[dict[str, Any]] = []

    if p["color"] == "mixed":
        color_pages = p.get("color_pages", 1)
        if color_pages > printed:
            raise QuoteError(f"Colour pages can't be more than the {printed} printed pages.")
        bw_pages = printed - color_pages
        lines.append({"label": f"{_plural(color_pages, 'colour page')} × {copies}",
                      "amount": color_pages * color_rate * copies})
        if bw_pages:
            lines.append({"label": f"{_plural(bw_pages, 'B&W page')} × {copies}",
                          "amount": bw_pages * bw_rate * copies})
    else:
        colour = p["color"] == "color"
        lines.append({
            "label": f"{_plural(printed, 'colour page' if colour else 'B&W page')} × {_plural(copies, 'copy', 'copies')}",
            "amount": printed * (color_rate if colour else bw_rate) * copies,
        })

    if p["sides"] == "double":
        printing = sum(line["amount"] for line in lines)
        discount = int(round(printing * float(rates["double_sided_discount_pct"]) / 100))
        if discount:
            lines.append({"label": "Double-sided saving", "amount": -discount})
    return lines, printed


def compute_quote(
    slug: str,
    pricing: dict[str, Any],
    preferences: dict[str, Any],
    files: list[QuoteFile],
) -> dict[str, Any]:
    """Return an itemised quote in paise. ``preferences`` must already be normalized."""
    definition = DEFINITIONS_BY_SLUG[slug]
    rates = merged_rates(slug, pricing)
    p = preferences
    lines: list[dict[str, Any]] = []
    max_files = definition["max_files"]

    if definition["upload_kind"] != "none":
        if not files:
            raise QuoteError("Add at least one file to continue.")
        if len(files) > max_files:
            raise QuoteError(f"You can add up to {max_files} file(s) for this service.")

    if slug == "document-printing":
        per_sheet = int(p["per_sheet"])
        print_lines, printed = _printing_lines(rates, files, p, per_sheet)
        lines += print_lines
        if p["binding"] != "none":
            sets = len(files) * p["copies"]
            rate = _paise(rates[f"{p['binding']}_per_set"])
            lines.append({
                "label": f"{'Stapling' if p['binding'] == 'staple' else 'Spiral binding'} × {sets}",
                "amount": rate * sets,
            })
        layout = f" · {per_sheet} per side" if per_sheet > 1 else ""
        summary = f"{printed} pages{layout} · {p['copies']}×"
    elif slug == "project-binding":
        print_lines, printed = _printing_lines(rates, files, p)
        lines += print_lines
        sets = len(files) * p["copies"]
        lines.append({"label": f"Spiral binding with covers × {sets}",
                      "amount": _paise(rates["binding_per_set"]) * sets})
        if p["cover_lamination"] == "laminated":
            lines.append({"label": f"Laminated front cover × {sets}",
                          "amount": _paise(rates["laminated_cover_per_set"]) * sets})
        summary = f"{printed} pages · {_plural(sets, 'bound copy', 'bound copies')}"
    elif slug == "photo-printing":
        count = len(files) * p["copies"]
        rate = _paise(rates[f"size_{p['size'].lower()}"])
        lines.append({"label": f"{count} × {p['size']} prints", "amount": rate * count})
        if p["finish"] == "matte":
            lines.append({"label": "Matte finish", "amount": _paise(rates["matte_extra"]) * count})
        if p["lamination"] == "laminated":
            lam = rates["laminate_a4"] if p["size"] == "A4" else rates["laminate_small"]
            lines.append({"label": f"Lamination × {count}", "amount": _paise(lam) * count})
        summary = f"{count} prints"
    elif slug == "id-photos":
        rate = _paise(rates[f"{p['format']}_set"])
        lines.append({
            "label": f"{p['sets']} {p['format'].title()} sheet{'s' if p['sets'] != 1 else ''}",
            "amount": rate * p["sets"],
        })
        if p["background"] in {"white", "blue"}:
            lines.append({"label": "Background clean-up", "amount": _paise(rates["background_edit"])})
        summary = _plural(p["sets"], "sheet")
    elif slug == "lamination":
        pieces = sum(max(1, f.page_count) for f in files) * p["copies"]
        size = _LAMINATION_SIZE_LABEL[p["size"]]
        colour = p["color"] == "color"
        lines.append({"label": f"{pieces} × {size} prints · {'Colour' if colour else 'B&W'}",
                      "amount": _paise(rates["print_color" if colour else "print_bw"]) * pieces})
        lines.append({"label": f"{pieces} × {size} lamination",
                      "amount": _paise(rates[f"laminate_{p['size']}"]) * pieces})
        summary = f"{_plural(pieces, 'laminated piece')}"
    elif slug == "polaroids":
        count = len(files) * p["copies"]
        rate = _paise(rates[p["style"]])
        lines.append({"label": f"{count} × {p['style'].title()} polaroids", "amount": rate * count})
        summary = f"{count} polaroids"
    else:  # pragma: no cover - guarded by normalize_preferences
        raise QuoteError("Unknown service.")

    subtotal = sum(line["amount"] for line in lines)
    free_above = _paise(rates.get("free_delivery_above", 0) or 0)
    delivery = 0 if free_above and subtotal >= free_above else _paise(rates["delivery_fee"])
    return {
        "lines": lines,
        "subtotal": subtotal,
        "delivery_fee": delivery,
        "delivery_label": "24-hr doorstep delivery",
        "free_delivery_above": free_above or None,
        "total": subtotal + delivery,
        "summary": summary,
        "currency": "INR",
    }


def rate_card(slug: str, pricing: dict[str, Any] | None) -> list[dict[str, str]]:
    """Customer-facing price list so people know the cost before uploading anything."""
    r = merged_rates(slug, pricing)
    L = _rupee_label
    # Built lazily: each entry only reads the rate keys of its own service.
    cards: dict[str, Callable[[], list[tuple[str, str]]]] = {
        "document-printing": lambda: [
            ("B&W", f"{L(r['bw_per_page'])}/page"),
            ("Colour", f"{L(r['color_per_page'])}/page"),
            ("Spiral binding", L(r["spiral_per_set"])),
            ("Double-sided", f"{r['double_sided_discount_pct']:g}% off"),
        ],
        "project-binding": lambda: [
            ("B&W", f"{L(r['bw_per_page'])}/page"),
            ("Colour", f"{L(r['color_per_page'])}/page"),
            ("Binding + covers", L(r["binding_per_set"])),
            ("Laminated cover", f"+{L(r['laminated_cover_per_set'])}"),
        ],
        "photo-printing": lambda: [
            ("4×6", L(r["size_4x6"])),
            ("5×7", L(r["size_5x7"])),
            ("A4", L(r["size_a4"])),
            ("Lamination", f"from {L(r['laminate_small'])}"),
        ],
        "id-photos": lambda: [
            ("Passport sheet", L(r["passport_set"])),
            ("Stamp sheet", L(r["stamp_set"])),
            ("US Visa sheet", L(r["visa_set"])),
        ],
        "lamination": lambda: [
            ("ID card", f"{L(r['laminate_id'])} + print"),
            ("A5", f"{L(r['laminate_a5'])} + print"),
            ("A4", f"{L(r['laminate_a4'])} + print"),
            ("Print", f"{L(r['print_bw'])} B&W · {L(r['print_color'])} colour"),
        ],
        "polaroids": lambda: [
            ("Classic", L(r["classic"])),
            ("Mini", L(r["mini"])),
            ("Square", L(r["square"])),
        ],
    }
    items = [{"label": label, "value": value} for label, value in cards.get(slug, list)()]
    if r.get("free_delivery_above"):
        items.append({"label": "Delivery", "value": f"{L(r['delivery_fee'])} · free above {L(r['free_delivery_above'])}"})
    return items
