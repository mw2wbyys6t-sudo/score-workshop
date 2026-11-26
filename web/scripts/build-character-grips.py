from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

WEB_ROOT = Path(__file__).resolve().parent.parent
CHARACTER_DIR = WEB_ROOT / "public" / "characters"
OUTPUT_DIR = CHARACTER_DIR / "hands"
REPORT_PATH = Path("F:/tmp/chuangyue-character-grips.json")
PREVIEW_PATH = Path("F:/tmp/chuangyue-character-grips-preview.png")

HANDS = {
    "guitarist": [(61, 489, 38, 33), (483, 487, 38, 33)],
    "keyboardist": [(68, 500, 38, 35), (461, 500, 38, 35)],
    "vocalist": [(92, 489, 36, 35), (444, 483, 36, 35)],
    "bassist": [(58, 483, 36, 34), (487, 483, 36, 34)],
    "drummer": [(74, 472, 38, 34), (456, 472, 38, 34)],
}


def build_grip(role: str, hands: list[tuple[int, int, int, int]]) -> dict:
    source = Image.open(CHARACTER_DIR / f"{role}.webp").convert("RGBA")
    mask = Image.new("L", source.size, 0)
    draw = ImageDraw.Draw(mask)
    for cx, cy, rx, ry in hands:
        draw.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(5))
    alpha = source.getchannel("A").point(lambda value: value)
    alpha = Image.composite(alpha, Image.new("L", source.size, 0), mask)
    output = source.copy()
    output.putalpha(alpha)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    target = OUTPUT_DIR / f"{role}.webp"
    output.save(target, "WEBP", quality=90, method=6)
    return {
        "role": role,
        "hands": hands,
        "box": list(alpha.getbbox() or (0, 0, source.width, source.height)),
        "canvas": [source.width, source.height],
        "output": f"hands/{target.name}",
        "bytes": target.stat().st_size,
    }


def main() -> None:
    records = [build_grip(role, hands) for role, hands in HANDS.items()]
    preview = Image.new("RGB", (1200, 360), "#34304c")
    draw = ImageDraw.Draw(preview)
    for y in range(0, preview.height, 24):
        for x in range(0, preview.width, 24):
            if (x // 24 + y // 24) % 2 == 0:
                draw.rectangle([x, y, x + 23, y + 23], fill="#3d385a")
    slot = preview.width // len(records)
    for index, record in enumerate(records):
        image = Image.open(OUTPUT_DIR / f"{record['role']}.webp").convert("RGBA")
        scale = min(1.0, 300 / image.height)
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)
        preview.paste(image, (index * slot + (slot - image.width) // 2, 330 - image.height), image)
        draw.rounded_rectangle([index * slot + 12, 10, index * slot + 150, 42], radius=10, fill="#211d36")
        draw.text((index * slot + 24, 20), record["role"], fill="#ffffff")
    preview.save(PREVIEW_PATH)
    report = {
        "source": "Cropped from the same user-provided transparent character artwork; no new character pixels invented.",
        "method": "feathered elliptical hand masks multiplied by source alpha, transparent WebP quality 90",
        "hands": records,
        "totalBytes": sum(record["bytes"] for record in records),
        "preview": str(PREVIEW_PATH),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
