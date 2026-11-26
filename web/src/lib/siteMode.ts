export type SiteEntry = "landing" | "studio";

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
