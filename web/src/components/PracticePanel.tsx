import { C } from "../theme";
import type { LoopBounds, LoopRange } from "../lib/practiceLoop";
import { trainerProgress, type TrainerConfig, type TrainerState } from "../lib/practiceTrainer";

interface Props {
  measureCount: number;
  loopRange: LoopRange | null;
  onLoopRange: (range: LoopRange | null) => void;
  loop: boolean;
  bounds: LoopBounds | null;
  trainer: TrainerState;
  trainerOn: boolean;
  onTrainerToggle: () => void;
  onTrainerConfig: (config: TrainerConfig) => void;
  disabled: boolean;
}

const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
const STEPS = [0.05, 0.1, 0.25, 0.5];

const hint: React.CSSProperties = { fontSize: 12, color: C.ink2 };

export default function PracticePanel({ measureCount, loopRange, onLoopRange, loop, bounds, trainer, trainerOn, onTrainerToggle, onTrainerConfig, disabled }: Props) {
  const measures = Array.from({ length: measureCount }, (_, i) => i + 1);
  const from = loopRange?.fromMeasure ?? 1;
  const to = loopRange?.toMeasure ?? Math.max(1, measureCount);
  const progressPct = Math.round(trainerProgress(trainer) * 100);
  const setConfig = (patch: Partial<TrainerConfig>) =>
    onTrainerConfig({ startRate: trainer.startRate, targetRate: trainer.targetRate, step: trainer.step, ...patch });
  return (
    <div className="panel practice-panel" style={{ display: "flex", flexDirection: "column", gap: 8, flexBasis: "100%" }}>
      <span className="micro">练习循环 · 变速训练</span>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 260, flex: "1 1 280px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <label className="chip" htmlFor="practice-loop-from">起始小节
              <select
                id="practice-loop-from"
                name="practice-loop-from"
                className="input"
                aria-label="循环起始小节"
                value={from}
                disabled={disabled}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  onLoopRange({ fromMeasure: v, toMeasure: Math.max(v, to) });
                }}
              >
                {measures.length === 0 && <option value={1}>—</option>}
                {measures.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="chip" htmlFor="practice-loop-to">结束小节
              <select
                id="practice-loop-to"
                name="practice-loop-to"
                className="input"
                aria-label="循环结束小节"
                value={to}
                disabled={disabled}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  onLoopRange({ fromMeasure: Math.min(from, v), toMeasure: v });
                }}
              >
                {measures.length === 0 && <option value={1}>—</option>}
                {measures.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <button
              className="btn"
              aria-label="循环全曲"
              aria-pressed={loopRange == null}
              disabled={disabled}
              onClick={() => onLoopRange(null)}
              style={{ borderRadius: 999 }}
            >
              ♪ 全曲
            </button>
          </div>
          <span className="practice-note">
            {bounds
              ? `循环区间 ${bounds.fromSec.toFixed(1)}s – ${bounds.toSec.toFixed(1)}s（第 ${bounds.fromMeasure}–${bounds.toMeasure} 小节）`
              : "未选范围：播放与循环覆盖全曲。"}
          </span>
          <span className="practice-note">
            {loop ? "⟳ 循环开：播放到区间末自动回到起点。" : "⟳ 循环关：播放到区间末停止；在工具栏开启循环以反复练习。"}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 280, flex: "1 1 320px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <label className="chip" htmlFor="practice-trainer-start">起始速度
              <select
                id="practice-trainer-start"
                name="practice-trainer-start"
                className="input"
                aria-label="训练起始速度"
                value={trainer.startRate}
                disabled={disabled}
                onChange={(e) => setConfig({ startRate: parseFloat(e.target.value) })}
              >
                {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
              </select>
            </label>
            <label className="chip" htmlFor="practice-trainer-target">目标速度
              <select
                id="practice-trainer-target"
                name="practice-trainer-target"
                className="input"
                aria-label="训练目标速度"
                value={trainer.targetRate}
                disabled={disabled}
                onChange={(e) => setConfig({ targetRate: parseFloat(e.target.value) })}
              >
                {RATES.map((r) => <option key={r} value={r}>{r}×</option>)}
              </select>
            </label>
            <label className="chip" htmlFor="practice-trainer-step">每遍提速
              <select
                id="practice-trainer-step"
                name="practice-trainer-step"
                className="input"
                aria-label="每成功循环提速幅度"
                value={trainer.step}
                disabled={disabled}
                onChange={(e) => setConfig({ step: parseFloat(e.target.value) })}
              >
                {STEPS.map((s) => <option key={s} value={s}>{s}×</option>)}
              </select>
            </label>
            <button
              className={`btn ${trainerOn ? "btn-primary" : ""}`}
              aria-label={trainerOn ? "停止变速训练" : "开始变速训练"}
              aria-pressed={trainerOn}
              disabled={disabled}
              onClick={onTrainerToggle}
              style={{ borderRadius: 999 }}
            >
              {trainerOn ? "■ 停止训练" : "▶ 开始训练"}
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontVariantNumeric: "tabular-nums" }}>
            <span style={{ color: C.ink }}>当前 <b>{trainer.currentRate}×</b></span>
            <span style={hint}>→ 目标 <b style={{ color: C.ink }}>{trainer.targetRate}×</b></span>
            <span className="practice-stats">成功循环 {trainer.successes}</span>
            <span className="practice-stats">失败 {trainer.failures}</span>
            {trainer.done && <span style={{ color: C.successText, fontWeight: 700 }}>✓ 已达目标速度</span>}
          </div>
          <div
            role="progressbar"
            aria-label="变速训练进度"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ height: 6, borderRadius: 999, background: C.line, overflow: "hidden" }}
          >
            <div style={{ height: "100%", width: `${progressPct}%`, background: C.primary, borderRadius: 999 }} />
          </div>
          <span className="practice-note">开启训练自动打开循环；每成功完成一遍 +{trainer.step}×。跟弹开启时以本遍无错音且至少 1 次命中为成功。</span>
        </div>
      </div>
    </div>
  );
}