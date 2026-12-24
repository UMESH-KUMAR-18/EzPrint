"""Service catalogue (option schemas + default rates) and the server-side price engine.

The catalogue mirrors what the shop can physically produce with its equipment:

* B&W laser printer   → document / project printing
* Colour printer      → colour & mixed documents, photos, ID photos, polaroids,
                        stickers & labels (on sticker paper / pre-cut label sheets), menus, QR cards,
                        flyers
* Lamination machine  → Print & Laminate, laminated photos, project covers, menus, QR cards,
                        waterproof stickers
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
            show_if: dict[str, str] | None = None, chip: str | None = None):
    option: dict[str, Any] = {
        "key": key,
        "label": label,
        "type": "choice",
        "default": default,
        "choices": [{"value": v, "label": lbl, "hint": hint} for v, lbl, hint in choices],
    }
    if show_if:
        option["show_if"] = show_if
    if chip:
        # How the choice reads on order chips, e.g. "{} background" -> "White background".
        option["chip"] = chip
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
     ("mixed", "Mixed", "Selected")],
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

# Home-screen grouping: everyday prints for students & individuals, and prints for shops.
CATEGORIES = ("everyday", "business")

# Every definition may also carry customer-facing copy for the order screen:
#   category       – "everyday" | "business" (section on the home and Services screens)
#   show_on_home   – listed on the home dashboard (default False). Every active service is always
#                    on the Services tab, so adding a service never crowds the dashboard.
#   upload_hint    – one line under the upload button
#   notes_hint     – placeholder for the "Instructions for the printer" box
#   upload_prefers – "pdf" | "image": which picker is the big button when both are accepted

SERVICE_DEFINITIONS: list[dict[str, Any]] = [
    {
        "slug": "document-printing",
        "name": "Document Printing",
        "tagline": "Notes, assignments & reports in B&W or colour",
        "upload_kind": "pdf",
        "badge": "Most popular",
        "max_files": 10,
        "sort_order": 1,
        "category": "everyday",
        "show_on_home": True,
        "upload_hint": "From Files, WhatsApp or Google Drive · up to 50 MB",
        "notes_hint": "e.g. Colour on pages 1, 5 and 9",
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
        "category": "everyday",
        "show_on_home": False,
        "upload_hint": "Your final PDF · cover page first · up to 50 MB",
        "notes_hint": "e.g. Colour on pages 1–3, binding on the left edge",
        "options": [
            _COLOUR_MODE,
            _COLOUR_PAGES,
            _SIDES,
            _choice("back_cover", "Back cover", [("black", "Black", None), ("blue", "Blue", None)], "black",
                    chip="{} back cover"),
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
        "category": "everyday",
        "show_on_home": True,
        "upload_hint": "Up to 30 photos · JPG, PNG or HEIC",
        "notes_hint": "e.g. Crop photo 3 to fit, no borders",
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
        "category": "everyday",
        "show_on_home": True,
        "upload_hint": "A clear, front-facing photo with even lighting",
        "notes_hint": "e.g. Name and date under the photo",
        "options": [
            _choice("format", "Photo format",
                    [("passport", "Passport", "35×45mm · 8 pcs"), ("stamp", "Stamp", "20×25mm · 16 pcs"),
                     ("visa", "US Visa", "2×2in · 6 pcs")], "passport"),
            _choice("background", "Background",
                    [("white", "White", None), ("blue", "Light blue", None), ("original", "Original", "As uploaded")],
                    "white", chip="{} background"),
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
        "badge": None,
        "max_files": 10,
        "sort_order": 5,
        "category": "everyday",
        "show_on_home": False,
        "upload_hint": "PDF, JPG or PNG · scans and phone photos work great",
        "notes_hint": "e.g. Print the marksheet only, not page 2",
        "upload_prefers": "pdf",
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
        "category": "everyday",
        "show_on_home": False,
        "upload_hint": "Up to 30 photos · square-ish shots look best",
        "notes_hint": "e.g. Write “Goa ’26” on the frame of photo 1",
        "options": [
            _choice("style", "Style",
                    [("classic", "Classic", "3.5×4.2 in"), ("mini", "Mini", "2.1×3.4 in"), ("square", "Square", "3.1×3.6 in")],
                    "classic"),
            _choice("border", "Frame", [("white", "White", None), ("black", "Black", None)], "white",
                    chip="{} frame"),
            _stepper("copies", "Copies of each", 1, 1, 10, unit="copy"),
        ],
        "pricing": {
            "classic": 25,
            "mini": 15,
            "square": 20,
            **_DELIVERY,
        },
    },
    {
        "slug": "stickers",
        "name": "Stickers",
        "tagline": "Laptop, bottle & brand stickers, square-cut or as a full sheet",
        "upload_kind": "any",
        "badge": "New",
        "max_files": 20,
        "sort_order": 7,
        "category": "everyday",
        "show_on_home": True,
        "upload_hint": "One design per file · PNG with a transparent background works best",
        "notes_hint": "e.g. 10 of design 1, 5 of design 2",
        "upload_prefers": "image",
        "options": [
            _choice("size", "Size",
                    [("small", "Small", "2×2 in"), ("medium", "Medium", "3×3 in"), ("sheet", "Full sheet", "A4 uncut")],
                    "small"),
            _choice("finish", "Finish", [("glossy", "Glossy", "Shiny & vivid"), ("matte", "Matte", "No glare")], "glossy"),
            _choice("waterproof", "Protection",
                    [("none", "Standard", "Indoor use"), ("laminated", "Waterproof", "Laminated top")], "none"),
            _stepper("copies", "Copies of each design", 1, 1, 100, unit="copy"),
        ],
        "pricing": {
            "sticker_small": 8,
            "sticker_medium": 12,
            "sticker_sheet": 45,
            "waterproof_piece": 4,
            "waterproof_sheet": 30,
            **_DELIVERY,
        },
    },
    {
        "slug": "menus",
        "name": "Restaurant Menus",
        "tagline": "Colour menus for cafés & restaurants, laminated to survive spills",
        "upload_kind": "any",
        "badge": "For business",
        "max_files": 3,
        "sort_order": 8,
        "category": "business",
        "show_on_home": True,
        "upload_hint": "Your menu as a PDF (best) or photos of each page",
        "notes_hint": "e.g. Page 1 on the front, page 2 on the back",
        "upload_prefers": "pdf",
        "options": [
            _choice("size", "Menu size", [("a4", "A4", "Full page"), ("a5", "A5", "Half page")], "a4"),
            _choice("sides", "Sides",
                    [("single", "Single-sided", None), ("double", "Double-sided", "Front & back")], "double"),
            _choice("finish", "Finish",
                    [("laminated", "Laminated", "Spill-proof"), ("paper", "Paper", "No lamination")], "laminated"),
            _stepper("copies", "Copies", 1, 1, 200, unit="copy"),
        ],
        "pricing": {
            "print_a4": 10,
            "print_a5": 6,
            "laminate_a4": 30,
            "laminate_a5": 20,
            **_DELIVERY,
        },
    },
    {
        "slug": "labels",
        "name": "Labels",
        "tagline": "Product, jar & name labels on pre-cut A4 sticker sheets",
        "upload_kind": "any",
        "badge": None,
        "max_files": 5,
        "sort_order": 9,
        "category": "business",
        "show_on_home": True,
        "upload_hint": "One label design per file · we repeat it to fill the sheet",
        "notes_hint": "e.g. Leave the bottom row blank",
        "upload_prefers": "image",
        "options": [
            _choice("layout", "Label size",
                    [("65", "65 per sheet", "38×21 mm"), ("24", "24 per sheet", "64×34 mm"),
                     ("12", "12 per sheet", "99×42 mm"), ("1", "Full sheet", "A4")], "24"),
            _choice("color", "Print colour", [("color", "Colour", None), ("bw", "B&W", None)], "color"),
            _stepper("sheets", "Sheets of each design", 1, 1, 100, unit="sheet"),
        ],
        "pricing": {
            "sheet_color": 30,
            "sheet_bw": 15,
            **_DELIVERY,
        },
    },
    {
        "slug": "qr-cards",
        "name": "QR Code Cards",
        "tagline": "Laminated scan-to-pay & menu QR cards for counters and tables",
        "upload_kind": "any",
        "badge": None,
        "max_files": 5,
        "sort_order": 10,
        "category": "business",
        "show_on_home": True,
        "upload_hint": "A screenshot of your UPI or menu QR, or your ready design",
        "notes_hint": "e.g. Shop name “Chai Point” and “Scan to pay” under the QR",
        "upload_prefers": "image",
        "options": [
            _choice("size", "Card size",
                    [("a6", "Table card", "A6"), ("a5", "Counter card", "A5"), ("a4", "Wall poster", "A4")], "a6"),
            _choice("design", "Design",
                    [("as_is", "Print as uploaded", None), ("framed", "Add a scan frame", "With your shop name")],
                    "as_is"),
            _stepper("copies", "Copies of each", 1, 1, 50, unit="copy"),
        ],
        "pricing": {
            "card_a6": 25,
            "card_a5": 35,
            "card_a4": 50,
            "frame_per_design": 20,
            **_DELIVERY,
        },
    },
    {
        "slug": "flyers",
        "name": "Flyers",
        "tagline": "Colour flyers & pamphlets for events, offers and shop launches",
        "upload_kind": "any",
        "badge": "New",
        "max_files": 3,
        "sort_order": 11,
        "category": "business",
        "show_on_home": False,
        "upload_hint": "One design per file · for double-sided, a 2-page PDF (front, then back)",
        "notes_hint": "e.g. Fold in half, or leave a white border",
        "upload_prefers": "pdf",
        "options": [
            _choice("size", "Flyer size",
                    [("a6", "A6", "Postcard"), ("a5", "A5", "Half page"), ("a4", "A4", "Full page")], "a5"),
            _choice("sides", "Sides",
                    [("single", "Single-sided", None), ("double", "Double-sided", "Front & back")], "single"),
            _choice("paper", "Paper",
                    [("standard", "Standard", "Everyday paper"), ("glossy", "Glossy", "Thick & shiny")],
                    "standard"),
            _stepper("copies", "Copies of each design", 50, 10, 2000, step=10, unit="copy"),
        ],
        "pricing": {
            "flyer_a6": 4,
            "flyer_a5": 6,
            "flyer_a4": 10,
            "back_side_pct": 50,
            "glossy_per_flyer": 3,
            **_DELIVERY,
        },
    },
]

DEFINITIONS_BY_SLUG = {d["slug"]: d for d in SERVICE_DEFINITIONS}

_LAMINATION_SIZE_LABEL = {"id": "ID card", "a5": "A5", "a4": "A4"}
_STICKER_SIZE_LABEL = {"small": "2×2 in", "medium": "3×3 in"}
_QR_SIZE_LABEL = {"a6": "A6 table card", "a5": "A5 counter card", "a4": "A4 wall poster"}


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
    elif slug == "stickers":
        designs = sum(max(1, f.page_count) for f in files)
        count = designs * p["copies"]
        finish = "Matte" if p["finish"] == "matte" else "Glossy"
        waterproof = p["waterproof"] == "laminated"
        if p["size"] == "sheet":
            lines.append({"label": f"{_plural(count, 'A4 sticker sheet')} · {finish}",
                          "amount": _paise(rates["sticker_sheet"]) * count})
            if waterproof:
                lines.append({"label": f"Waterproof lamination × {count}",
                              "amount": _paise(rates["waterproof_sheet"]) * count})
            summary = _plural(count, "sticker sheet")
        else:
            size = _STICKER_SIZE_LABEL[p["size"]]
            lines.append({"label": f"{count} × {size} stickers · {finish}",
                          "amount": _paise(rates[f"sticker_{p['size']}"]) * count})
            if waterproof:
                lines.append({"label": f"Waterproof lamination × {count}",
                              "amount": _paise(rates["waterproof_piece"]) * count})
            summary = _plural(count, "sticker")
    elif slug == "menus":
        size = p["size"]
        double = p["sides"] == "double"
        copies = p["copies"]
        pages = sum(max(1, f.page_count) for f in files)
        sheets = sum(math.ceil(max(1, f.page_count) / 2) if double else max(1, f.page_count)
                     for f in files)
        lines.append({
            "label": f"{_plural(pages, f'{size.upper()} colour page')} × {_plural(copies, 'copy', 'copies')}",
            "amount": _paise(rates[f"print_{size}"]) * pages * copies,
        })
        if p["finish"] == "laminated":
            lines.append({"label": f"Lamination × {_plural(sheets * copies, 'sheet')}",
                          "amount": _paise(rates[f"laminate_{size}"]) * sheets * copies})
        summary = f"{_plural(copies, 'menu')} · {_plural(sheets, 'sheet')} each"
    elif slug == "labels":
        designs = sum(max(1, f.page_count) for f in files)
        count = designs * p["sheets"]
        per_sheet = int(p["layout"])
        colour = p["color"] == "color"
        lines.append({
            "label": f"{_plural(count, 'label sheet')} · {'Colour' if colour else 'B&W'}",
            "amount": _paise(rates["sheet_color" if colour else "sheet_bw"]) * count,
        })
        summary = (_plural(count, "full-sheet label") if per_sheet == 1
                   else f"{_plural(count, 'sheet')} · {count * per_sheet} labels")
    elif slug == "qr-cards":
        designs = sum(max(1, f.page_count) for f in files)
        count = designs * p["copies"]
        lines.append({
            "label": f"{count} × {_QR_SIZE_LABEL[p['size']]} · laminated",
            "amount": _paise(rates[f"card_{p['size']}"]) * count,
        })
        if p["design"] == "framed":
            lines.append({"label": f"Scan frame design × {designs}",
                          "amount": _paise(rates["frame_per_design"]) * designs})
        summary = _plural(count, "QR card")
    elif slug == "flyers":
        designs = len(files)
        count = designs * p["copies"]
        size = p["size"].upper()
        double = p["sides"] == "double"
        rate = _paise(rates[f"flyer_{p['size']}"])
        lines.append({"label": f"{count} × {size} colour flyers", "amount": rate * count})
        if double:
            back = int(round(rate * float(rates["back_side_pct"]) / 100))
            lines.append({"label": f"Back side × {count}", "amount": back * count})
        if p["paper"] == "glossy":
            lines.append({"label": f"Glossy paper × {count}",
                          "amount": _paise(rates["glossy_per_flyer"]) * count})
        summary = f"{_plural(count, 'flyer')}{' · double-sided' if double else ''}"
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
        "stickers": lambda: [
            ("Small 2×2 in", f"{L(r['sticker_small'])} each"),
            ("Medium 3×3 in", f"{L(r['sticker_medium'])} each"),
            ("Full A4 sheet", L(r["sticker_sheet"])),
            ("Waterproof", f"+{L(r['waterproof_piece'])} each"),
        ],
        "menus": lambda: [
            ("A4 colour", f"{L(r['print_a4'])}/page"),
            ("A5 colour", f"{L(r['print_a5'])}/page"),
            ("A4 lamination", f"{L(r['laminate_a4'])}/sheet"),
            ("A5 lamination", f"{L(r['laminate_a5'])}/sheet"),
        ],
        "labels": lambda: [
            ("Colour sheet", L(r["sheet_color"])),
            ("B&W sheet", L(r["sheet_bw"])),
        ],
        "qr-cards": lambda: [
            ("Table card", L(r["card_a6"])),
            ("Counter card", L(r["card_a5"])),
            ("Wall poster", L(r["card_a4"])),
            ("Scan frame", f"+{L(r['frame_per_design'])}/design"),
        ],
        "flyers": lambda: [
            ("A6", f"{L(r['flyer_a6'])} each"),
            ("A5", f"{L(r['flyer_a5'])} each"),
            ("A4", f"{L(r['flyer_a4'])} each"),
            ("Double-sided", f"+{r['back_side_pct']:g}%"),
            ("Glossy paper", f"+{L(r['glossy_per_flyer'])} each"),
        ],
    }
    items = [{"label": label, "value": value} for label, value in cards.get(slug, list)()]
    if r.get("free_delivery_above"):
        items.append({"label": "Delivery", "value": f"{L(r['delivery_fee'])} · free above {L(r['free_delivery_above'])}"})
    return items


def starting_price(slug: str, pricing: dict[str, Any] | None) -> tuple[str, str] | None:
    """The cheapest single item a customer can actually order, e.g. ("₹2", "per page").

    Shown as "from ₹2" on the home grid, so it must be the true minimum for the service
    (before delivery), computed from the live, admin-edited rates.
    """
    r = merged_rates(slug, pricing)
    L = _rupee_label
    table: dict[str, Callable[[], tuple[float, str]]] = {
        "document-printing": lambda: (min(r["bw_per_page"], r["color_per_page"]), "per page"),
        "project-binding": lambda: (r["binding_per_set"] + min(r["bw_per_page"], r["color_per_page"]),
                                    "per bound copy"),
        "photo-printing": lambda: (min(r["size_4x6"], r["size_5x7"], r["size_a4"]), "per print"),
        "id-photos": lambda: (min(r["passport_set"], r["stamp_set"], r["visa_set"]), "per sheet"),
        "lamination": lambda: (min(r["laminate_id"], r["laminate_a5"], r["laminate_a4"])
                               + min(r["print_bw"], r["print_color"]), "per piece"),
        "polaroids": lambda: (min(r["classic"], r["mini"], r["square"]), "each"),
        "stickers": lambda: (min(r["sticker_small"], r["sticker_medium"]), "each"),
        "menus": lambda: (min(r["print_a4"], r["print_a5"]), "per page"),
        "labels": lambda: (min(r["sheet_color"], r["sheet_bw"]), "per sheet"),
        "qr-cards": lambda: (min(r["card_a6"], r["card_a5"], r["card_a4"]), "per card"),
        "flyers": lambda: (min(r["flyer_a6"], r["flyer_a5"], r["flyer_a4"]), "per flyer"),
    }
    entry = table.get(slug)
    if not entry:
        return None
    value, unit = entry()
    return L(value), unit


def describe_preferences(slug: str, preferences: dict[str, Any] | None) -> list[str]:
    """Customer-readable chips for chosen options, e.g. ["Colour", "Double-sided", "2 copies"].

    Trivial defaults that say nothing ("None", "1 pages per side") are left out.
    """
    definition = DEFINITIONS_BY_SLUG.get(slug)
    if not definition or not preferences:
        return []
    out: list[str] = []
    for option in definition["options"]:
        key = option["key"]
        if key not in preferences:
            continue
        value = preferences[key]
        if option["type"] == "choice":
            choice = next((c for c in option["choices"] if c["value"] == str(value)), None)
            if not choice or choice["label"].lower() == "none":
                continue
            label = choice["label"]
            if label.isdigit():
                if label == "1":
                    continue
                label = f"{label} {option['label'].lower()}"
            elif option.get("chip"):
                label = option["chip"].format(label)
                label = label[0].upper() + label[1:]
            out.append(label)
        else:
            try:
                n = int(value)
            except (TypeError, ValueError):
                continue
            text = option["label"].lower()
            unit = option.get("unit")
            if n == 1 and unit:
                text = text.replace("copies" if unit == "copy" else f"{unit}s", unit, 1)
            out.append(f"{n} {text}")
    return out
