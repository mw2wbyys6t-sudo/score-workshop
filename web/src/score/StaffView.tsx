import { useEffect, useMemo, useRef } from "react";
import { Renderer, Stave, StaveNote, Voice, Formatter, Accidental } from "vexflow";
import type { MusicalScore, ScoreElement } from "../types";
import { C } from "../theme";

const NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const KEY_SPEC: Record<number, string> = { 0: "C", 1: "G", 2: "D", 3: "A", 4: "E", 5: "B", 6: "F#", 7: "C#", "-1": "F", "-2": "Bb", "-3": "Eb", "-4": "Ab", "-5": "Db", "-6": "Gb", "-7": "Cb" };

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
function buildNote(el: ScoreElement, color: string | null, clef: string): StaveNote {
  const { dur, dots } = baseDuration(el.duration_divisions);
  let n: StaveNote;
  if (el.is_rest) {
    n = new StaveNote({ keys: ["b/4"], duration: dur + "r", dots });
  } else {
    const keys = el.pitches.map(midiToKey);
    const avg = el.pitches.reduce((a, b) => a + b, 0) / el.pitches.length;
    const mid = clef === "bass" ? 50 : 71;
    n = new StaveNote({ keys, duration: dur, dots, stemDirection: avg >= mid ? -1 : 1 });
    el.pitches.forEach((m, i) => {
      if (NAMES[((m % 12) + 12) % 12].includes("#")) n.addModifier(new Accidental("#"), i);
    });
  }
  if (color) n.setStyle({ fillStyle: color, strokeStyle: color });
  return n;
}

interface Props {
  score: MusicalScore;
  playheadBeats?: number | null;
  selected?: { p: number; m: number; e: number } | null;
}

export default function StaffView({ score, playheadBeats, selected }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const metrics = useMemo(() => {
    const numMeasures = Math.max(1, ...score.parts.map((p) => p.measures.length));
    const widths: number[] = [];
    for (let mi = 0; mi < numMeasures; mi++) widths.push(Math.max(140, ...score.parts.map((p) => (p.measures[mi]?.elements.length ?? 0) * 70 + 60)));
    const total = widths.reduce((a, b) => a + b, 0) + 40;
    const rowH = 130;
    return { numMeasures, widths, total, rowH, height: score.parts.length * rowH + 40 };
  }, [score]);

  const bpb = score.time_sig.beats;
  const curMeasure = playheadBeats != null ? Math.min(Math.floor(playheadBeats / bpb), metrics.numMeasures - 1) : null;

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
        if (curMeasure === mi) {
          ctx.save();
          ctx.setFillStyle(C.primarySoft);
          ctx.fillRect(x, y - 14, w, rowH - 20);
          ctx.restore();
        }
        const stave = new Stave(x, y, w);
        if (mi === 0) {
          stave.addClef(clef);
          const ks = KEY_SPEC[score.key_fifths];
          if (ks && ks !== "C") stave.addKeySignature(ks);
          stave.addTimeSignature(`${score.time_sig.beats}/${score.time_sig.beat_type}`);
        }
        stave.setContext(ctx).draw();
        const m = part.measures[mi];
        if (m) {
          // 当前播放元素索引
          let curEi: number | null = null;
          if (curMeasure === mi && playheadBeats != null) {
            let acc = mi * bpb;
            for (let ei = 0; ei < m.elements.length; ei++) {
              const b = m.elements[ei].duration_divisions / score.divisions;
              if (playheadBeats < acc + b) { curEi = ei; break; }
              acc += b;
            }
          }
          const notes = m.elements.map((el, ei) => {
            const isSel = selected && selected.p === pi && selected.m === mi && selected.e === ei;
            const color = isSel ? C.primary : curEi === ei ? C.accent : null;
            return buildNote(el, color, clef);
          });
          const voice = new Voice({ numBeats: score.time_sig.beats, beatValue: score.time_sig.beat_type });
          voice.addTickables(notes);
          new Formatter().joinVoices([voice]).format([voice], w - 30);
          voice.draw(ctx, stave);
        }
        x += w;
      }
    });
  }, [score, metrics, playheadBeats, selected, curMeasure, bpb]);

  let cursorX: number | null = null;
  if (playheadBeats != null && playheadBeats >= 0 && curMeasure != null) {
    const frac = Math.min(1, Math.max(0, (playheadBeats - curMeasure * bpb) / bpb));
    let x = 10;
    for (let i = 0; i < curMeasure; i++) x += metrics.widths[i];
    cursorX = x + frac * metrics.widths[curMeasure];
  }
  useEffect(() => {
    const sc = scrollRef.current;
    if (sc && cursorX != null) sc.scrollLeft = Math.max(0, Math.min(cursorX - sc.clientWidth * 0.5, metrics.total - sc.clientWidth));
  }, [cursorX, metrics.total]);

  return (
    <div ref={scrollRef} style={{ overflowX: "auto", width: "100%", position: "relative" }}>
      <div style={{ position: "relative", width: metrics.total, height: metrics.height }}>
        <div ref={ref} />
        {cursorX != null && <div style={{ position: "absolute", left: cursorX, top: 20, height: metrics.height - 40, width: 2, background: C.accent, borderRadius: 1, pointerEvents: "none" }} />}
      </div>
    </div>
  );
}