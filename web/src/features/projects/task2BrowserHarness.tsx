import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import Workbench, { type WorkbenchRuntime, type WorkbenchStateSnapshot } from "../../Workbench";
import { createProjectDb, type ProjectDb } from "../../lib/projectDb";
import { LEGACY_MIGRATION_KEY, serializeSavedProject } from "../../lib/projectStorage";
import { observeCleanupSettlement, type CleanupSettlement } from "./harnessSettlement";
import type { ScoreResponse } from "../../lib/api";
import type { BeatInfo, ElementFingering, MusicalScore, ScoreElement } from "../../types";
import "../../styles.css";

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function settleEffects(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

async function waitFor(check: () => boolean | Promise<boolean>, timeout = 5000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return;
    await delay(25);
  }
  throw new Error(`waitFor timeout after ${timeout}ms`);
}

function element(midi: number, noteType = "quarter"): ScoreElement {
  return {
    pitches: [midi], duration_divisions: 12, note_type: noteType, dots: 0,
    is_rest: false, tie_start: false, tie_stop: false, chord: false, tuplet: null,
  };
}

function scoreOf(midi: number, name: string): MusicalScore {
  return {
    divisions: 12,
    key_fifths: 0,
    meter_source: "user",
    time_sig: { beats: 4, beat_type: 4 },
    parts: [{ id: "P1", name, measures: [{ number: 1, elements: [element(midi), element(midi + 1), element(midi + 2), element(midi + 3)] }] }],
  };
}

function beatOf(bpm: number, beatsPerBar = 4): BeatInfo {
  const beats = Array.from({ length: 8 }, (_, index) => index * 60 / bpm);
  return { beats, downbeats: beats.filter((_, index) => index % beatsPerBar === 0), bpm, beats_per_bar: beatsPerBar };
}

function fingeringOf(midi: number): ElementFingering[][] {
  return [[{ notes: [{ midi, string: 1, fret: midi === 72 ? 9 : midi === 62 ? 2 : 5, finger: midi === 72 ? 4 : 1 }] }]];
}

function responseOf(midi: number, name: string, bpm: number): ScoreResponse {
  return { score: scoreOf(midi, name), beat: beatOf(bpm), fingering: fingeringOf(midi), musicxml: null };
}

function legacyRaw(title: string, midi = 60): string {
  return serializeSavedProject({
    score: scoreOf(midi, title),
    beat: beatOf(120),
    fingering: [],
    instrument: "guitar",
    peaks: [],
    duration: 0,
  });
}

function wavFile(): File {
  const rate = 8000;
  const samples = rate / 20;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, "RIFF"); view.setUint32(4, 36 + samples * 2, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, "data"); view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.round(Math.sin(i / 8) * 2000), true);
  return new File([buffer], "task2-temporary.wav", { type: "audio/wav" });
}

function clickButton(label: string): void {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === label && !item.disabled);
  if (!button) throw new Error(`button not found: ${label}`);
  button.click();
}

function clickAria(label: string): void {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!button || button.disabled) throw new Error(`button not found or disabled: ${label}`);
  button.click();
}

function setInput(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function headerState() {
  const title = document.querySelector("h1 > span:last-child")?.textContent ?? "";
  return { title, saved: title.includes("已保存"), unsaved: title.includes("未保存") };
}

function toolbarState() {
  const text = document.querySelector(".transport-toolbar")?.textContent ?? "";
  return {
    bpm: text.match(/BPM\s*(\d+)/)?.[1] ?? null,
    status: text.includes("✓ 已解析") ? "ready" : text.includes("! 处理失败") ? "error" : text.includes("解析中") ? "loading" : "idle",
    error: document.querySelector(".transport-toolbar [role=alert]")?.textContent ?? "",
  };
}

function scoreCardState() {
  const card = [...document.querySelectorAll<HTMLElement>(".card")].find((item) =>
    item.textContent?.includes("已加载谱面") || item.textContent?.includes("示例（上传音频后替换）"),
  );
  return {
    present: Boolean(card),
    text: card?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    activeTab: card?.querySelector(".seg-btn.on-grad")?.textContent?.trim() ?? "",
    notes: [...(card?.querySelectorAll<SVGGElement>("svg g") ?? [])]
      .filter((group) => group.querySelector(':scope > rect[fill="transparent"]'))
      .map((group) => group.textContent?.trim() ?? ""),
  };
}

function fileInputState() {
  const input = document.querySelector<HTMLInputElement>("#audio-file");
  return {
    present: Boolean(input),
    fileCount: input?.files?.length ?? 0,
    fileName: input?.files?.[0]?.name ?? "",
    fileSize: input?.files?.[0]?.size ?? 0,
    lastModified: input?.files?.[0]?.lastModified ?? 0,
  };
}

function fileInputIsEmpty() {
  const input = document.querySelector<HTMLInputElement>("#audio-file");
  return Boolean(input)
    && input?.files?.length === 0
    && fileInputState().fileName === ""
    && fileInputState().fileSize === 0
    && fileInputState().lastModified === 0;
}

function protectedVisibleState() {
  return {
    header: headerState(),
    toolbar: toolbarState(),
    score: scoreCardState(),
    selectedNote: selectedNoteText(),
    fileInput: fileInputState(),
    hash: location.hash,
  };
}

function projectsErrorState(): string {
  return document.querySelector(".projects-view .projects-error")?.textContent ?? "";
}

function runtimeState(ctx: HarnessContext): WorkbenchStateSnapshot {
  if (!ctx.controls.liveState) throw new Error("live Workbench state probe missing");
  return structuredClone(ctx.controls.liveState);
}

function firstProjectMidi(project: WorkbenchStateSnapshot["project"]): number | null {
  const event = project?.tracks[0]?.events[0];
  return event?.type === "note" ? event.midi : null;
}

function protectedState(ctx: HarnessContext) {
  return { runtime: runtimeState(ctx), visible: protectedVisibleState() };
}

function protectedStateChecks(before: ReturnType<typeof protectedState>, after: ReturnType<typeof protectedState>) {
  const sameRuntime = (key: keyof WorkbenchStateSnapshot) => JSON.stringify(before.runtime[key]) === JSON.stringify(after.runtime[key]);
  const sameVisible = (key: keyof ReturnType<typeof protectedVisibleState>) => JSON.stringify(before.visible[key]) === JSON.stringify(after.visible[key]);
  return {
    liveProjectIdUnchanged: before.runtime.project?.id === after.runtime.project?.id,
    liveProjectContentUnchanged: sameRuntime("project"),
    scoreUnchanged: sameRuntime("score"),
    beatUnchanged: sameRuntime("beat"),
    fingeringUnchanged: sameRuntime("fingering"),
    historyUnchanged: sameRuntime("history"),
    futureUnchanged: sameRuntime("future"),
    editedKeysUnchanged: sameRuntime("editedKeys"),
    selectionUnchanged: sameRuntime("selection"),
    fileMetadataUnchanged: sameRuntime("file"),
    statusUnchanged: sameRuntime("status"),
    errorUnchanged: sameRuntime("errorMsg"),
    projectsErrorUnchanged: sameRuntime("projectsError"),
    saveStateUnchanged: sameRuntime("saveState"),
    headerUnchanged: sameVisible("header"),
    toolbarUnchanged: sameVisible("toolbar"),
    visibleScoreUnchanged: sameVisible("score"),
    visibleSelectionUnchanged: sameVisible("selectedNote"),
    visibleFileUnchanged: sameVisible("fileInput"),
    hashUnchanged: sameVisible("hash"),
    allProtectedVisibleStateUnchanged: JSON.stringify(before.visible) === JSON.stringify(after.visible),
  };
}

function savedProjectContentChecks(before: ReturnType<typeof protectedState>, after: ReturnType<typeof protectedState>) {
  const checks = protectedStateChecks(before, after);
  const keys = [
    "liveProjectIdUnchanged", "liveProjectContentUnchanged", "scoreUnchanged", "beatUnchanged",
    "fingeringUnchanged", "historyUnchanged", "futureUnchanged", "editedKeysUnchanged",
    "selectionUnchanged", "fileMetadataUnchanged", "statusUnchanged", "errorUnchanged",
    "projectsErrorUnchanged", "toolbarUnchanged", "visibleScoreUnchanged",
    "visibleSelectionUnchanged", "visibleFileUnchanged", "hashUnchanged",
  ] as const;
  return Object.fromEntries(keys.map((key) => [key, checks[key]]));
}

async function waitForEditedCurrentA(ctx: HarnessContext): Promise<void> {
  await waitFor(() => {
    const state = runtimeState(ctx);
    return firstProjectMidi(state.project) === 61
      && state.fingering?.[0]?.[0]?.notes?.[0]?.midi === 61
      && state.history.length === 1
      && state.future.length === 0
      && state.editedKeys.length === 1
      && state.selection?.p === 0 && state.selection?.m === 0 && state.selection?.e === 0;
  });
  await settleEffects();
}

function firstNoteGroup(): SVGGElement | null {
  return [...document.querySelectorAll<SVGGElement>(".card svg g")].find((group) => group.querySelector(':scope > rect[fill="transparent"]')) ?? null;
}

function selectedNoteText(): string {
  return [...document.querySelectorAll<HTMLElement>(".panel")].map((panel) => panel.textContent ?? "").find((text) => text.includes("MIDI ")) ?? "";
}

async function openScore(): Promise<void> {
  clickButton("乐谱编辑");
  await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>("button")].some((button) => button.textContent?.trim() === "简谱"));
}

async function selectFirstNote(): Promise<void> {
  const jianpu = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "简谱");
  if (!jianpu) throw new Error("jianpu button missing");
  jianpu.click();
  await waitFor(() => Boolean(firstNoteGroup()));
  const group = firstNoteGroup();
  if (!group) throw new Error("note group missing after jianpu activation");
  group.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await waitFor(() => selectedNoteText().includes("MIDI "));
}

