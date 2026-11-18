#!/usr/bin/env bash
set -euo pipefail
# 幂等：模型已存在则跳过。走 GitHub API raw 通道（实测 5.6MB/s，raw.githubusercontent 会卡）。
BASE="https://api.github.com/repos/danigb/beat-this-rs/contents/models"
DIR="$(cd "$(dirname "$0")/.." && pwd)/models"
mkdir -p "$DIR"
if [ ! -s "$DIR/mel_spectrogram.onnx" ]; then
  curl -sL -H "Accept: application/vnd.github.raw" "$BASE/mel_spectrogram.onnx" -o "$DIR/mel_spectrogram.onnx"
fi
if [ ! -s "$DIR/beat_this_small.onnx" ]; then
  curl -sL -H "Accept: application/vnd.github.raw" "$BASE/beat_this_small.onnx" -o "$DIR/beat_this_small.onnx"
fi
ls -la "$DIR"