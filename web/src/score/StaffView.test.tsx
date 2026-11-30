import { Element as VexFlowElement, Formatter } from "vexflow";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MusicalScore, ScoreElement } from "../types";
import { createMeasureVoice, quarterBeatsPerMeasure, selectionFromStaffTarget, tagStaffSelection } from "./StaffView";

const score: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "test",
  parts: [],
};

function chord(): ScoreElement {
  return {
    pitches: [60, 64],
    duration_divisions: 12,
    note_type: "quarter",
    dots: 0,
    is_rest: false,
    tie_start: false,
    tie_stop: false,
    chord: true,
    tuplet: null,
  };
}

const previousTextCanvas = VexFlowElement.getTextMeasurementCanvas();

beforeAll(() => {
  // Node 没有画布；只补齐音符构造所需的文本度量，不参与拍数断言。
  const context = {
    font: "",
    measureText(text: string) {
      const width = text.length * 8;
      return {
        width,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 2,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        alphabeticBaseline: 8,
        emHeightAscent: 10,
        emHeightDescent: 2,
        fontBoundingBoxAscent: 10,
        fontBoundingBoxDescent: 2,
        hangingBaseline: 8,
      };
    },
  };
  VexFlowElement.setTextMeasurementCanvas({ getContext: () => context } as unknown as HTMLCanvasElement);
});

afterAll(() => {
  if (previousTextCanvas) VexFlowElement.setTextMeasurementCanvas(previousTextCanvas);
});

describe("StaffView selection", () => {
  it("maps a rendered note target back to its part, measure and element", () => {
    const target = {
      closest: () => ({ getAttribute: () => "1:3:2" }),
    } as unknown as Element;
    expect(selectionFromStaffTarget(target)).toEqual({ p: 1, m: 3, e: 2 });
  });

  it("ignores empty staff space and malformed selection metadata", () => {
    expect(selectionFromStaffTarget(null)).toBeNull();
    expect(selectionFromStaffTarget({ closest: () => null } as unknown as Element)).toBeNull();
    expect(selectionFromStaffTarget({ closest: () => ({ getAttribute: () => "1:nope" }) } as unknown as Element)).toBeNull();
  });
});

describe("StaffView measure voices", () => {
  it("tags the rendered SVG groups, not only the VexFlow element attrs", () => {
    const nodes = [0, 1].map(() => {
      const attributes = new Map<string, string>();
      return {
        attributes,
        element: {
          getAttribute: (name: string) => attributes.get(name) ?? null,
          setAttribute: (name: string, value: string) => { attributes.set(name, value); },
        } as unknown as Element,
      };
    });
    tagStaffSelection(nodes.map(({ element }) => ({ getSVGElement: () => element })), "1:3:");
    expect(nodes[0].element.getAttribute("data-score-selection")).toBe("1:3:0");
    expect(nodes[1].element.getAttribute("data-score-selection")).toBe("1:3:1");
  });

  it("uses quarter-note beats for compound meters", () => {
    expect(quarterBeatsPerMeasure({ ...score, time_sig: { beats: 6, beat_type: 8 } })).toBe(3);
    expect(quarterBeatsPerMeasure(score)).toBe(4);
  });

  it("formats a partial legacy measure without inventing missing notes", () => {
    const voice = createMeasureVoice(score, [chord()], "treble");
    expect(voice.getTicksUsed().value()).toBe(4096);
    expect(voice.isComplete()).toBe(false);
    expect(() => Formatter.getResolutionMultiplier([voice])).not.toThrow();
  });

  it("keeps a complete measure complete", () => {
    const voice = createMeasureVoice(score, [chord(), chord(), chord(), chord()], "treble");
    expect(voice.getTicksUsed().value()).toBe(16384);
    expect(voice.isComplete()).toBe(true);
    expect(() => Formatter.getResolutionMultiplier([voice])).not.toThrow();
  });

  it("still rejects notes that exceed the measure", () => {
    expect(() => createMeasureVoice(score, [chord(), chord(), chord(), chord(), chord()], "treble"))
      .toThrow("Too many ticks");
  });

});