async function startUpload(ctx: HarnessContext): Promise<Deferred<ScoreResponse>> {
  const pending = deferred<ScoreResponse>();
  ctx.controls.scoreQueue.push(pending);
  const input = document.querySelector<HTMLInputElement>("#audio-file");
  if (!input) throw new Error("audio input missing");
  const transfer = new DataTransfer();
  transfer.items.add(wavFile());
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return pending;
}

async function openProjects(): Promise<void> {
  clickButton("我的作品");
  await waitFor(() => Boolean(document.querySelector(".projects-view")) && !document.querySelector('.projects-view .projects-state[role="status"]'));
}

async function loadProject(title: string): Promise<void> {
  clickAria(`打开作品 ${title}`);
}

async function deleteProject(title: string): Promise<void> {
  clickAria(`删除作品 ${title}`);
  await waitFor(() => {
    const confirm = document.querySelector<HTMLButtonElement>(`button[aria-label="确认删除作品 ${title}"]`);
    return Boolean(confirm && !confirm.disabled);
  });
  clickAria(`确认删除作品 ${title}`);
}

async function saveCurrent(): Promise<void> {
  clickButton("保存");
}

interface HarnessControls {
  listGate?: Deferred<never[]>;
  initialListGate?: Deferred<never[]>;
  refreshListGate?: Deferred<never[]>;
  listQueue?: Array<Deferred<never[]>>;
  loadGate?: Deferred<import("../../lib/musicIr").MusicProject | null>;
  loadGateId?: string;
  pendingProject?: import("../../lib/musicIr").MusicProject;
  removeGate?: Deferred<void>;
  removeGateId?: string;
  removeCount: number;
  removeReleaseCount: number;
  loadReleaseCount: number;
  loadGateStartCount: number;
  listSettledCount: number;
  scoreQueue: Array<Deferred<ScoreResponse>>;
  scoreCalls: Array<{ name: string; size: number; lastModified: number; instrument: string; beatsPerBar?: number }>;
  postGate?: Deferred<void>;
  remoteStartedCount: number;
  listCount: number;
  loadCount: number;
  scoreCount: number;
  commitCount: number;
  liveState: WorkbenchStateSnapshot | null;
  liveStateRevision: number;
  saveStates: Array<WorkbenchStateSnapshot["saveState"]>;
  repositorySaveState: WorkbenchStateSnapshot["saveState"] | null;
  synchronousEditStates: Partial<Record<"hash" | "undo" | "redo", WorkbenchStateSnapshot["saveState"]>>;
}

interface HarnessContext {
  scenario: string;
  dbName: string;
  db: ProjectDb;
  controls: HarnessControls;
  raw: string | null;
  result: Record<string, unknown> | null;
}

declare global {
  interface Window {
    __TASK2_RESULTS__?: Record<string, unknown>;
    __TASK2_CONTEXT__?: HarnessContext;
    __TASK2_BPM_READY__?: boolean;
    __TASK2_BPM_CLEANED__?: boolean;
    __TASK2_BPM_SAMPLE_COUNT__?: number;
    __TASK2_FINISH_BPM__?: () => Promise<void>;
    __TASK2_CLEANED__?: boolean;
    __TASK2_CLEANUP_ERROR__?: string;
    __TASK2_STAGE__?: string;
  }
}

function Harness({ runtime, scenario }: { runtime: WorkbenchRuntime; scenario: string }) {
  const stableRuntime = useMemo(() => runtime, [runtime]);
  return <><Workbench runtime={stableRuntime} /><pre id="task2-results" data-scenario={scenario} style={{ position: "fixed", right: 8, top: 8, zIndex: 100, maxWidth: 480, maxHeight: 180, overflow: "auto", background: "white", border: "1px solid #333", fontSize: 11 }} /></>;
}

function finish(scenario: string, pass: boolean, checks: Record<string, unknown>, details: Record<string, unknown> = {}): void {
  const result = { scenario, pass, checks, details, measuredAt: new Date().toISOString() };
  window.__TASK2_RESULTS__ = result;
  if (window.__TASK2_CONTEXT__) window.__TASK2_CONTEXT__.result = result;
  const pre = document.querySelector("#task2-results");
  if (pre) pre.textContent = JSON.stringify(result, null, 2);
}

async function dbSnapshot(db: ProjectDb) {
  const list = await db.list();
  return Promise.all(list.map(async (item) => ({ summary: item, project: await db.load(item.id) })));
}

interface R1StageResult {
  stage: string;
  pass: boolean;
  checks: Record<string, unknown>;
}

function readR1Partial(): { pass: boolean; checks: Record<string, unknown>; stages: R1StageResult[] } {
  try {
    const value = JSON.parse(sessionStorage.getItem("task2-r1-partial") ?? "null") as {
      pass?: unknown;
      checks?: Record<string, unknown>;
      details?: { stages?: R1StageResult[] };
    } | null;
    return {
      pass: value?.pass === true,
      checks: value?.checks && typeof value.checks === "object" ? value.checks : {},
      stages: Array.isArray(value?.details?.stages) ? value.details.stages : [],
    };
  } catch {
    return { pass: false, checks: {}, stages: [] };
  }
}

async function runR1(ctx: HarnessContext): Promise<void> {
  const stage = sessionStorage.getItem("task2-r1-stage") ?? "commit";
  const partial = readR1Partial();
  const priorPassed = stage === "commit" || partial.pass;
  window.__TASK2_CONTEXT__ = ctx;
  const finishStage = (stagePass: boolean, checks: Record<string, unknown>, details: Record<string, unknown> = {}) => {
    const stageResult = { stage, pass: stagePass, checks };
    const stages = [...partial.stages, stageResult];
    finish("r1-atomic-migration", priorPassed && stagePass, {
      ...partial.checks,
      priorStagePassed: priorPassed,
      ...checks,
    }, { ...details, stage, stages });
    sessionStorage.setItem("task2-r1-partial", JSON.stringify(window.__TASK2_RESULTS__));
  };
  if (stage === "commit") {
    await waitFor(() => ctx.controls.remoteStartedCount === 1);
    const projects = await dbSnapshot(ctx.db);
    const marker = await ctx.db.readMigrationMarker(LEGACY_MIGRATION_KEY);
    const raw = localStorage.getItem("sw-project");
    const pass = projects.length === 1 && marker !== null && raw === ctx.raw;
    finishStage(pass, { projectsBeforeRemoteRelease: projects.length, markerPresent: marker !== null, rawUnchanged: raw === ctx.raw }, { projects, marker });
    sessionStorage.setItem("task2-r1-stage", "delete");
    await delay(100);
    location.reload();
    return;
  }
  if (stage === "delete") {
    await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
    if (!partial.pass) {
      finishStage(false, { deletionSkipped: true }, { projects: await dbSnapshot(ctx.db) });
      sessionStorage.setItem("task2-r1-stage", "verify");
      await delay(100);
      location.reload();
      return;
    }
    await openProjects();
    await waitFor(() => Boolean(document.querySelector(".projects-list")));
    await deleteProject("Legacy R1");
    const deletedAfterReload = await ctx.db.load("legacy-sw-project") === null;
    const rawStillUnchanged = localStorage.getItem("sw-project") === ctx.raw;
    finishStage(deletedAfterReload && rawStillUnchanged, { deletedAfterReload, rawStillUnchanged }, { projects: await dbSnapshot(ctx.db) });
    sessionStorage.setItem("task2-r1-stage", "verify");
    await delay(100);
    location.reload();
    return;
  }
  await openProjects();
  const projects = await dbSnapshot(ctx.db);
  const marker = await ctx.db.readMigrationMarker(LEGACY_MIGRATION_KEY);
  const raw = localStorage.getItem("sw-project");
  const notRestored = !headerState().title.includes("Legacy R1");
  const pass = projects.length === 0 && marker !== null && raw === ctx.raw && notRestored;
  finishStage(pass, { projectsAfterSecondReload: projects.length, markerAfterSecondReload: marker !== null, rawUnchanged: raw === ctx.raw, notRestored }, { projects, marker, header: headerState() });
}

async function dirtyCurrentScore(ctx: HarnessContext): Promise<void> {
  window.__TASK2_STAGE__ = "dirty-open-score";
  await openScore();
  window.__TASK2_STAGE__ = "dirty-select-note";
  await selectFirstNote();
  const shift = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "♯ +1");
  if (!shift) throw new Error("shift button missing");
  window.__TASK2_STAGE__ = "dirty-shift-note";
  shift.click();
  await waitFor(() => selectedNoteText().includes("MIDI 61"));
  window.__TASK2_STAGE__ = "dirty-return-workspace";
  clickButton("工作台");
  await waitFor(() => {
    const state = runtimeState(ctx);
    return headerState().unsaved
      && firstProjectMidi(state.project) === 61
      && state.fingering?.[0]?.[0]?.notes?.[0]?.midi === 61;
  });
}

async function releasePendingProject(ctx: HarnessContext): Promise<void> {
  const pending = ctx.controls.pendingProject;
  if (!pending || !ctx.controls.loadGate) throw new Error("real pending project gate missing");
  ctx.controls.loadGate.resolve(pending);
  ctx.controls.loadReleaseCount += 1;
}

