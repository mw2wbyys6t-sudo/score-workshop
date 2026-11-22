import { useEffect, useMemo, useRef } from "react";
import { Renderer, Stave, StaveNote, Voice, Formatter, Accidental } from "vexflow";
import type { MusicalScore, ScoreElement } from "../types";
import { C } from "../theme";

const NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];

function midiToKey(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${NAMES[pc]}/${oct}`;
}

function baseDuration(div: number): { dur: string; dots: number } {
  if (div >= 48) return { dur: "w", dots: 0 };
  if (div >= 36) return { dur: "h", dots: 1 };
  if (div >= 24) return { dur: "h", dots: 0 };
  if (div >= 18) return { dur: "q", dots: 1 };
  if (div >= 12) return { dur: "q", dots: 0 };
  if (div >= 9) return { dur: "8", dots: 1 };
  if (div >= 6) return { dur: "8", dots: 0 };
  return { dur: "16", dots: 0 };
}

function buildNote(el: ScoreElement): StaveNote {
  const { dur, dots } = baseDuration(el.duration_divisions);
  if (el.is_rest) {
    return new StaveNote({ keys: ["b/4"], duration: dur + "r", dots });
  }
  const keys = el.pitches.map(midiToKey);
  const n = new StaveNote({ keys, duration: dur, dots });
  el.pitches.forEach((m, i) => {
    if (NAMES[((m % 12) + 12) % 12].includes("#")) n.addModifier(new Accidental("#"), i);
  });
  return n;
}

interface Props {
  score: MusicalScore;
  playheadBeats?: number | null;
}

export default function StaffView({ score, playheadBeats }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const metrics = useMemo(() => {
    const numMeasures = Math.max(1, ...score.parts.map((p) => p.measures.length));
    const widths: number[] = [];
    for (let mi = 0; mi < numMeasures; mi++) {
      widths.push(Math.max(140, ...score.parts.map((p) => (p.measures[mi]?.elements.length ?? 0) * 70 + 60)));
    }
    const total = widths.reduce((a, b) => a + b, 0) + 40;
    const rowH = 130;
    const height = score.parts.length * rowH + 40;
    return { numMeasures, widths, total, rowH, height };
  }, [score]);

  useEffect(() => {
    const div = ref.current;
    if (!div || !score.parts.length) return;
    div.replaceChildren();
    const { numMeasures, widths, total, rowH, height } = metrics;
    const renderer = new Renderer(div, Renderer.Backends.SVG);
    renderer.resize(total, height);
    const ctx = renderer.getContext();
    ctx.setFillStyle(C.ink);
    ctx.setStrokeStyle(C.ink);

    score.parts.forEach((part, pi) => {
      const y = 40 + pi * rowH;
      const clef = score.parts.length > 1 && pi === 1 ? "bass" : "treble";
      let x = 10;
      for (let mi = 0; mi < numMeasures; mi++) {
        const w = widths[mi];
        const stave = new Stave(x, y, w);
        if (mi === 0) stave.addClef(clef).addTimeSignature(`${score.time_sig.beats}/${score.time_sig.beat_type}`);
        stave.setContext(ctx).draw();
        const m = part.measures[mi];
        if (m) {
          const notes = m.elements.map(buildNote);
          const voice = new Voice({ numBeats: score.time_sig.beats, beatValue: score.time_sig.beat_type });
          voice.addTickables(notes);
          new Formatter().joinVoices([voice]).format([voice], w - 30);
          voice.draw(ctx, stave);
        }
        x += w;
      }
    });
  }, [score, metrics]);

  // 播放光标：独立 DOM，不重建 SVG
  const bpb = score.time_sig.beats;
  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0) {
    const mi = Math.min(Math.floor(playheadBeats / bpb), metrics.numMeasures - 1);
    const frac = Math.min(1, Math.max(0, (playheadBeats - mi * bpb) / bpb));
    let x = 10;
    for (let i = 0; i < mi; i++) x += metrics.widths[i];
    cursorX = x + frac * metrics.widths[mi];
  }
  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) {
      const target = cursorX - sc.clientWidth * 0.5;
      sc.scrollLeft = Math.max(0, Math.min(target, metrics.total - sc.clientWidth));
    }
  }, [cursorX, metrics.total]);

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%", position: "relative" }}>
      <div style={{ position: "relative", width: metrics.total, height: metrics.height }}>
        <div ref={ref} />
        {cursorX != null && (
          <div style={{ position: "absolute", left: cursorX, top: 20, height: metrics.height - 40, width: 2, background: C.accent, borderRadius: 1, pointerEvents: "none" }} />
        )}
      </div>
    </div>
  );
}