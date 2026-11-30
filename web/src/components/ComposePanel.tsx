import { C } from "../theme";
import {
  MODE_LABELS, STYLE_LABELS,
  type ComposeParams, type Mode, type Style,
} from "../lib/composer";

interface Props {
  params: ComposeParams;
  onChange: (p: ComposeParams) => void;
  onGenerate: () => void;
  onClose?: () => void;
}

const MODES: Mode[] = ["major", "minor", "pentatonic"];
const STYLES: Style[] = ["lyrical", "cheerful", "march"];
const METERS = ["4/4", "3/4", "2/4", "6/8", "2/2"];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const pc = (m: number) => ((m % 12) + 12) % 12;

export default function ComposePanel({ params, onChange, onGenerate, onClose }: Props) {
  const set = (patch: Partial<ComposeParams>) => onChange({ ...params, ...patch });
  const meter = `${params.beats}/${params.beatType}`;
  return (
    <div className="panel compose-panel" style={{ display: "flex", flexDirection: "column", gap: 10, flexBasis: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="micro">规则生成 · 非 AI 模型</span>
        {onClose && (
          <button className="btn btn-ghost" aria-label="关闭创作面板" title="关闭" onClick={onClose} style={{ marginLeft: "auto", padding: "6px 12px" }}>✕</button>
        )}
      </div>
      <p className="compose-note" style={{ margin: 0 }}>
        按调式、主音、拍号与风格规则确定性生成旋律与伴奏；相同种子结果可复现。不调用任何 AI 模型或网络服务。
      </p>
      <div className="compose-controls" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <label className="chip" htmlFor="compose-mode">调式
          <select id="compose-mode" name="compose-mode" className="input" value={params.mode} onChange={(e) => set({ mode: e.target.value as Mode })}>
            {MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
          </select>
        </label>
        <label className="chip" htmlFor="compose-tonic">主音
          <select id="compose-tonic" name="compose-tonic" className="input" value={pc(params.tonic)} onChange={(e) => set({ tonic: 60 + parseInt(e.target.value, 10) })}>
            {NOTE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        </label>
        <label className="chip" htmlFor="compose-style">风格
          <select id="compose-style" name="compose-style" className="input" value={params.style} onChange={(e) => set({ style: e.target.value as Style })}>
            {STYLES.map((s) => <option key={s} value={s}>{STYLE_LABELS[s]}</option>)}
          </select>
        </label>
        <label className="chip" htmlFor="compose-meter">拍号
          <select id="compose-meter" name="compose-meter" className="input" value={meter} onChange={(e) => { const [b, t] = e.target.value.split("/").map(Number); set({ beats: b, beatType: t }); }}>
            {METERS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="chip" htmlFor="compose-bpm">BPM
          <input id="compose-bpm" name="compose-bpm" className="input" type="number" min={40} max={208} value={params.bpm} onChange={(e) => set({ bpm: parseBpmInput(e.target.value) })} onBlur={(e) => set({ bpm: clampInt(e.target.value, 40, 208, 40) })} style={{ width: 72 }} />
        </label>
        <label className="chip" htmlFor="compose-measures">小节
          <input id="compose-measures" name="compose-measures" className="input" type="number" min={1} max={32} value={params.measures} onChange={(e) => set({ measures: clampInt(e.target.value, 1, 32, params.measures) })} style={{ width: 64 }} />
        </label>
        <label className="chip" htmlFor="compose-seed">种子
          <input id="compose-seed" name="compose-seed" className="input" type="number" min={0} max={999999} value={params.seed} onChange={(e) => set({ seed: clampInt(e.target.value, 0, 999999, params.seed) })} style={{ width: 88 }} />
        </label>
        <button className="btn btn-primary" onClick={onGenerate} title="按当前参数规则生成乐谱">生成乐谱</button>
      </div>
      <div style={{ fontSize: 12, color: C.ink2 }}>生成后自动加载为当前乐谱，可播放 / 编辑 / 导出。</div>
    </div>
  );
}

function parseBpmInput(raw: string): number {
  const value = parseInt(raw, 10);
  return Number.isFinite(value) ? value : 0;
}

function clampInt(raw: string, lo: number, hi: number, fallback: number): number {
  const v = parseInt(raw, 10);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(hi, Math.max(lo, v));
}