async function runR2Delete(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  await waitFor(() => Boolean(document.querySelector(".projects-list")));
  await loadProject("Current A");
  await waitFor(() => headerState().title.includes("Current A"));
  const persistedABefore = await ctx.db.load("A");
  await dirtyCurrentScore(ctx);
  await waitFor(() => ctx.controls.liveState !== null);
  const dirtyBeforeLoad = headerState();
  await openProjects();
  await delay(50);
  const beforeStaleRelease = protectedState(ctx);
  await loadProject("Pending B");
  await waitFor(() => ctx.controls.loadCount >= 2);
  await deleteProject("Pending B");
  await delay(50);
  const projectsErrorBeforeRelease = projectsErrorState();
  await releasePendingProject(ctx);
  await waitFor(async () => (await ctx.db.load("B")) === null);
  await delay(150);
  const projectsErrorAfterRelease = projectsErrorState();
  const projectsErrorUnchanged = projectsErrorBeforeRelease === projectsErrorAfterRelease;
  await delay(50);
  const afterStaleRelease = protectedState(ctx);
  const stateChecks = protectedStateChecks(beforeStaleRelease, afterStaleRelease);
  const projects = await dbSnapshot(ctx.db);
  const persistedAAfter = await ctx.db.load("A");
  const header = headerState();
  const persistedAUnchanged = JSON.stringify(persistedABefore) === JSON.stringify(persistedAAfter);
  const pass = ctx.controls.loadReleaseCount === 1
    && projectsErrorUnchanged
    && Object.values(stateChecks).every(Boolean)
    && !header.title.includes("Pending B")
    && header.title.includes("Current A")
    && header.unsaved
    && projects.every((item) => item.summary.id !== "B")
    && persistedAUnchanged;
  finish("r2-delete-pending-load", pass, {
    realPendingProjectReleased: ctx.controls.loadReleaseCount === 1,
    pendingProjectRestored: header.title.includes("Pending B"),
    currentProjectRetained: header.title.includes("Current A"),
    currentProjectUnsaved: header.unsaved,
    persistedAUnchanged,
    finalProjectIds: projects.map((item) => item.summary.id),
    ...stateChecks,
  }, { dirtyBeforeLoad, projectsErrorBeforeRelease, projectsErrorAfterRelease, beforeStaleRelease, afterStaleRelease, header, projects });
}

async function runR2Hash(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  await waitFor(() => Boolean(document.querySelector(".projects-list")));
  await loadProject("Current A");
  await waitFor(() => headerState().title.includes("Current A"));
  await dirtyCurrentScore(ctx);
  const dirtyBeforeLoad = headerState();
  await openProjects();
  await loadProject("Pending B");
  await waitFor(() => ctx.controls.loadCount >= 2);
  location.hash = "#studio?instrument=piano&view=projects";
  await delay(80);
  await releasePendingProject(ctx);
  await delay(150);
  const backButton = [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === "返回工作台" && !item.disabled);
  if (backButton) backButton.click();
  await waitFor(() => Boolean(document.querySelector(".project-summary-grid")) || headerState().title.includes("Pending B"));
  const summary = document.querySelector(".project-summary-grid")?.textContent ?? "";
  const header = headerState();
  const pendingStillStored = await ctx.db.load("B") !== null;
  const pass = ctx.controls.loadReleaseCount === 1
    && summary.includes("钢琴")
    && !header.title.includes("Pending B")
    && header.title.includes("Current A")
    && header.unsaved
    && pendingStillStored;
  finish("r2-hash-instrument", pass, {
    realPendingProjectReleased: ctx.controls.loadReleaseCount === 1,
    instrument: summary.includes("钢琴") ? "piano" : summary.includes("吉他") ? "guitar" : "unknown",
    pendingProjectRestored: header.title.includes("Pending B"),
    pendingStillStored,
    currentProjectRetained: header.title.includes("Current A"),
    currentProjectUnsaved: header.unsaved,
  }, { dirtyBeforeLoad, header, summary });
}

async function runQ1DeleteStaleFailure(ctx: HarnessContext): Promise<void> {
  window.__TASK2_STAGE__ = "q1-open-initial";
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  window.__TASK2_STAGE__ = "q1-load-current";
  await loadProject("Current A");
  await waitFor(() => headerState().title.includes("Current A"));
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  window.__TASK2_STAGE__ = "q1-open-delete";
  await openProjects();
  await deleteProject("Pending B");
  await waitFor(() => ctx.controls.removeCount === 1);
  const pendingDeleteButton = document.querySelector<HTMLButtonElement>('button[aria-label="删除作品 Pending B"]');
  const deleteIndicatorObserved = Boolean(pendingDeleteButton?.disabled);
  window.__TASK2_STAGE__ = "q1-return-workspace";
  clickButton("返回工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  const listCountBeforeRefresh = ctx.controls.listCount;
  window.__TASK2_STAGE__ = "q1-open-refresh";
  clickButton("我的作品");
  await waitFor(() => Boolean(document.querySelector('.projects-view .projects-state[role="status"]')));
  await settleEffects();
  const errorBeforeRelease = projectsErrorState();
  window.__TASK2_STAGE__ = "q1-release-delete";
  ctx.controls.removeGate?.reject(new Error("stale delete failure"));
  await waitFor(() => ctx.controls.removeReleaseCount === 1);
  await waitFor(() => !document.querySelector('.projects-view .projects-state[role="status"]'));
  const errorAfterRelease = projectsErrorState();
  const pendingStillStored = await ctx.db.load("B") !== null;
  const deleteButton = document.querySelector<HTMLButtonElement>('button[aria-label="删除作品 Pending B"]');
  const pass = deleteIndicatorObserved && errorBeforeRelease === "" && errorAfterRelease === ""
    && pendingStillStored && runtimeState(ctx).project?.id === "A"
    && Boolean(deleteButton && !deleteButton.disabled);
  finish("q1-delete-stale-failure", pass, {
    newerRefreshStarted: ctx.controls.listCount > listCountBeforeRefresh,
    staleDeleteReleased: ctx.controls.removeReleaseCount === 1,
    staleErrorSuppressed: errorAfterRelease === "",
    pendingStillStored,
    currentProjectRetained: runtimeState(ctx).project?.id === "A",
    deleteIndicatorObserved,
    deleteIndicatorCleared: Boolean(deleteButton && !deleteButton.disabled),
  }, { errorBeforeRelease, errorAfterRelease, pendingDeleteButtonDisabled: pendingDeleteButton?.disabled ?? null, projects: await dbSnapshot(ctx.db) });
}

async function runQ2InitializationLoadingOwnership(ctx: HarnessContext): Promise<void> {
  const initialList = ctx.controls.initialListGate;
  const refreshList = ctx.controls.refreshListGate;
  if (!initialList || !refreshList) throw new Error("initialization list gates missing");
  window.__TASK2_STAGE__ = "q2-await-initial-list";
  await waitFor(() => ctx.controls.listCount === 1);
  window.__TASK2_STAGE__ = "q2-load-demo";
  clickButton("♪ 茉莉花");
  await waitFor(() => headerState().title.includes("茉莉花") && scoreCardState().present);
  window.__TASK2_STAGE__ = "q2-open-refresh";
  clickButton("我的作品");
  await waitFor(() => Boolean(document.querySelector(".projects-view")));
  await settleEffects();
  window.__TASK2_STAGE__ = "q2-release-initial";
  initialList.resolve([]);
  await waitFor(() => ctx.controls.listCount === 2);
  await settleEffects();
  const loadingText = document.querySelector('.projects-view .projects-state[role="status"]')?.textContent ?? "";
  const emptyText = document.querySelector(".projects-view .projects-state")?.textContent ?? "";
  const newerRefreshOwnsLoading = loadingText.includes("正在读取本地作品");
  const prematureEmptyState = emptyText.includes("还没有保存的作品");
  refreshList.resolve([]);
  await waitFor(() => !document.querySelector('.projects-view .projects-state[role="status"]'));
  const pass = newerRefreshOwnsLoading && !prematureEmptyState && ctx.controls.listCount === 2;
  finish("q2-init-loading-ownership", pass, {
    initializationListStarted: ctx.controls.listCount >= 1,
    newerRefreshStarted: ctx.controls.listCount === 2,
    newerRefreshOwnsLoading,
    prematureEmptyState,
  }, { loadingText, emptyText, listCount: ctx.controls.listCount });
}

async function runQ3BlockedCleanup(ctx: HarnessContext): Promise<void> {
  const blocker = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(ctx.dbName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("blocker open failed"));
  });
  delete window.__TASK2_CLEANUP_ERROR__;
  const firstCleanup = cleanup();
  const firstCleanupOutcome = await observeCleanupSettlement(firstCleanup, 1500);
  blocker.close();
  let finalCleanupOutcome: CleanupSettlement = firstCleanupOutcome;
  if (firstCleanupOutcome.settled) {
    if (firstCleanupOutcome.error) finalCleanupOutcome = await observeCleanupSettlement(cleanup(), 1500);
  } else {
    finalCleanupOutcome = await observeCleanupSettlement(firstCleanup, 1500);
  }
  await delay(50);
  const cleaned = window.__TASK2_CLEANED__ === true && window.__TASK2_CLEANUP_ERROR__ === undefined;
  const pass = firstCleanupOutcome.settled && firstCleanupOutcome.error.includes("IndexedDB cleanup blocked")
    && finalCleanupOutcome.settled && finalCleanupOutcome.error === "" && cleaned;
  finish("q3-cleanup-blocked", pass, {
    blockedPromiseRejected: firstCleanupOutcome.settled && firstCleanupOutcome.error.includes("IndexedDB cleanup blocked"),
    firstCleanupOutcome,
    finalCleanupOutcome,
    cleaned,
    cleanupError: window.__TASK2_CLEANUP_ERROR__ ?? null,
  }, { dbName: ctx.dbName });
}

