from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

WEB_ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = WEB_ROOT / "assets" / "characters" / "source"
OUTPUT_DIR = WEB_ROOT / "public" / "characters"
REPORT_PATH = Path("F:/tmp/chuangyue-character-assets.json")
PREVIEW_PATH = Path("F:/tmp/chuangyue-character-cutouts-preview.png")

SOURCES = {
    "vocalist": "orange.png",
    "keyboardist": "blue.png",
    "guitarist": "purple.png",
    "bassist": "blonde.png",
    "drummer": "white.png",
}


def remove_background(rgb: np.ndarray) -> np.ndarray:
    height, width = rgb.shape[:2]
    channels = rgb.astype(np.int16)
    near_white = (
        (channels.min(axis=2) >= 238)
        & ((channels.max(axis=2) - channels.min(axis=2)) <= 12)
    ).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(near_white, connectivity=4)
    border_labels = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    background = np.isin(labels, [label for label in border_labels if label != 0])
    alpha = np.where(background, 0, 255).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.55)
    alpha[background & (alpha < 160)] = 0
    return alpha


def build_cutout(role: str, source_name: str) -> dict:
    source_path = SOURCE_DIR / source_name
    encoded = np.fromfile(source_path, dtype=np.uint8)
    image = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
    if image is None:
        raise RuntimeError(f"cannot read {source_path}")
    image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    front = image[:, : int(image.shape[1] * 0.36)]
    alpha = remove_background(front)
    rgba = np.dstack([front, alpha])
    ys, xs = np.where(alpha > 24)
    if len(xs) == 0:
        raise RuntimeError(f"no foreground found for {source_name}")
    pad = 8
    left = max(0, int(xs.min()) - pad)
    right = min(rgba.shape[1], int(xs.max()) + pad + 1)
    top = max(0, int(ys.min()) - pad)
    bottom = min(rgba.shape[0], int(ys.max()) + pad + 1)
    cropped = rgba[top:bottom, left:right]
    output = OUTPUT_DIR / f"{role}.webp"
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    Image.fromarray(cropped, mode="RGBA").save(output, "WEBP", quality=92, method=6)
    return {
        "role": role,
        "source": source_name,
        "output": output.name,
        "sourceSize": [int(image.shape[1]), int(image.shape[0])],
        "cropBox": [left, top, right, bottom],
        "outputSize": [int(cropped.shape[1]), int(cropped.shape[0])],
        "outputBytes": output.stat().st_size,
    }


def build_preview(records: list[dict]) -> None:
    checker = Image.new("RGB", (1500, 540), "#34304c")
    draw = ImageDraw.Draw(checker)
    for y in range(0, checker.height, 32):
        for x in range(0, checker.width, 32):
            if (x // 32 + y // 32) % 2 == 0:
                draw.rectangle([x, y, x + 31, y + 31], fill="#3d385a")
    slot = checker.width // len(records)
    for index, record in enumerate(records):
        image = Image.open(OUTPUT_DIR / record["output"]).convert("RGBA")
        target_h = 470
        target_w = round(image.width * target_h / image.height)
        if target_w > slot - 20:
            target_w = slot - 20
            target_h = round(image.height * target_w / image.width)
        resized = image.resize((target_w, target_h), Image.Resampling.LANCZOS)
        x = index * slot + (slot - target_w) // 2
        y = 500 - target_h
        checker.paste(resized, (x, y), resized)
        label = record["role"]
        draw.rounded_rectangle([index * slot + 10, 8, index * slot + 190, 42], radius=10, fill="#211d36")
        draw.text((index * slot + 22, 18), label, fill="#ffffff")
    checker.save(PREVIEW_PATH)


def main() -> None:
    records = [build_cutout(role, source) for role, source in SOURCES.items()]
    build_preview(records)
    report = {
        "source": "User-provided character sheets; commercial licensing not independently verified.",
        "method": "front-panel crop, edge-connected white removal, transparent WebP quality 92",
        "characters": records,
        "totalBytes": sum(record["outputBytes"] for record in records),
        "preview": str(PREVIEW_PATH),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
