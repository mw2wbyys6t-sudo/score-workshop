import { describe, expect, it } from "vitest";
import { resolveSiteEntry, siteCapabilities } from "./siteMode";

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