async function runR3UploadDemo(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  const initial = await startUpload(ctx);
  await waitFor(() => ctx.controls.scoreCount === 1);
  initial.resolve(responseOf(60, "Upload Base", 120));
  await waitFor(() => runtimeState(ctx).file !== null && toolbarState().status === "ready");
  const upload = await startUpload(ctx);
  await waitFor(() => ctx.controls.scoreCount === 2);
  const fileBeforeDemo = runtimeState(ctx).file;
  const filePresentBeforeDemo = fileBeforeDemo !== null;
  clickButton("♪ 茉莉花");
  await waitFor(() => headerState().title.includes("茉莉花") && scoreCardState().present);
  await saveCurrent();
  await waitFor(async () => (await ctx.db.list()).length === 1 && headerState().saved);
  await openScore();
  await selectFirstNote();
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  const before = await dbSnapshot(ctx.db);
  const beforeStaleRelease = protectedState(ctx);
  const fileClearedBeforeStaleRelease = runtimeState(ctx).file === null && fileInputIsEmpty();
  upload.resolve(responseOf(72, "Stale Upload", 88));
  await delay(150);
  const afterStaleRelease = protectedState(ctx);
  const fileRemainsEmptyAfterStaleRelease = runtimeState(ctx).file === null && fileInputIsEmpty();
  await delay(150);
  const after = await dbSnapshot(ctx.db);
  const afterDemoRelease = protectedState(ctx);
  const fileRemainsEmptyAfterDemoRelease = runtimeState(ctx).file === null && fileInputIsEmpty();
  const projectUnchanged = JSON.stringify(before) === JSON.stringify(after);
  const staleStateChecks = protectedStateChecks(beforeStaleRelease, afterStaleRelease);
  const finalStateChecks = protectedStateChecks(beforeStaleRelease, afterDemoRelease);
  const staleVisibleUnchanged = staleStateChecks.allProtectedVisibleStateUnchanged;
  const finalVisibleUnchanged = finalStateChecks.allProtectedVisibleStateUnchanged;
  const staleUploadDidNotSetFile = ctx.controls.scoreCount === 2
    && ctx.controls.scoreCalls.length === 2
    && ctx.controls.scoreCalls.every((call) => call?.name === "audio.wav");
  const pass = filePresentBeforeDemo
    && projectUnchanged
    && fileClearedBeforeStaleRelease
    && fileRemainsEmptyAfterStaleRelease
    && fileRemainsEmptyAfterDemoRelease
    && Object.values(staleStateChecks).every(Boolean)
    && Object.values(finalStateChecks).every(Boolean)
    && staleUploadDidNotSetFile
    && toolbarState().status === "ready" && !toolbarState().error;
  finish("r3-upload-demo", pass, {
    filePresentBeforeDemo,
    projectUnchanged,
    fileClearedBeforeStaleRelease,
    fileRemainsEmptyAfterStaleRelease,
    fileRemainsEmptyAfterDemoRelease,
    staleVisibleUnchanged,
    finalVisibleUnchanged,
    staleUploadDidNotSetFile,
    scoreCalls: ctx.controls.scoreCalls,
    status: toolbarState().status,
    error: toolbarState().error,
    ...staleStateChecks,
  }, { fileBeforeDemo, fileInputBeforeDemo: fileInputState(), before, after, beforeStaleRelease, afterStaleRelease, afterDemoRelease, staleStateChecks, finalStateChecks });
}

async function establishUpload(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  const upload = await startUpload(ctx);
  await waitFor(() => ctx.controls.scoreCount === 1);
  upload.resolve(responseOf(60, "Upload Base", 120));
  await waitFor(() => headerState().title.includes("Upload Base") && toolbarState().status === "ready");
}

async function startRefetch(ctx: HarnessContext, beatsPerBar: number): Promise<Deferred<ScoreResponse>> {
  const pending = deferred<ScoreResponse>();
  ctx.controls.scoreQueue.push(pending);
  setInput(document.querySelector<HTMLInputElement>("#beats-per-bar")!, String(beatsPerBar));
  await waitFor(() => ctx.controls.scoreQueue.length === 0 || ctx.controls.scoreQueue[0] !== pending);
  return pending;
}

async function runR3Edit(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  const pending = await startRefetch(ctx, 3);
  await openScore();
  await selectFirstNote();
  const before = selectedNoteText();
  const shift = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "♯ +1");
  if (!shift) throw new Error("shift button missing");
  shift.click();
  await waitFor(() => selectedNoteText().includes("MIDI 61"));
  const edited = selectedNoteText();
  pending.resolve(responseOf(72, "Stale Refetch", 88));
  await delay(200);
  const after = selectedNoteText();
  const pass = before.includes("MIDI 60") && edited.includes("MIDI 61") && after.includes("MIDI 61") && headerState().title.includes("Upload Base");
  finish("r3-refetch-edit", pass, { before, edited, after, editRetained: after.includes("MIDI 61"), identityRetained: headerState().title.includes("Upload Base") }, { header: headerState(), toolbar: toolbarState() });
}

async function runR3Order(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  const older = await startRefetch(ctx, 3);
  const latest = await startRefetch(ctx, 4);
  latest.resolve(responseOf(72, "Upload Base", 130));
  await waitFor(() => toolbarState().bpm === "130");
  await openScore();
  await selectFirstNote();
  const latestNote = selectedNoteText();
  older.resolve(responseOf(62, "Upload Base", 110));
  await delay(250);
  const finalNote = selectedNoteText();
  const pass = latestNote.includes("MIDI 72") && latestNote.includes("9品") && finalNote.includes("MIDI 72") && toolbarState().bpm === "130";
  const staleFailure = deferred<ScoreResponse>();
  const latestFailure = deferred<ScoreResponse>();
  ctx.controls.scoreQueue.push(staleFailure, latestFailure);
  setInput(document.querySelector<HTMLInputElement>("#beats-per-bar")!, "5");
  await delay(30);
  setInput(document.querySelector<HTMLInputElement>("#beats-per-bar")!, "6");
  await waitFor(() => ctx.controls.scoreQueue.length === 0);
  staleFailure.reject(new Error("stale failure"));
  await delay(80);
  const staleSilent = !toolbarState().error;
  latestFailure.reject(new Error("latest failure visible"));
  await waitFor(() => toolbarState().error.includes("latest failure visible"));
  finish("r3-refetch-order-and-errors", pass && staleSilent, { latestScore: latestNote, finalScore: finalNote, latestBpm: toolbarState().bpm, staleFailureSilent: staleSilent, latestFailureVisible: toolbarState().error }, { toolbar: toolbarState() });
}

async function runR3NullableBeat(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  const nonNull = await startRefetch(ctx, 3);
  nonNull.resolve(responseOf(64, "Upload Base", 132));
  await waitFor(() => runtimeState(ctx).project?.tempoMap[0]?.bpm === 132 && firstProjectMidi(runtimeState(ctx).project) === 64);
  const synchronizedTempo = runtimeState(ctx).project?.tempoMap[0]?.bpm ?? null;

  const nullable = deferred<ScoreResponse>();
  ctx.controls.scoreQueue.push(nullable);
  setInput(document.querySelector<HTMLInputElement>("#beats-per-bar")!, "5");
  await waitFor(() => ctx.controls.scoreQueue.length === 0 || ctx.controls.scoreQueue[0] !== nullable);
  nullable.resolve({ score: scoreOf(65, "Upload Base"), beat: null, fingering: fingeringOf(65), musicxml: null });
  await waitFor(() => firstProjectMidi(runtimeState(ctx).project) === 65 && runtimeState(ctx).beat === null);
  const liveTempo = runtimeState(ctx).project?.tempoMap[0]?.bpm ?? null;
  await saveCurrent();
  await waitFor(() => headerState().saved);
  const persisted = await ctx.db.load(runtimeState(ctx).project!.id);
  const persistedTempo = persisted?.tempoMap[0]?.bpm ?? null;
  const pass = synchronizedTempo === 132 && liveTempo === 132 && persistedTempo === 132;
  finish("r3-nullable-beat-tempo", pass, {
    nonNullBeatSynchronizedTempo: synchronizedTempo === 132,
    projectTempoRetained: liveTempo === 132,
    persistedTempoRetained: persistedTempo === 132,
    nullBeatObserved: runtimeState(ctx).beat === null,
    scoreUpdated: firstProjectMidi(runtimeState(ctx).project) === 65,
  }, { synchronizedTempo, liveTempo, persistedTempo, header: headerState(), toolbar: toolbarState(), persisted });
}

async function runR3UploadLoad(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  const upload = await startUpload(ctx);
  await waitFor(() => ctx.controls.scoreCount === 1);
  await openProjects();
  await loadProject("Load Target");
  await waitFor(() => ctx.controls.loadCount === 1);
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await waitFor(() => scoreCardState().present);
  await delay(50);
  const beforeStaleRelease = protectedState(ctx);
  upload.resolve(responseOf(72, "Stale Upload", 88));
  await delay(20);
  const afterStaleRelease20 = protectedState(ctx);
  await delay(130);
  const afterStaleRelease150 = protectedState(ctx);
  const staleChecks20 = protectedStateChecks(beforeStaleRelease, afterStaleRelease20);
  const staleChecks150 = protectedStateChecks(beforeStaleRelease, afterStaleRelease150);
  const staleWon = headerState().title.includes("Stale Upload")
    || toolbarState().bpm === "88"
    || !Object.values(staleChecks150).every(Boolean);
  await releasePendingProject(ctx);
  await delay(250);
  const header = headerState();
  const toolbar = toolbarState();
  const target = await ctx.db.load("C");
  const finalState = protectedState(ctx);
  const targetIdentityRestored = finalState.runtime.project?.id === ctx.controls.pendingProject?.id;
  const targetContentRestored = JSON.stringify(finalState.runtime.project) === JSON.stringify(ctx.controls.pendingProject);
  const pass = !staleWon
    && Object.values(staleChecks20).every(Boolean)
    && Object.values(staleChecks150).every(Boolean)
    && header.title.includes("Load Target") && !header.title.includes("Stale Upload")
    && toolbar.bpm === "96" && toolbar.status === "ready" && !toolbar.error
    && ctx.controls.loadReleaseCount === 1 && target?.tempoMap[0]?.bpm === 96
    && targetIdentityRestored && targetContentRestored;
  finish("r3-upload-load", pass, {
    staleUploadWon: staleWon,
    targetRestored: header.title.includes("Load Target"),
    targetIdentityRestored,
    targetContentRestored,
    finalBpm: toolbar.bpm,
    realTargetReleased: ctx.controls.loadReleaseCount === 1,
    targetTempo: target?.tempoMap[0]?.bpm ?? null,
    ...staleChecks150,
  }, { header, toolbar, score: scoreCardState(), target, finalState, beforeStaleRelease, afterStaleRelease20, afterStaleRelease150, staleChecks20, staleChecks150 });
}

