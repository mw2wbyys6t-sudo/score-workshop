import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { isSlowFrame, pumpFps } from "../lib/stageCinematic";
import type { StageQuality } from "../lib/stageLighting";

interface Props {
  active: boolean;
  playing: boolean;
  quality: StageQuality;
  onSlowChange?: (slow: boolean) => void;
}

/** 自适应帧泵：真机播放冲 60fps，慢环境自动降档，保证舞台始终有连续帧而不过度挤占音频时钟。 */
export default function StageRenderPump({ active, playing, quality, onSlowChange }: Props) {
  const invalidate = useThree((state) => state.invalidate);
  const reportedSlow = useRef(false);
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    let lastFrame = performance.now();
    let lastPaint = 0;
    let average = 16.7;
    let slowFrames = 0;
    let fastFrames = 0;
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick);
      const delta = time - lastFrame;
      lastFrame = time;
      if (Number.isFinite(delta) && delta > 0) average = average * 0.92 + Math.min(200, delta) * 0.08;
      if (isSlowFrame(average)) {
        slowFrames += 1;
        fastFrames = 0;
      } else {
        fastFrames += 1;
        slowFrames = 0;
      }
      if (!reportedSlow.current && slowFrames >= 20) {
        reportedSlow.current = true;
        onSlowChange?.(true);
      } else if (reportedSlow.current && fastFrames >= 120) {
        reportedSlow.current = false;
        onSlowChange?.(false);
      }
      const interval = 1000 / pumpFps(average, quality, playing);
      if (time - lastPaint < interval - 1) return;
      lastPaint = time;
      if (!document.hidden) invalidate();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, playing, quality, invalidate, onSlowChange]);
  return null;
}
