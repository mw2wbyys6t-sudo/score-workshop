import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMusicXml, fetchProject, fetchProjectList, postProject } from "./api";
import type { MusicalScore } from "../types";
import type { MusicProject } from "./musicIr";

const score: MusicalScore = {
  time_sig: { beats: 4, beat_type: 4 },
  key_fifths: 0,
  divisions: 12,
  meter_source: "user",
  parts: [
    {
      id: "P1",
      name: "Guitar",
      measures: [
        {
          number: 1,
          elements: [
            { pitches: [61], duration_divisions: 12, note_type: "quarter", dots: 0, is_rest: false, tie_start: false, tie_stop: false, chord: false, tuplet: null },
          ],
        },
      ],
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("fetchMusicXml", () => {
  it("POSTs the current score as JSON and returns the musicxml string", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ musicxml: "<score-partwise/>" }) });
    vi.stubGlobal("fetch", fetchMock);
    const xml = await fetchMusicXml(score);
    expect(xml).toBe("<score-partwise/>");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/musicxml");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ score });
  });

  it("throws on a non-2xx response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "boom" }));
    await expect(fetchMusicXml(score)).rejects.toThrow(/musicxml failed: 500/);
  });
});
const project: MusicProject = {
  schemaVersion: 1,
  id: "p1",
  title: "合奏",
  ppq: 480,
  tempoMap: [{ tick: 0, bpm: 120 }],
  markers: [],
  updatedAt: "2026-11-27T00:00:00.000Z",
  tracks: [],
};

describe("project persistence API", () => {
  it("POSTs the full MusicProject JSON to /api/project", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: "p1", updatedAt: project.updatedAt }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await postProject(project);
    expect(result.id).toBe("p1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/project");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual(project);
  });

  it("throws on a failed save with status and body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "disk full" }));
    await expect(postProject(project)).rejects.toThrow(/project save failed: 500/);
  });

  it("GETs a project by encoded id and returns null on 404", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => project });
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchProject("p1")).toEqual(project);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/project?id=p1");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404, text: async () => "missing" }));
    expect(await fetchProject("p1")).toBeNull();
  });

  it("lists saved projects from GET /api/project", async () => {
    const summaries = [{ id: "p1", title: "合奏", updatedAt: project.updatedAt }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ projects: summaries }) }));
    expect(await fetchProjectList()).toEqual(summaries);
  });
});