async function runR3RefetchLoad(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  const refetch = await startRefetch(ctx, 3);
  await openProjects();
  await loadProject("Load Target");
  await waitFor(() => ctx.controls.loadCount === 1);
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await waitFor(() => scoreCardState().present);
  await delay(50);
  const beforeStaleRelease = protectedState(ctx);
  refetch.resolve(responseOf(72, "Stale Refetch", 88));
  await delay(20);
  const afterStaleRelease20 = protectedState(ctx);
  await delay(130);
  const afterStaleRelease150 = protectedState(ctx);
  const staleChecks20 = protectedStateChecks(beforeStaleRelease, afterStaleRelease20);
  const staleChecks150 = protectedStateChecks(beforeStaleRelease, afterStaleRelease150);
  const staleWon = headerState().title.includes("Stale Refetch")
    || toolbarState().bpm === "88"
    || !Object.values(staleChecks150).every(Boolean);
  await releasePendingProject(ctx);
  await delay(250);
  const header = headerState();
  const toolbar = toolbarState();
  const target = await ctx.db.load("C");
  const finalState = protectedState(ctx);
  const targetIdentityRestored = finalState.runtime.project?.id === ctx.controls.pendingProject?.id;
  const targetContentRestored = JSON.stringify(finalState.runtime.project) === JSON.stringify(ctx.controls.pendingProject);
  const pass = !staleWon
    && Object.values(staleChecks20).every(Boolean)
    && Object.values(staleChecks150).every(Boolean)
    && header.title.includes("Load Target") && !header.title.includes("Stale Refetch")
    && toolbar.bpm === "96" && toolbar.status === "ready" && !toolbar.error
    && ctx.controls.loadReleaseCount === 1 && target?.tempoMap[0]?.bpm === 96
    && targetIdentityRestored && targetContentRestored;
  finish("r3-refetch-load", pass, {
    staleRefetchWon: staleWon,
    targetRestored: header.title.includes("Load Target"),
    targetIdentityRestored,
    targetContentRestored,
    finalBpm: toolbar.bpm,
    realTargetReleased: ctx.controls.loadReleaseCount === 1,
    targetTempo: target?.tempoMap[0]?.bpm ?? null,
    scoreCalls: ctx.controls.scoreCalls,
    ...staleChecks150,
  }, { header, toolbar, score: scoreCardState(), target, finalState, beforeStaleRelease, afterStaleRelease20, afterStaleRelease150, staleChecks20, staleChecks150 });
}

async function runR3TempoPersistence(ctx: HarnessContext): Promise<void> {
  const stage = sessionStorage.getItem("task2-tempo-stage") ?? "save";
  if (stage === "save") {
    await establishUpload(ctx);
    const refetch = await startRefetch(ctx, 3);
    const response = responseOf(72, "Upload Base", 132);
    response.score.time_sig.beats = 3;
    response.score.parts[0].measures[0].elements = response.score.parts[0].measures[0].elements.slice(0, 3);
    if (response.beat) response.beat.beats_per_bar = 3;
    refetch.resolve(response);
    await waitFor(() => toolbarState().bpm === "132");
    await delay(100);
    const identityBeforeEdit = ctx.controls.liveState?.project?.id ?? null;
    await openScore();
    await selectFirstNote();
    const shift = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.trim() === "♯ +1");
    if (!shift) throw new Error("shift button missing");
    shift.click();
    await waitFor(() => selectedNoteText().includes("MIDI 73"));
    clickButton("工作台");
    await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
    await saveCurrent();
    await waitFor(async () => (await ctx.db.list()).length === 1 && headerState().saved);
    const projects = await dbSnapshot(ctx.db);
    const saved = projects[0]?.project;
    const persistedTempo = saved?.tempoMap[0]?.bpm ?? null;
    const persistedEditedMidi = firstProjectMidi(saved) ?? null;
    const liveProjectTempoAfterEdit = runtimeState(ctx).project?.tempoMap[0]?.bpm ?? null;
    const persistedTempoSynchronized = persistedTempo === 132 && liveProjectTempoAfterEdit === 132;
    const persistedEditApplied = persistedEditedMidi === 73;
    const pass = persistedTempoSynchronized && toolbarState().bpm === "132"
      && persistedEditApplied && saved?.id === identityBeforeEdit;
    finish("r3-tempo-persistence", pass, {
      stage: "save",
      visibleTempo: toolbarState().bpm,
      persistedTempo,
      liveProjectTempoAfterEdit,
      persistedTempoSynchronized,
      persistedEditedMidi,
      persistedEditApplied,
      identityRetainedAfterEdit: saved?.id === identityBeforeEdit,
      savedProjectId: saved?.id ?? null,
    }, { projects });
    if (pass) {
      sessionStorage.setItem("task2-tempo-stage", "restore");
      sessionStorage.setItem("task2-tempo-project-id", saved?.id ?? "");
      sessionStorage.setItem("task2-tempo-save-result", JSON.stringify(window.__TASK2_RESULTS__));
      await delay(100);
      location.reload();
    }
    return;
  }
  let priorPassed = false;
  try {
    priorPassed = JSON.parse(sessionStorage.getItem("task2-tempo-save-result") ?? "null")?.pass === true;
  } catch {
    priorPassed = false;
  }
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  await loadProject("Upload Base");
  await waitFor(() => headerState().title.includes("Upload Base"));
  await delay(100);
  const id = sessionStorage.getItem("task2-tempo-project-id") ?? "";
  const persisted = id ? await ctx.db.load(id) : null;
  const header = headerState();
  const toolbar = toolbarState();
  const live = runtimeState(ctx);
  const pass = priorPassed && header.title.includes("Upload Base") && toolbar.bpm === "132"
    && persisted?.tempoMap[0]?.bpm === 132 && firstProjectMidi(persisted) === 73
    && live.project?.id === persisted?.id && JSON.stringify(live.project) === JSON.stringify(persisted);
  finish("r3-tempo-persistence", pass, {
    stage: "restore",
    priorSavePassed: priorPassed,
    restoredVisibleTempo: toolbar.bpm,
    persistedTempo: persisted?.tempoMap[0]?.bpm ?? null,
    persistedEditedMidi: firstProjectMidi(persisted) ?? null,
    restoredProjectExact: JSON.stringify(live.project) === JSON.stringify(persisted),
  }, { header, toolbar, persisted, live });
}

async function runR3TempoEditFailure(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  const identityBefore = runtimeState(ctx).project?.id ?? null;
  const refetch = await startRefetch(ctx, 3);
  refetch.reject(new Error("refetch failed before edit"));
  await waitFor(() => toolbarState().error.includes("refetch failed before edit"));
  let derivationWaitTimedOut = false;
  try {
    await dirtyCurrentScore(ctx);
  } catch (error) {
    derivationWaitTimedOut = error instanceof Error
      && error.message === "waitFor timeout after 5000ms"
      && window.__TASK2_STAGE__ === "dirty-return-workspace";
    if (!derivationWaitTimedOut) throw error;
  }
  await delay(150);
  const live = runtimeState(ctx);
  const editedMidi = firstProjectMidi(live.project) ?? null;
  const editApplied = editedMidi === 61;
  const pass = live.project?.id === identityBefore && editApplied
    && live.beat?.bpm === 120 && toolbarState().bpm === "120"
    && live.saveState.status === "dirty" && headerState().unsaved;
  finish("r3-tempo-edit-failure", pass, {
    identityRetained: live.project?.id === identityBefore,
    derivationWaitTimedOut,
    editedMidi,
    editApplied,
    liveBpm: live.beat?.bpm ?? null,
    saveState: live.saveState,
  }, { header: headerState(), toolbar: toolbarState(), live });
}

async function runR4(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar [role=alert]")?.textContent?.includes("数据格式无效")));
  const projects = await dbSnapshot(ctx.db);
  const marker = await ctx.db.readMigrationMarker(LEGACY_MIGRATION_KEY);
  const raw = localStorage.getItem("sw-project");
  const error = document.querySelector(".transport-toolbar [role=alert]")?.textContent ?? "";
  const pass = projects.length === 0 && marker === null && raw === ctx.raw && error.includes("数据格式无效");
  finish("r4-invalid-legacy", pass, { projects: projects.length, markerPresent: marker !== null, rawUnchanged: raw === ctx.raw, invalidFormatVisible: error.includes("数据格式无效") }, { error, raw });
}

