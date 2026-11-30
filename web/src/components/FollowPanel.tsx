import { C } from "../theme";
import { midiToName } from "../lib/music";
import { progress, type FollowState, type Target } from "../lib/follow";
import { summarize } from "../lib/practiceStats";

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

const hint: React.CSSProperties = { fontSize: 11, color: C.ink2 };

const LAST_LABEL: Record<string, string> = {
  hit: "✓ 命中",
  miss: "✗ 弹错",
  late: "⏱ 偏晚",
  early: "⏱ 偏早",
};

export default function FollowPanel({ active, onToggle, disabled, state, targets, current, error, listening }: Props) {
  const pct = Math.round(progress(state, targets) * 100);
  const stats = summarize(state.history);
  const feedback =
    state.last === "hit" ? C.success
    : state.last === "miss" ? C.accent
    : state.last === "late" || state.last === "early" ? C.amber
    : C.ink3;
  const chord = current && current.pitches && current.pitches.length > 1 ? current.pitches : null;
  return (
    <div className="panel follow-panel" style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span className="micro">跟弹判定</span>
        <button
          className="btn"
          onClick={onToggle}
          disabled={disabled}
          aria-label={active ? "停止跟弹" : "开始跟弹"}
          aria-pressed={active}
          style={{
            borderRadius: 999,
            padding: "4px 14px",
            fontSize: 12,
            color: "#fff",
            background: active ? C.accent : C.primary,
            border: "none",
            opacity: disabled ? 0.4 : 1,
          }}
        >
          {active ? "■ 停止" : "● 开始跟弹"}
        </button>
      </div>
      {!active && <span style={hint}>开始后对着麦克风逐个弹目标音，命中自动推进。</span>}
      {active && error && <span style={{ ...hint, color: C.accentText }}>{error}</span>}
      {active && !error && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: `2px solid ${feedback}`, borderRadius: 4, padding: "4px 10px" }}>
            <span style={hint}>{listening ? "目标" : "等麦克风"}</span>
            <b style={{ fontSize: chord ? 14 : 18, color: feedback, fontVariantNumeric: "tabular-nums" }}>
              {state.done ? "完成✓" : current ? (chord ? chord.map(midiToName).join(" ") : midiToName(current.midi)) : "—"}
            </b>
            <span style={{ ...hint, marginLeft: "auto" }}>
              {Math.min(state.index + 1, targets.length)}/{targets.length}
            </span>
          </div>
          {chord && !state.done && <span style={hint}>和弦目标：任一音即可命中（共 {chord.length} 音）</span>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: C.successText }}>✓ 命中 {state.hits}</span>
            <span style={{ color: C.accentText }}>✗ 弹错 {state.misses}</span>
            <span style={{ color: C.accentText }}>⚡ 连击 {state.combo}</span>
            <span style={hint}>最佳 {state.bestCombo}</span>
          </div>
          <div className="practice-stats" style={{ display: "flex", flexWrap: "wrap", gap: 8, fontVariantNumeric: "tabular-nums" }}>
            <span>◎ 命中率 {Math.round(stats.hitRate * 100)}%</span>
            <span>▦ 覆盖度 {Math.round(stats.coverage * 100)}%</span>
            <span>⏱ 偏早 {state.early}</span>
            <span>⏱ 偏晚 {state.late}</span>
            <span>♩ 时值达标 {state.durationOk}/{state.durationOk + state.durationOff}</span>
          </div>
          {state.last && (
            <span role="status" style={{ fontSize: 12, fontWeight: 700, color: feedback }}>
              {LAST_LABEL[state.last]}
            </span>
          )}
          <div style={{ height: 6, borderRadius: 999, background: C.line, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: C.primary, borderRadius: 999 }} />
          </div>
        </>
      )}
    </div>
  );
}