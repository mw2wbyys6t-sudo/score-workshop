import { useRef } from "react";
import { C } from "../theme";
import type { BeatInfo } from "../types";

interface Props {
  peaks: number[];
  duration: number;
  beat: BeatInfo | null;
  playhead?: number | null;
  onSeek?: (sec: number) => void;
}

const W = 1200;
const H = 64;

export default function Waveform({ peaks, duration, beat, playhead = null, onSeek }: Props) {
  const has = peaks.length > 0 && duration > 0;
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const seek = (clientX: number) => {
    const el = ref.current;
    if (!el || !has || !onSeek) return;
    const r = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    onSeek(frac * duration);
  };

  const step = duration > 20 ? 5 : duration > 8 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = 0; t <= duration; t += step) ticks.push(t);

  return (
    <div className="card" style={{ padding: "10px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span className="micro">波形 / 时间轴</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: C.ink2 }}>
          {has ? `${duration.toFixed(1)}s · ${beat ? beat.beats.length + " 拍" : ""} · 点击/拖动定位` : "上传音频后显示波形与播放头"}
        </span>
      </div>
      <div
        ref={ref}
        style={{ borderRadius: 10, background: C.paper, border: `1px solid ${C.line}`, overflow: "hidden", cursor: has && onSeek ? "pointer" : "default", touchAction: "none" }}
        onPointerDown={(e) => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); seek(e.clientX); }}
        onPointerMove={(e) => { if (dragging.current) seek(e.clientX); }}
        onPointerUp={() => { dragging.current = false; }}
      >
        {has ? (
          <svg width="100%" height={H + 16} viewBox={`0 0 ${W} ${H + 16}`} preserveAspectRatio="none" style={{ display: "block" }}>
            {peaks.map((p, i) => {
              const x = (i / peaks.length) * W;
              const w = W / peaks.length;
              const h = Math.max(2, p * (H - 8));
              return <rect key={i} x={x} y={(H - h) / 2} width={w * 0.8} height={h} rx={1} fill={C.primarySoft} stroke={C.primary} strokeWidth={0.6} />;
            })}
            {beat?.downbeats.map((t, i) => {
              const x = (t / duration) * W;
              return <line key={i} x1={x} x2={x} y1={2} y2={H - 2} stroke={C.ink} strokeWidth={1.2} strokeDasharray="4 3" />;
            })}
            {ticks.map((t) => {
              const x = (t / duration) * W;
              return (
                <g key={t}>
                  <line x1={x} x2={x} y1={H} y2={H + 4} stroke={C.ink3} strokeWidth={1} />
                  <text x={x + 3} y={H + 13} fontSize={9} fill={C.ink2}>{t}s</text>
                </g>
              );
            })}
            {playhead !== null && (
              <line x1={(playhead / duration) * W} x2={(playhead / duration) * W} y1={0} y2={H} stroke={C.accent} strokeWidth={2.5} />
            )}
          </svg>
        ) : (
          <div style={{ height: H, display: "flex", alignItems: "center", justifyContent: "center", color: C.ink2, fontSize: 12 }}>
            波形（上传后显示）
          </div>
        )}
      </div>
    </div>
  );
}