async function runR5(ctx: HarnessContext): Promise<void> {
  let restoreVisibleCount = 0;
  let lastRestore = "";
  const observer = new MutationObserver(() => {
    const header = headerState().title;
    if (header.includes("Legacy Strict") && header.includes("已保存") && header !== lastRestore) {
      lastRestore = header;
      restoreVisibleCount += 1;
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  await waitFor(() => ctx.controls.listCount >= 1);
  await delay(40);
  const listCountBeforeRelease = ctx.controls.listCount;
  ctx.controls.listGate?.resolve([]);
  try {
    await waitFor(() => headerState().title.includes("Legacy Strict") && headerState().saved, 1800);
  } catch {
    // A failed final restore is itself a measured StrictMode regression.
  }
  await delay(100);
  observer.disconnect();
  const postMigrationRefreshLists = ctx.controls.listCount - listCountBeforeRelease;
  const pass = listCountBeforeRelease === 1 && postMigrationRefreshLists === 1 && ctx.controls.commitCount === 1 && restoreVisibleCount === 1 && headerState().title.includes("Legacy Strict") && headerState().saved;
  finish("r5-strict-mode", pass, { initializationListAttempts: listCountBeforeRelease, postMigrationRefreshLists, totalListAttempts: ctx.controls.listCount, migrationCommits: ctx.controls.commitCount, visibleRestores: restoreVisibleCount, finalVisibleRestore: headerState().title.includes("Legacy Strict"), header: headerState() }, { projects: await dbSnapshot(ctx.db), marker: await ctx.db.readMigrationMarker(LEGACY_MIGRATION_KEY), projectsError: document.querySelector(".projects-view")?.textContent ?? "", error: toolbarState().error });
}

interface BpmSample {
  event: "keydown" | "input" | "blur";
  key?: string;
  code?: string;
  inputType?: string;
  before: string;
  after: string;
  valid: boolean;
  validationMessage: string;
  composeVisible: string;
  toolbarBpm: string | null;
}

async function runR7(failAfterReady = false, failAssertion = false): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  clickButton("✦ 创作");
  await waitFor(() => Boolean(document.querySelector<HTMLInputElement>("#compose-bpm")));
  const input = document.querySelector<HTMLInputElement>("#compose-bpm")!;
  const samples: BpmSample[] = [];
  const sample = (event: BpmSample["event"], before: string, extra: Partial<BpmSample> = {}) => {
    window.__TASK2_BPM_SAMPLE_COUNT__ = (window.__TASK2_BPM_SAMPLE_COUNT__ ?? 0) + 1;
    const item: BpmSample = {
      event, before, after: input.value, valid: input.checkValidity(), validationMessage: input.validationMessage,
      composeVisible: input.value, toolbarBpm: toolbarState().bpm, ...extra,
    };
    samples.push(item);
  };
  const keydown = (event: KeyboardEvent) => sample("keydown", input.value, { key: event.key, code: event.code });
  const onInput = (event: Event) => sample("input", samples.length ? samples[samples.length - 1].after : input.value, { inputType: (event as InputEvent).inputType });
  const blur = () => sample("blur", input.value);
  input.addEventListener("keydown", keydown);
  input.addEventListener("input", onInput);
  input.addEventListener("blur", blur);
  input.focus();
  window.__TASK2_BPM_READY__ = true;
  try {
    if (failAfterReady) throw new Error("intentional BPM wait failure");
    await waitFor(() => samples.some((item) => item.event === "blur" && item.after === "132"), 15000);
    clickButton("生成乐谱");
    await waitFor(() => toolbarState().bpm === "132");
    const phase = samples.filter((item) => item.event === "input" && ["1", "13", "132"].includes(item.after));
    const blurSamples = samples.filter((item) => item.event === "blur");
    const pass = !failAssertion && phase.length >= 3 && phase.slice(-3).map((item) => item.after).join(",") === "1,13,132" && phase.slice(-3).map((item) => item.valid).join(",") === "false,false,true" && blurSamples.some((item) => item.after === "132") && toolbarState().bpm === "132";
    finish("r7-bpm-keyboard", pass, { phaseValues: phase.slice(-3).map((item) => item.after), phaseValidity: phase.slice(-3).map((item) => item.valid), blurValue: blurSamples.length ? blurSamples[blurSamples.length - 1].after : null, visibleToolbarBpm: toolbarState().bpm, samples }, { header: headerState(), toolbar: toolbarState() });
    if (pass) {
      window.__TASK2_FINISH_BPM__ = async () => { clickButton("生成乐谱"); };
    }
  } finally {
    input.removeEventListener("keydown", keydown);
    input.removeEventListener("input", onInput);
    input.removeEventListener("blur", blur);
    delete window.__TASK2_BPM_READY__;
    window.__TASK2_BPM_CLEANED__ = true;
  }
}

async function runR7CleanupFailureProbe(): Promise<void> {
  try {
    await runR7(true);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "intentional BPM wait failure") throw error;
    const input = document.querySelector<HTMLInputElement>("#compose-bpm");
    if (!input) throw new Error("compose BPM input missing during cleanup probe");
    const before = window.__TASK2_BPM_SAMPLE_COUNT__ ?? 0;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "1", code: "Digit1", bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("blur"));
    await delay(25);
    const after = window.__TASK2_BPM_SAMPLE_COUNT__ ?? 0;
    const pass = window.__TASK2_BPM_CLEANED__ === true && before === after && window.__TASK2_BPM_READY__ !== true && window.__TASK2_FINISH_BPM__ === undefined;
    finish("r7-cleanup-failure", pass, { intentionalFailureObserved: true, listenersRemoved: before === after, readyCleared: window.__TASK2_BPM_READY__ !== true, runnerHookCleared: window.__TASK2_FINISH_BPM__ === undefined, samplesBeforeProbe: before, samplesAfterProbe: after });
    return;
  }
  finish("r7-cleanup-failure", false, { intentionalFailureObserved: false });
}

async function runR7CleanupAssertionFailureProbe(): Promise<void> {
  await runR7(false, true);
  const failedAssertion = window.__TASK2_RESULTS__?.scenario === "r7-bpm-keyboard" && window.__TASK2_RESULTS__.pass === false;
  const input = document.querySelector<HTMLInputElement>("#compose-bpm");
  if (!input) throw new Error("compose BPM input missing during assertion cleanup probe");
  const before = window.__TASK2_BPM_SAMPLE_COUNT__ ?? 0;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "1", code: "Digit1", bubbles: true }));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("blur"));
  await delay(25);
  const after = window.__TASK2_BPM_SAMPLE_COUNT__ ?? 0;
  const pass = failedAssertion
    && window.__TASK2_BPM_CLEANED__ === true
    && before === after
    && window.__TASK2_BPM_READY__ !== true
    && window.__TASK2_FINISH_BPM__ === undefined;
  const assertionResult = window.__TASK2_RESULTS__ ? structuredClone(window.__TASK2_RESULTS__) : null;
  finish("r7-cleanup-assertion-failure", pass, { falseAssertionObserved: failedAssertion, listenersRemoved: before === after, readyCleared: window.__TASK2_BPM_READY__ !== true, runnerHookCleared: window.__TASK2_FINISH_BPM__ === undefined, samplesBeforeProbe: before, samplesAfterProbe: after }, { assertionResult });
}

async function runPendingLoadSourceFailure(ctx: HarnessContext, source: "upload" | "refetch"): Promise<void> {
  window.__TASK2_STAGE__ = "pending-toolbar";
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  window.__TASK2_STAGE__ = "pending-upload";
  await establishUpload(ctx);
  window.__TASK2_STAGE__ = "pending-upload-ready";
  await waitFor(() => headerState().title.includes("Upload Base"));
  window.__TASK2_STAGE__ = "pending-save";
  await saveCurrent();
  window.__TASK2_STAGE__ = "pending-save-confirm";
  await waitFor(async () => (await ctx.db.list()).length === 2 && headerState().saved);
  window.__TASK2_STAGE__ = "pending-dirty";
  await dirtyCurrentScore(ctx);
  window.__TASK2_STAGE__ = "pending-open-projects";
  await delay(200);
  await openProjects();
  window.__TASK2_STAGE__ = "pending-start-load";
  await loadProject("Pending B");
  window.__TASK2_STAGE__ = "pending-load-started";
  await waitFor(() => ctx.controls.loadCount === 1);
  window.__TASK2_STAGE__ = "pending-return-workspace";
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  window.__TASK2_STAGE__ = "pending-start-source";
  const sourceResult = source === "upload" ? await startUpload(ctx) : await startRefetch(ctx, 3);
  if (source === "upload") await waitFor(() => ctx.controls.scoreCount === 1);
  window.__TASK2_STAGE__ = "pending-source-started";
  await delay(50);
  const beforeStaleRelease = protectedState(ctx);
  const saveStatesBeforeRelease = ctx.controls.saveStates.length;
  await releasePendingProject(ctx);
  window.__TASK2_STAGE__ = "pending-load-released";
  await delay(100);
  const saveStatesAfterRelease = ctx.controls.saveStates.slice(saveStatesBeforeRelease);
  sourceResult.reject(new Error(`${source} failed after stale load`));
  await waitFor(() => toolbarState().error.includes(`${source} failed after stale load`));
  await delay(100);
  const afterSourceFailure = protectedState(ctx);
  const stateChecks = protectedStateChecks(beforeStaleRelease, afterSourceFailure);
  const protectedKeys: Array<keyof ReturnType<typeof protectedStateChecks>> = [
    "liveProjectIdUnchanged", "liveProjectContentUnchanged", "scoreUnchanged", "beatUnchanged",
    "fingeringUnchanged", "historyUnchanged", "futureUnchanged", "editedKeysUnchanged",
    "selectionUnchanged", "fileMetadataUnchanged", "projectsErrorUnchanged", "headerUnchanged",
    "visibleScoreUnchanged", "visibleSelectionUnchanged", "visibleFileUnchanged", "hashUnchanged",
  ];
  const dirtyRetained = afterSourceFailure.runtime.saveState.status === "dirty"
    && afterSourceFailure.runtime.saveState.error === null
    && headerState().unsaved;
  const staleSaveStatePublished = saveStatesAfterRelease.some((state) => state.status === "saved" || state.status === "error");
  const pass = ctx.controls.loadReleaseCount === 1 && dirtyRetained && !staleSaveStatePublished
    && protectedKeys.every((key) => stateChecks[key])
    && afterSourceFailure.runtime.project?.id !== ctx.controls.pendingProject?.id
    && !headerState().title.includes("Pending B");
  finish(`r3-${source}-pending-load-failure`, pass, {
    source,
    realPendingProjectReleased: ctx.controls.loadReleaseCount === 1,
    dirtyRetained,
    staleSaveStatePublished,
    finalSaveState: afterSourceFailure.runtime.saveState,
    sourceErrorVisible: toolbarState().error,
    saveStatesAfterRelease,
    protectedChecks: Object.fromEntries(protectedKeys.map((key) => [key, stateChecks[key]])),
  }, { beforeStaleRelease, afterSourceFailure, stateChecks });
}

