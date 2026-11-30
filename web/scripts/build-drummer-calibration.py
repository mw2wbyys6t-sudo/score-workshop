from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SOURCE_DIR = Path(__file__).resolve().parent.parent / "assets" / "characters" / "source"
CALIBRATION_PATH = SOURCE_DIR / "drummer-seated-calibration.json"
OUTPUT_PATH = SOURCE_DIR / "drummer-seated-calibration.png"


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    try:
        return ImageFont.truetype("arial.ttf", size)
    except OSError:
        return ImageFont.load_default()


def main() -> None:
    calibration = json.loads(CALIBRATION_PATH.read_text(encoding="utf-8"))
    width, height = calibration["imageSize"]
    source = Image.open(SOURCE_DIR / calibration["image"]).convert("RGB")
    assert list(source.size) == [width, height]
    canvas = Image.new("RGB", (width * 2 + 32, height + 64), "#161827")
    canvas.paste(source, (0, 48))
    canvas.paste(source, (width + 32, 48))
    draw = ImageDraw.Draw(canvas)
    draw.text((16, 14), "USER REFERENCE", fill="#f4f1ff", font=font(18))
    draw.text((width + 48, 14), "CALIBRATED SEATED POSE + DRUM CONTACTS", fill="#f4f1ff", font=font(18))
    points = {point["name"]: point["pixel"] for point in calibration["landmarks"]}
    offset_x = width + 32
    for start, end in [
        ("head", "neck"), ("neck", "shoulderLeft"), ("neck", "shoulderRight"),
        ("shoulderLeft", "elbowLeft"), ("elbowLeft", "handLeft"),
        ("shoulderRight", "elbowRight"), ("elbowRight", "handRight"),
        ("hip", "kneeLeft"), ("kneeLeft", "ankleLeft"),
        ("hip", "kneeRight"), ("kneeRight", "ankleRight"),
    ]:
        draw.line([points[start], points[end]], fill="#52e0c4", width=3)
    for point in calibration["landmarks"]:
        x, y = point["pixel"]
        px, py = x + offset_x, y + 48
        draw.ellipse([px - 5, py - 5, px + 5, py + 5], fill="#52e0c4", outline="#082d2a", width=2)
        draw.text((px + 8, py - 9), point["name"], fill="#b9fff1", font=font(13))
    for point in calibration["drumTargets"]:
        x, y = point["pixel"]
        px, py = x + offset_x, y + 48
        draw.ellipse([px - 8, py - 8, px + 8, py + 8], outline="#ffbd59", width=3)
        draw.line([px - 12, py, px + 12, py], fill="#ffbd59", width=2)
        draw.line([px, py - 12, px, py + 12], fill="#ffbd59", width=2)
        draw.text((px + 12, py - 9), point["name"], fill="#ffe0a3", font=font(13))
    canvas.save(OUTPUT_PATH)
    print(json.dumps({"output": str(OUTPUT_PATH), "size": list(canvas.size)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
