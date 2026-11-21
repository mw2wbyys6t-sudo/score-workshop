import { C } from "../theme";
import { midiToName } from "../lib/music";
import { progress, type FollowState, type Target } from "../lib/follow";

interface Props {
  active: boolean;
  onToggle: () => void;
  disabled: boolean;
  state: FollowState;
  targets: Target[];
  current: Target | null;
  error: string | null;
  listening: boolean;
}

const hint: React.CSSProperties = { fontSize: 11, color: C.ink3 };

export default function FollowPanel({ active, onToggle, disabled, state, targets, current, error, listening }: Props) {
  const pct = Math.round(progress(state, targets) * 100);
  const feedback = state.last === "hit" ? C.success : state.last === "miss" ? C.accent : C.ink3;
  return (
    <div
      style={{
        padding: "8px 14px",
        background: C.surface,
        border: `1.5px solid ${C.line}`,
        borderRadius: 12,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        height: "100%",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.ink3, letterSpacing: 1 }}>跟弹判定</span>
        <button
          onClick={onToggle}
          disabled={disabled}
          style={{
            border: "none",
            borderRadius: 999,
            padding: "4px 12px",
            fontSize: 12,
            fontWeight: 700,
            color: "#fff",
            background: active ? C.accent : C.primary,
            opacity: disabled ? 0.4 : 1,
          }}
        >
          {active ? "■ 停止" : "● 开始跟弹"}
        </button>
      </div>
      {!active && <span style={hint}>开始后对着麦克风逐个弹目标音，命中自动推进。</span>}
      {active && error && <span style={{ ...hint, color: C.accent }}>{error}</span>}
      {active && !error && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: `2px solid ${feedback}`, borderRadius: 10, padding: "4px 10px" }}>
            <span style={hint}>{listening ? "目标" : "等麦克风"}</span>
            <b style={{ fontSize: 18, color: feedback, fontVariantNumeric: "tabular-nums" }}>
              {state.done ? "完成✓" : current ? midiToName(current.midi) : "—"}
            </b>
            <span style={{ ...hint, marginLeft: "auto" }}>
              {Math.min(state.index + 1, targets.length)}/{targets.length}
            </span>
          </div>
          <div style={{ display: "flex", gap: 10, fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: C.success }}>命中 {state.hits}</span>
            <span style={{ color: C.accent }}>弹错 {state.misses}</span>
            <span style={{ color: C.violet }}>连击 {state.combo}</span>
            <span style={hint}>最佳 {state.bestCombo}</span>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: C.line, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: C.primary, borderRadius: 999 }} />
          </div>
        </>
      )}
    </div>
  );
}