async function runR3SynchronousDirty(ctx: HarnessContext): Promise<void> {
  await establishUpload(ctx);
  await saveCurrent();
  await waitFor(() => headerState().saved && ctx.controls.repositorySaveState?.status === "saved");

  location.hash = "#studio?instrument=piano&view=workspace";
  await waitFor(() => location.hash.includes("instrument=piano"));
  await delay(50);
  const hashHandlerSaveState = ctx.controls.synchronousEditStates.hash ?? null;
  const hashDirtySynchronously = hashHandlerSaveState?.status === "dirty";

  await saveCurrent();
  await waitFor(() => headerState().saved && ctx.controls.repositorySaveState?.status === "saved");
  await openScore();
  await selectFirstNote();
  clickButton("♯ +1");
  await waitFor(() => selectedNoteText().includes("MIDI 61"));
  await saveCurrent();
  await waitFor(() => headerState().saved && ctx.controls.repositorySaveState?.status === "saved");
  clickButton("撤销");
  const undoHandlerSaveState = ctx.controls.synchronousEditStates.undo ?? null;
  const undoDirtySynchronously = undoHandlerSaveState?.status === "dirty";
  await waitFor(() => selectedNoteText().includes("MIDI 60"));

  await saveCurrent();
  await waitFor(() => headerState().saved && ctx.controls.repositorySaveState?.status === "saved");
  clickButton("重做");
  const redoHandlerSaveState = ctx.controls.synchronousEditStates.redo ?? null;
  const redoDirtySynchronously = redoHandlerSaveState?.status === "dirty";
  await waitFor(() => selectedNoteText().includes("MIDI 61"));

  const pass = hashDirtySynchronously && undoDirtySynchronously && redoDirtySynchronously
    && headerState().unsaved && firstProjectMidi(runtimeState(ctx).project) === 61;
  finish("r3-synchronous-dirty", pass, {
    hashDirtySynchronously,
    undoDirtySynchronously,
    redoDirtySynchronously,
    hashHandlerSaveState,
    undoHandlerSaveState,
    redoHandlerSaveState,
    finalMidi: firstProjectMidi(runtimeState(ctx).project),
  }, { header: headerState(), live: runtimeState(ctx) });
}

async function runSavePendingLoadHeader(ctx: HarnessContext): Promise<void> {
  window.__TASK2_STAGE__ = "r6-header-open-projects";
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  window.__TASK2_STAGE__ = "r6-header-load-current";
  await loadProject("Current A");
  await waitFor(() => headerState().title.includes("Current A"));
  await dirtyCurrentScore(ctx);
  await waitForEditedCurrentA(ctx);
  const beforeSave = protectedState(ctx);

  window.__TASK2_STAGE__ = "r6-header-start-pending-b";
  await openProjects();
  await loadProject("Pending B");
  await waitFor(() => ctx.controls.loadGateStartCount === 1);
  window.__TASK2_STAGE__ = "r6-header-save";
  const saveStatesBeforeRelease = ctx.controls.saveStates.length;
  saveCurrent();
  const savingStateAfterClick = ctx.controls.repositorySaveState;
  const savingObservedSynchronously = savingStateAfterClick?.status === "saving";
  window.__TASK2_STAGE__ = "r6-header-release-pending-b";
  await releasePendingProject(ctx);
  await waitFor(() => runtimeState(ctx).saveState.status === "saved" && headerState().saved);
  await delay(100);
  const projectsErrorAfterRelease = projectsErrorState();
  const saveStatesDuringRace = ctx.controls.saveStates.slice(saveStatesBeforeRelease);

  window.__TASK2_STAGE__ = "r6-header-return-workspace";
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await waitForEditedCurrentA(ctx);
  const afterSave = protectedState(ctx);
  const contentChecks = savedProjectContentChecks(beforeSave, afterSave);
  const persistedA = await ctx.db.load("A");
  const persistedB = await ctx.db.load("B");
  const projects = await dbSnapshot(ctx.db);
  const header = headerState();
  const persistedEditedA = JSON.stringify(persistedA) === JSON.stringify(beforeSave.runtime.project);
  const pendingBUnchanged = JSON.stringify(persistedB) === JSON.stringify(ctx.controls.pendingProject);
  const noFalseNotFoundOrError = projectsErrorAfterRelease === ""
    && afterSave.runtime.projectsError === beforeSave.runtime.projectsError
    && afterSave.runtime.errorMsg === beforeSave.runtime.errorMsg;
  const saveTransitionObserved = saveStatesDuringRace.some((state) => state.status === "saving")
    && saveStatesDuringRace.some((state) => state.status === "saved")
    && saveStatesDuringRace.every((state) => state.error === null);
  const pass = savingObservedSynchronously && ctx.controls.loadGateStartCount === 1
    && ctx.controls.loadReleaseCount === 1 && saveTransitionObserved
    && Object.values(contentChecks).every(Boolean) && persistedEditedA && pendingBUnchanged
    && firstProjectMidi(persistedA) === 61 && noFalseNotFoundOrError
    && header.title.includes("Current A") && !header.title.includes("Pending B") && header.saved
    && projects.some((item) => item.summary.id === "A") && projects.some((item) => item.summary.id === "B");
  finish("r6-save-pending-load-header", pass, {
    savingObservedSynchronously,
    savingStateAfterClick,
    realPendingLoadStarted: ctx.controls.loadGateStartCount === 1,
    realPendingProjectReleased: ctx.controls.loadReleaseCount === 1,
    saveTransitionObserved,
    pendingProjectRestored: header.title.includes("Pending B"),
    persistedEditedA,
    persistedEditedMidi: firstProjectMidi(persistedA),
    pendingBUnchanged,
    noFalseNotFoundOrError,
    finalProjectIds: projects.map((item) => item.summary.id),
    protectedChecks: contentChecks,
  }, { beforeSave, afterSave, saveStatesDuringRace, projectsErrorAfterRelease, persistedA, persistedB, header, projects });
}

async function runSavePendingLoadMixer(ctx: HarnessContext): Promise<void> {
  window.__TASK2_STAGE__ = "r6-mixer-open-projects";
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await openProjects();
  window.__TASK2_STAGE__ = "r6-mixer-load-current";
  await loadProject("Current A");
  await waitFor(() => headerState().title.includes("Current A"));
  await dirtyCurrentScore(ctx);
  await waitForEditedCurrentA(ctx);

  window.__TASK2_STAGE__ = "r6-mixer-start-pending-a";
  await openProjects();
  ctx.controls.loadGateId = "A";
  await loadProject("Current A");
  await waitFor(() => ctx.controls.loadGateStartCount === 1);
  window.__TASK2_STAGE__ = "r6-mixer-return-workspace";
  clickButton("工作台");
  await waitFor(() => Boolean(document.querySelector(".transport-toolbar")));
  await waitForEditedCurrentA(ctx);
  await waitFor(() => ctx.controls.listSettledCount === ctx.controls.listCount);
  const beforeSave = protectedState(ctx);
  const listSettledBeforeSave = ctx.controls.listSettledCount;
  const saveStatesBeforeRelease = ctx.controls.saveStates.length;
  window.__TASK2_STAGE__ = "r6-mixer-save";
  clickAria("保存项目");
  const savingStateAfterClick = ctx.controls.repositorySaveState;
  const savingObservedSynchronously = savingStateAfterClick?.status === "saving";
  window.__TASK2_STAGE__ = "r6-mixer-release-pending-a";
  await releasePendingProject(ctx);
  await waitFor(() => runtimeState(ctx).saveState.status === "saved" && headerState().saved);
  window.__TASK2_STAGE__ = "r6-mixer-await-refresh";
  await waitFor(() => ctx.controls.listSettledCount >= listSettledBeforeSave + 1);
  await settleEffects();
  const afterSave = protectedState(ctx);
  const contentChecks = savedProjectContentChecks(beforeSave, afterSave);
  const persistedA = await ctx.db.load("A");
  const saveStatesDuringRace = ctx.controls.saveStates.slice(saveStatesBeforeRelease);
  const refreshSettled = ctx.controls.listSettledCount === listSettledBeforeSave + 1;
  const persistedEditedA = JSON.stringify(persistedA) === JSON.stringify(beforeSave.runtime.project);
  const noFalseError = afterSave.runtime.projectsError === beforeSave.runtime.projectsError
    && afterSave.runtime.errorMsg === beforeSave.runtime.errorMsg;
  const saveTransitionObserved = saveStatesDuringRace.some((state) => state.status === "saving")
    && saveStatesDuringRace.some((state) => state.status === "saved")
    && saveStatesDuringRace.every((state) => state.error === null);
  const pass = savingObservedSynchronously && ctx.controls.loadGateStartCount === 1
    && ctx.controls.loadReleaseCount === 1 && saveTransitionObserved && refreshSettled
    && Object.values(contentChecks).every(Boolean) && persistedEditedA && noFalseError
    && firstProjectMidi(persistedA) === 61 && headerState().title.includes("Current A") && headerState().saved;
  finish("r6-save-pending-load-mixer", pass, {
    savingObservedSynchronously,
    savingStateAfterClick,
    realPendingLoadStarted: ctx.controls.loadGateStartCount === 1,
    realPendingProjectReleased: ctx.controls.loadReleaseCount === 1,
    saveTransitionObserved,
    refreshSettled,
    persistedEditedA,
    persistedEditedMidi: firstProjectMidi(persistedA),
    noFalseError,
    protectedChecks: contentChecks,
  }, { beforeSave, afterSave, saveStatesDuringRace, listSettledBeforeSave, listSettledAfterSave: ctx.controls.listSettledCount, persistedA, header: headerState() });
}

