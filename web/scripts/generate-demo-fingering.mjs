import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const api = process.env.SCORE_API_URL || "http://127.0.0.1:8080";
const server = await createServer({
  root: WEB_ROOT,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const { jasmineScore } = await server.ssrLoadModule("/src/score/jasmine.ts");
  const score = jasmineScore();
  const fingering = {};
  for (const instrument of ["guitar", "piano"]) {
    const response = await fetch(`${api}/api/fingering`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ score, instrument }),
    });
    if (!response.ok) throw new Error(`fingering ${instrument} failed: ${response.status} ${await response.text()}`);
    fingering[instrument] = (await response.json()).fingering;
  }
  const output = path.join(WEB_ROOT, "src", "score", "jasmineFingering.json");
  await writeFile(output, JSON.stringify({ source: "Rust /api/fingering on built-in Jasmine score", fingering }, null, 2));
  console.log(output);
} finally {
  await server.close();
}
