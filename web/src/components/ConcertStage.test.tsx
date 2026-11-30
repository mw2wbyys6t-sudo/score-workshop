import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ConcertStage from "./ConcertStage";

const props = {
  focus: "band" as const,
  audioInstrument: "drums" as const,
  activeNotes: [],
  playing: false,
  onSelectInstrument: () => {},
};

describe("ConcertStage live scene", () => {
  it("renders the supplied five-member live artwork as the stage picture", () => {
    const html = renderToStaticMarkup(<ConcertStage {...props} />);
    expect(html).toContain("/site/band-show-poster.png");
    expect(html).toContain("Gemini 吉他、DeepSeek 键盘、Claude 主唱、GPT 鼓手、Grok 贝斯");
    expect(html).toContain("anime-stage concert-stage");
  });

  it("keeps the four instrument seats focusable while the artwork is the background", () => {
    const html = renderToStaticMarkup(<ConcertStage {...props} />);
    expect(html.match(/aria-label="聚焦/g)).toHaveLength(4);
    for (const name of ["Gemini", "DeepSeek", "Claude", "GPT", "Grok"]) expect(html).toContain(name);
    expect(html).toContain("band-show-loop.webm");
  });

  it("leaves autoplay and looping under transport control", () => {
    const html = renderToStaticMarkup(<ConcertStage {...props} playing />);
    const video = html.match(/<video[^>]*>/)?.[0] ?? "";
    expect(video).not.toMatch(/\bautoplay=/);
    expect(video).not.toMatch(/\bloop=/);
  });

  it("pauses the cinematic layer with the shared transport", () => {
    const html = renderToStaticMarkup(<ConcertStage {...props} playbackStatus="paused" />);
    expect(html).toContain('data-playback-status="paused"');
  });
});
