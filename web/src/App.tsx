import { lazy, Suspense, useEffect, useState } from "react";
import PanelLoading from "./components/PanelLoading";
import SiteLanding from "./components/SiteLanding";
import { SITE_DEMO, resolveSiteEntry, type SiteEntry } from "./lib/siteMode";

const Workbench = lazy(() => import("./Workbench"));

export type { Instrument } from "./lib/instrument";
export type { Status } from "./Workbench";

function initialEntry(): SiteEntry {
  if (typeof window === "undefined") return SITE_DEMO ? "landing" : "studio";
  return resolveSiteEntry(window.location.hash, SITE_DEMO);
}

export default function App() {
  const [entry, setEntry] = useState<SiteEntry>(initialEntry);

  useEffect(() => {
    document.documentElement.dataset.siteMode = SITE_DEMO ? "demo" : "full";
    if (!SITE_DEMO) return;
    const onHash = () => setEntry(resolveSiteEntry(window.location.hash, true));
    window.addEventListener("hashchange", onHash);
    onHash();
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (entry === "landing") return <SiteLanding />;

  return (
    <Suspense
      fallback={
        <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
          <PanelLoading label="正在准备演奏台…" minHeight={320} />
        </div>
      }
    >
      <Workbench />
    </Suspense>
  );
}
