import { C } from "../theme";
import type { BeatInfo } from "../types";

interface Props {
  peaks: number[];
  duration: number;
  beat: BeatInfo | null;
  playhead?: number | null;
}

const W = 1200;
const H = 64;

export default function Waveform({ peaks, duration, beat, playhead = null }: Props) {
  const has = peaks.length > 0 && duration > 0;
  return (
    <div className="card" style={{ padding: "10px 14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>波形 / 小节</span>
        <span style={{ marginLeft: "auto", fontSize: 11, color: C.ink2 }}>
          {has ? `${duration.toFixed(1)}s · ${beat ? beat.beats.length + " 拍" : ""}` : "上传音频后显示波形与播放头"}
        </span>
      </div>
      <div style={{ borderRadius: 8, background: C.paper, border: `1.5px solid ${C.line}`, overflow: "hidden" }}>
        {has ? (
          <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ display: "block" }}>
            {peaks.map((p, i) => {
              const x = (i / peaks.length) * W;
              const w = W / peaks.length;
              const h = Math.max(2, p * (H - 8));
              return <rect key={i} x={x} y={(H - h) / 2} width={w * 0.8} height={h} rx={1} fill={C.primarySoft} stroke={C.primary} strokeWidth={0.6} />;
            })}
            {beat?.downbeats.map((t, i) => {
              const x = (t / duration) * W;
              return <line key={i} x1={x} x2={x} y1={2} y2={H - 2} stroke={C.ink} strokeWidth={1.4} strokeDasharray="4 3" />;
            })}
            {playhead !== null && (
              <line x1={(playhead / duration) * W} x2={(playhead / duration) * W} y1={0} y2={H} stroke={C.accent} strokeWidth={2.5} />
            )}
          </svg>
        ) : (
          <div style={{ height: H, display: "flex", alignItems: "center", justifyContent: "center", color: C.ink3, fontSize: 12 }}>
            波形（上传后显示）
          </div>
        )}
      </div>
    </div>
  );
}