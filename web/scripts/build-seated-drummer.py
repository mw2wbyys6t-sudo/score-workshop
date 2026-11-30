from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

WEB_ROOT = Path(__file__).resolve().parent.parent
SOURCE = WEB_ROOT / "assets" / "characters" / "source" / "drummer-seated-white.png"
OUTPUT = WEB_ROOT / "public" / "characters" / "posed" / "drummer-seated-body.png"
REPORT = Path("F:/tmp/chuangyue-drummer-seated-asset.json")
PREVIEW = Path("F:/tmp/chuangyue-drummer-seated-preview.png")


def remove_white_background(rgb: np.ndarray) -> np.ndarray:
    channels = rgb.astype(np.int16)
    near_white = (
        (channels.min(axis=2) >= 238)
        & ((channels.max(axis=2) - channels.min(axis=2)) <= 12)
    ).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(near_white, connectivity=4)
    border_labels = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    background_labels = [label for label in border_labels if label != 0]
    background = np.isin(labels, background_labels)
    alpha = np.where(background, 0, 255).astype(np.uint8)
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.55)
    alpha[background & (alpha < 160)] = 0
    return alpha


def main() -> None:
    encoded = np.fromfile(SOURCE, dtype=np.uint8)
    bgr = cv2.imdecode(encoded, cv2.IMREAD_COLOR)
    if bgr is None:
        raise RuntimeError(f"cannot read {SOURCE}")
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    alpha = remove_white_background(rgb)
    ys, xs = np.where(alpha > 24)
    if len(xs) == 0:
        raise RuntimeError("no seated drummer foreground found")
    pad = 8
    left = max(0, int(xs.min()) - pad)
    right = min(rgb.shape[1], int(xs.max()) + pad + 1)
    top = max(0, int(ys.min()) - pad)
    bottom = min(rgb.shape[0], int(ys.max()) + pad + 1)
    rgba = np.dstack([rgb, alpha])[top:bottom, left:right]
    image = Image.fromarray(rgba, mode="RGBA")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    image.save(OUTPUT, "PNG", optimize=True)

    checker = Image.new("RGB", (900, 1050), "#34304c")
    draw = ImageDraw.Draw(checker)
    for y in range(0, checker.height, 32):
        for x in range(0, checker.width, 32):
            if (x // 32 + y // 32) % 2 == 0:
                draw.rectangle([x, y, x + 31, y + 31], fill="#3d385a")
    preview = image.copy()
    preview.thumbnail((820, 970), Image.Resampling.LANCZOS)
    checker.paste(preview, ((checker.width - preview.width) // 2, checker.height - preview.height - 20), preview)
    draw.text((24, 24), "seated drummer / hands removed / throne retained", fill="#ffffff")
    checker.save(PREVIEW)

    report = {
        "source": str(SOURCE),
        "output": str(OUTPUT),
        "sourceSize": [int(rgb.shape[1]), int(rgb.shape[0])],
        "cropBox": [left, top, right, bottom],
        "outputSize": [image.width, image.height],
        "bodyRatio": image.width / image.height,
        "outputBytes": OUTPUT.stat().st_size,
        "preview": str(PREVIEW),
        "method": "border-connected near-white removal, alpha crop, transparent PNG",
    }
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
