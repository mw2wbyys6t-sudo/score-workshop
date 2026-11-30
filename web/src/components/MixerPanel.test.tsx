import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import MixerPanel from "./MixerPanel";
import type { MusicProject } from "../lib/musicIr";

const NOW = "2026-11-27T00:00:00.000Z";

const project: MusicProject = {
  schemaVersion: 1,
  id: "p1",
  title: "合奏",
  ppq: 480,
  tempoMap: [{ tick: 0, bpm: 120 }],
  markers: [],
  updatedAt: NOW,
  tracks: [
    {
      id: "T1",
      name: "吉他",
      kind: "guitar",
      tonePreset: "natural",
      mixer: { volume: 0.9, pan: 0, mute: false, solo: false },
      events: [{ id: "N1", type: "note", trackId: "T1", tick: 0, durationTicks: 480, midi: 60, velocity: 100 }],
    },
    {
      id: "T2",
      name: "架子鼓",
      kind: "drums",
      tonePreset: "raw",
      mixer: { volume: 0.8, pan: 0.2, mute: true, solo: false },
      events: [{ id: "D1", type: "drum", trackId: "T2", tick: 0, durationTicks: 240, piece: "kick", technique: "center", velocity: 100 }],
    },
  ],
};

const props: ComponentProps<typeof MixerPanel> = {
  project,
  masterVolume: 0.9,
  onMasterVolume: vi.fn(),
  tonePreset: "natural",
  onAllTonePreset: vi.fn(),
  onMixerChange: vi.fn(),
  onPresetChange: vi.fn(),
};

function render(over: Partial<ComponentProps<typeof MixerPanel>> = {}) {
  return renderToStaticMarkup(<MixerPanel {...props} {...over} />);
}

describe("MixerPanel surface", () => {
  it("renders as a glass panel with an ink2 micro label", () => {
    const html = render();
    expect(html).toContain("mixer-panel");
    expect(html).toContain("panel");
    expect(html).toMatch(/class="micro"[^>]*>多轨混音/);
    expect(html).toContain("mixer-note");
  });

  it("renders a glass card channel per track", () => {
    const html = render();
    expect(html).toContain("mixer-track");
    expect(html).toContain("glass-card");
    expect(html).toContain("吉他");
    expect(html).toContain("架子鼓");
  });

  it("shows an empty hint without a project", () => {
    expect(render({ project: null })).toContain("加载乐谱后自动生成轨道");
  });

  it("moves master volume and all-track tone preset into the editor", () => {
    const html = render();
    expect(html).toMatch(/id="master-volume"[^>]*type="range"[^>]*min="0"[^>]*max="1"[^>]*step="0.05"/);
    expect(html).toContain('id="all-tone-preset"');
    expect(html).toContain('<option value="raw">原声</option>');
    expect(html).toContain('<option value="natural" selected="">自然</option>');
    expect(html).toContain('<option value="room">房间</option>');
  });

  it("exposes labelled volume and pan sliders for every track", () => {
    const html = render();
    for (const id of ["T1", "T2"]) {
      for (const kind of ["volume", "pan"]) {
        const controlId = `mixer-${kind}-${id}`;
        expect(html, controlId).toContain(`id="${controlId}"`);
        expect(html, `label ${controlId}`).toContain(`for="${controlId}"`);
        expect(html, `name ${controlId}`).toContain(`name="${controlId}"`);
        expect(html, `range ${controlId}`).toMatch(new RegExp(`id="${controlId}"[^>]*type="range"`));
      }
    }
    expect(html).toMatch(/id="mixer-volume-T1"[^>]*min="0"[^>]*max="1"/);
    expect(html).toMatch(/id="mixer-pan-T1"[^>]*min="-1"[^>]*max="1"/);
    expect(html).toMatch(/id="mixer-volume-T1"[^>]*value="0.9"/);
  });

  it("exposes mute, solo and per-track preset controls", () => {
    const html = render();
    expect(html).toMatch(/aria-label="吉他 静音"[^>]*aria-pressed="false"/);
    expect(html).toMatch(/aria-label="架子鼓 静音"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-label="吉他 独奏"[^>]*aria-pressed="false"/);
    expect(html).toContain('id="mixer-preset-T1"');
    expect(html).toMatch(/id="mixer-preset-T2"[^>]*>.*<option value="raw" selected="">原声<\/option>/s);
  });

  it("does not duplicate ensemble transport or project persistence", () => {
    const html = render();
    for (const text of ["合奏播放", "停止合奏", "保存项目", "恢复项目", "保存中", "已保存"]) expect(html).not.toContain(text);
  });
});