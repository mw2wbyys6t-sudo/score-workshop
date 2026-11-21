import { useEffect, useRef } from "react";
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
}

export default function StaffView({ score }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = ref.current;
    if (!div || !score.parts.length) return;
    div.replaceChildren();
    const numMeasures = Math.max(...score.parts.map((p) => p.measures.length));
    const widths: number[] = [];
    for (let mi = 0; mi < numMeasures; mi++) {
      widths.push(Math.max(140, ...score.parts.map((p) => (p.measures[mi]?.elements.length ?? 0) * 70 + 60)));
    }
    const total = widths.reduce((a, b) => a + b, 0) + 40;
    const rowH = 130;
    const height = score.parts.length * rowH + 40;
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
  }, [score]);

  return <div ref={ref} style={{ overflowX: "auto", width: "100%" }} />;
}