async function runScenario(ctx: HarnessContext): Promise<void> {
  try {
    switch (ctx.scenario) {
      case "r1": await runR1(ctx); break;
      case "r2-delete": await runR2Delete(ctx); break;
      case "r2-hash": await runR2Hash(ctx); break;
      case "q1-delete-stale-failure": await runQ1DeleteStaleFailure(ctx); break;
      case "q2-init-loading-ownership": await runQ2InitializationLoadingOwnership(ctx); break;
      case "q3-cleanup-blocked": await runQ3BlockedCleanup(ctx); break;
      case "r6-save-pending-load-header": await runSavePendingLoadHeader(ctx); break;
      case "r6-save-pending-load-mixer": await runSavePendingLoadMixer(ctx); break;
      case "r3-upload-demo": await runR3UploadDemo(ctx); break;
      case "r3-edit": await runR3Edit(ctx); break;
      case "r3-order": await runR3Order(ctx); break;
      case "r3-nullable-beat-tempo": await runR3NullableBeat(ctx); break;
      case "r3-upload-load": await runR3UploadLoad(ctx); break;
      case "r3-refetch-load": await runR3RefetchLoad(ctx); break;
      case "r3-tempo-persistence": await runR3TempoPersistence(ctx); break;
      case "r3-tempo-edit-failure": await runR3TempoEditFailure(ctx); break;
      case "r3-synchronous-dirty": await runR3SynchronousDirty(ctx); break;
      case "r3-upload-pending-load-failure": await runPendingLoadSourceFailure(ctx, "upload"); break;
      case "r3-refetch-pending-load-failure": await runPendingLoadSourceFailure(ctx, "refetch"); break;
      case "r4": await runR4(ctx); break;
      case "r5": await runR5(ctx); break;
      case "r7": await runR7(); break;
      case "r7-cleanup-failure": await runR7CleanupFailureProbe(); break;
      case "r7-cleanup-assertion-failure": await runR7CleanupAssertionFailureProbe(); break;
      default: throw new Error(`unknown scenario ${ctx.scenario}`);
    }
  } catch (error) {
    finish(ctx.scenario, false, { harnessError: error instanceof Error ? error.message : String(error) }, { header: headerState(), toolbar: toolbarState(), listCount: ctx.controls.listCount, loadCount: ctx.controls.loadCount, scoreCount: ctx.controls.scoreCount, commitCount: ctx.controls.commitCount, stage: window.__TASK2_STAGE__ ?? null, projectsError: document.querySelector(".projects-view")?.textContent ?? "", body: document.body.innerText.slice(-4000) });
  }
}

async function cleanup(): Promise<void> {
  delete window.__TASK2_CLEANUP_ERROR__;
  const dbName = sessionStorage.getItem("task2-db-name");
  if (dbName) await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("IndexedDB cleanup failed"));
    request.onblocked = () => reject(new Error("IndexedDB cleanup blocked，请关闭其他使用本站点的页面后重试"));
  });
  localStorage.removeItem("sw-project");
  localStorage.removeItem("sw-view");
  localStorage.removeItem(LEGACY_MIGRATION_KEY);
  sessionStorage.clear();
  window.__TASK2_CLEANED__ = true;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.get("cleanup") === "1") {
    try {
      await cleanup();
    } catch (error) {
      window.__TASK2_CLEANUP_ERROR__ = error instanceof Error ? error.message : String(error);
    }
    return;
  }
  const scenario = params.get("scenario") ?? "r5";
  const dbName = `task2-fix-r3-${scenario}`;
  sessionStorage.setItem("task2-db-name", dbName);
  const db = createProjectDb({ dbName });
  const controls: HarnessControls = { scoreQueue: [], scoreCalls: [], loadReleaseCount: 0, loadGateStartCount: 0, listSettledCount: 0, removeCount: 0, removeReleaseCount: 0, remoteStartedCount: 0, listCount: 0, loadCount: 0, scoreCount: 0, commitCount: 0, liveState: null, liveStateRevision: 0, saveStates: [], repositorySaveState: null, synchronousEditStates: {} };
  let raw: string | null = null;
  if (scenario === "r1") {
    raw = sessionStorage.getItem("task2-r1-raw") ?? legacyRaw("Legacy R1");
    sessionStorage.setItem("task2-r1-raw", raw);
    localStorage.setItem("sw-project", raw);
    if (!sessionStorage.getItem("task2-r1-stage")) {
      controls.postGate = deferred<void>();
    }
  } else if (scenario === "r4") {
    const broken = JSON.parse(legacyRaw("Invalid R4"));
    broken.score.parts[0].measures[0].elements[0].is_rest = true;
    broken.score.parts[0].measures[0].elements[0].pitches = null;
    raw = JSON.stringify(broken);
    localStorage.setItem("sw-project", raw);
  } else if (scenario === "r5") {
    raw = legacyRaw("Legacy Strict");
    localStorage.setItem("sw-project", raw);
    controls.listGate = deferred<never[]>();
  } else if (scenario === "q2-init-loading-ownership") {
    controls.initialListGate = deferred<never[]>();
    controls.refreshListGate = deferred<never[]>();
    controls.listQueue = [controls.initialListGate, controls.refreshListGate];
  } else {
    localStorage.removeItem("sw-project");
  }
  localStorage.setItem("sw-view", "workspace");
  if (!location.hash.startsWith("#studio")) location.hash = "#studio?instrument=guitar&view=workspace";

  if (scenario === "r2-delete" || scenario === "r2-hash" || scenario === "q1-delete-stale-failure" || scenario === "r6-save-pending-load-header") {
    await db.save(await import("../../lib/musicIr").then(({ musicalScoreToProject }) => musicalScoreToProject(scoreOf(60, "Current A"), beatOf(120), "guitar", { id: "A", title: "Current A", now: "2026-11-28T00:00:00.000Z" }).project));
    const pendingB = await import("../../lib/musicIr").then(({ musicalScoreToProject }) => musicalScoreToProject(scoreOf(64, "Pending B"), beatOf(120), "guitar", { id: "B", title: "Pending B", now: "2026-11-28T00:00:00.000Z" }).project);
    controls.pendingProject = pendingB;
    await db.save(pendingB);
    if (scenario !== "q1-delete-stale-failure") {
      controls.loadGate = deferred<import("../../lib/musicIr").MusicProject | null>();
      controls.loadGateId = "B";
    } else {
      controls.removeGate = deferred<void>();
      controls.removeGateId = "B";
    }
  } else if (scenario === "r6-save-pending-load-mixer") {
    const currentA = await import("../../lib/musicIr").then(({ musicalScoreToProject }) => musicalScoreToProject(scoreOf(60, "Current A"), beatOf(120), "guitar", { id: "A", title: "Current A", now: "2026-11-28T00:00:00.000Z" }).project);
    controls.pendingProject = currentA;
    await db.save(currentA);
    controls.loadGate = deferred<import("../../lib/musicIr").MusicProject | null>();
    controls.loadGateId = "A-pending";
  } else if (scenario === "r3-upload-load" || scenario === "r3-refetch-load" || scenario === "r3-upload-pending-load-failure" || scenario === "r3-refetch-pending-load-failure") {
    const pendingFailure = scenario === "r3-upload-pending-load-failure" || scenario === "r3-refetch-pending-load-failure";
    const targetC = await import("../../lib/musicIr").then(({ musicalScoreToProject }) => musicalScoreToProject(scoreOf(pendingFailure ? 64 : 67, pendingFailure ? "Pending B" : "Load Target"), beatOf(pendingFailure ? 120 : 96), "guitar", { id: "C", title: pendingFailure ? "Pending B" : "Load Target", now: "2026-11-28T00:00:00.000Z" }).project);
    controls.pendingProject = targetC;
    await db.save(targetC);
    controls.loadGate = deferred<import("../../lib/musicIr").MusicProject | null>();
    controls.loadGateId = "C";
  }

  const localDb: ProjectDb = {
    save: (project) => db.save(project),
    load: async (id) => {
      controls.loadCount += 1;
      if (controls.loadGate && controls.loadGateId === id) {
        controls.loadGateStartCount += 1;
        return controls.loadGate.promise;
      }
      return db.load(id);
    },
    list: async () => {
      controls.listCount += 1;
      try {
        const queued = controls.listQueue?.shift();
        if (queued) return await queued.promise;
        if (controls.listGate) return await controls.listGate.promise;
        return await db.list();
      } finally {
        controls.listSettledCount += 1;
      }
    },
    remove: async (id) => {
      controls.removeCount += 1;
      if (controls.removeGate && controls.removeGateId === id) {
        controls.removeReleaseCount += 1;
        await controls.removeGate.promise;
      }
      await db.remove(id);
    },
    readMigrationMarker: (key) => db.readMigrationMarker(key),
    commitMigration: async (project, marker) => {
      controls.commitCount += 1;
      await db.commitMigration(project, marker);
    },
  };
  const runtime: WorkbenchRuntime = {
    localDb,
    onStateChange: (state) => {
      controls.liveState = structuredClone(state);
      controls.liveStateRevision += 1;
      controls.saveStates.push(structuredClone(state.saveState));
    },
    onSaveStateChange: (state) => {
      controls.repositorySaveState = structuredClone(state);
    },
    onSynchronousEditState: (edit, state) => {
      controls.synchronousEditStates[edit] = structuredClone(state);
    },
    fetchScore: async (file, options) => {
      controls.scoreCount += 1;
      controls.scoreCalls.push({
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        instrument: options?.instrument ?? "guitar",
        ...(options?.beatsPerBar !== undefined ? { beatsPerBar: options.beatsPerBar } : {}),
      });
      const pending = controls.scoreQueue.shift();
      if (!pending) throw new Error(`no deferred score response; scoreCount=${controls.scoreCount}; queueLength=${controls.scoreQueue.length}; stack=${new Error().stack}`);
      return pending.promise;
    },
    fetchFingering: async (score) => fingeringOf(score.parts[0]?.measures[0]?.elements[0]?.pitches[0] ?? 60),
    fetchProject: async () => null,
    postProject: async (project) => {
      controls.remoteStartedCount += 1;
      await controls.postGate?.promise;
      return { id: project.id, updatedAt: project.updatedAt };
    },
  };
  const ctx: HarnessContext = { scenario, dbName, db, controls, raw, result: null };
  window.__TASK2_CONTEXT__ = ctx;
  const root = createRoot(document.getElementById("root")!);
  root.render(<StrictMode><Harness runtime={runtime} scenario={scenario} /></StrictMode>);
  await delay(50);
  await runScenario(ctx);
}

void boot();
