import { isInstrument, type Instrument } from "./instrument";

export type SiteEntry = "landing" | "studio";

export type StudioView = "workspace" | "score" | "learn" | "projects";

export interface StudioLink {
  instrument: Instrument | null;
  view: StudioView | null;
}

export interface SiteCapabilities {
  audioUpload: boolean;
  microphone: boolean;
  serverFingering: boolean;
  serverMusicXml: boolean;
  backendProjects: boolean;
}

export const SITE_DEMO = import.meta.env.VITE_QODER_SITE_DEMO === "1";

export function siteCapabilities(isDemo: boolean): SiteCapabilities {
  return {
    audioUpload: !isDemo,
    microphone: !isDemo,
    serverFingering: !isDemo,
    serverMusicXml: !isDemo,
    backendProjects: !isDemo,
  };
}

export function resolveSiteEntry(hash: string, isDemo: boolean): SiteEntry {
  if (!isDemo) return "studio";
  return hash.startsWith("#studio") ? "studio" : "landing";
}

export function buildStudioHash(view: StudioView, instrument: Instrument): string {
  return `#studio?instrument=${encodeURIComponent(instrument)}&view=${view}`;
}

/** 首页角色卡/入口卡深链：#studio?instrument=guitar&view=learn。未知取值一律回落 null。 */
export function parseStudioLink(hash: string): StudioLink {
  const empty: StudioLink = { instrument: null, view: null };
  if (!hash.startsWith("#studio?")) return empty;
  const params = new URLSearchParams(hash.slice("#studio?".length));
  const instrument = params.get("instrument");
  const view = params.get("view");
  return {
    instrument: isInstrument(instrument) ? instrument : null,
    view: view === "workspace" || view === "score" || view === "learn" || view === "projects" ? view : null,
  };
}

export interface StudioSelection {
  view: StudioView;
  instrument: Instrument;
  focus: Instrument | "band";
}

export function resolveStudioSelection(hash: string, savedView: StudioView, savedInstrument: Instrument): StudioSelection {
  const link = parseStudioLink(hash);
  return {
    view: link.view ?? savedView,
    instrument: link.instrument ?? savedInstrument,
    focus: link.instrument ?? "band",
  };
}
