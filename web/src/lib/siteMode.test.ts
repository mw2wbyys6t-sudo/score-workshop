import { describe, expect, it } from "vitest";
import * as siteMode from "./siteMode";
import { parseStudioLink, resolveSiteEntry, resolveStudioSelection, siteCapabilities } from "./siteMode";

describe("siteCapabilities", () => {
  it("keeps every server-backed feature in the full local build", () => {
    expect(siteCapabilities(false)).toEqual({
      audioUpload: true,
      microphone: true,
      serverFingering: true,
      serverMusicXml: true,
      backendProjects: true,
    });
  });

  it("disables unavailable server features in the Qoder Site demo", () => {
    expect(siteCapabilities(true)).toEqual({
      audioUpload: false,
      microphone: false,
      serverFingering: false,
      serverMusicXml: false,
      backendProjects: false,
    });
  });
});

describe("resolveSiteEntry", () => {
  it("always enters the studio in the full local build", () => {
    expect(resolveSiteEntry("", false)).toBe("studio");
    expect(resolveSiteEntry("#anything", false)).toBe("studio");
  });

  it("uses the landing page until the studio hash is requested", () => {
    expect(resolveSiteEntry("", true)).toBe("landing");
    expect(resolveSiteEntry("#other", true)).toBe("landing");
    expect(resolveSiteEntry("#studio", true)).toBe("studio");
    expect(resolveSiteEntry("#studio?view=learn", true)).toBe("studio");
  });
});

describe("resolveStudioSelection", () => {
  it("lets an explicit character deep link override the saved view and instrument", () => {
    expect(resolveStudioSelection("#studio?instrument=piano&view=learn", "score", "guitar")).toEqual({
      view: "learn",
      instrument: "piano",
      focus: "piano",
    });
  });

  it("keeps a full-band entry when no instrument is requested", () => {
    expect(resolveStudioSelection("#studio?view=workspace", "learn", "drums")).toEqual({
      view: "workspace",
      instrument: "drums",
      focus: "band",
    });
  });

  it("uses valid saved preferences for a bare studio hash", () => {
    expect(resolveStudioSelection("#studio", "projects", "bass")).toEqual({
      view: "projects",
      instrument: "bass",
      focus: "band",
    });
  });
});

describe("buildStudioHash", () => {
  it("builds stable deep links for every view", () => {
    expect(siteMode.buildStudioHash).toBeTypeOf("function");
    expect(siteMode.buildStudioHash("workspace", "guitar")).toBe("#studio?instrument=guitar&view=workspace");
    expect(siteMode.buildStudioHash("score", "piano")).toBe("#studio?instrument=piano&view=score");
    expect(siteMode.buildStudioHash("learn", "drums")).toBe("#studio?instrument=drums&view=learn");
    expect(siteMode.buildStudioHash("projects", "bass")).toBe("#studio?instrument=bass&view=projects");
  });
});

describe("parseStudioLink", () => {
  it("carries a real instrument and view from a landing deep link", () => {
    expect(parseStudioLink("#studio?instrument=guitar&view=learn")).toEqual({ instrument: "guitar", view: "learn" });
    expect(parseStudioLink("#studio?instrument=drums")).toEqual({ instrument: "drums", view: null });
    expect(parseStudioLink("#studio?view=score")).toEqual({ instrument: null, view: "score" });
    expect(parseStudioLink("#studio?view=projects")).toEqual({ instrument: null, view: "projects" });
  });

  it("falls back to nulls for a bare hash or an unknown value", () => {
    expect(parseStudioLink("#studio")).toEqual({ instrument: null, view: null });
    expect(parseStudioLink("")).toEqual({ instrument: null, view: null });
    expect(parseStudioLink("#studio?instrument=theremin&view=orbit")).toEqual({ instrument: null, view: null });
    expect(parseStudioLink("#features")).toEqual({ instrument: null, view: null });
  });
});
