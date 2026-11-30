import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import * as Tone from "tone";
import Workbench, { type WorkbenchRuntime, type WorkbenchStateSnapshot } from "../../Workbench";
import { createProjectDb, type ProjectDb } from "../../lib/projectDb";
import { ensembleTransport, type ScheduledEvent, type TransportSnapshot, type TransportState } from "../../lib/ensembleTransport";
import { composeScore } from "../../lib/composer";
import { musicalScoreToProject } from "../../lib/musicIr";
import { createProjectRepository } from "./ProjectRepository";
import { getInstrumentBankStatus } from "../../lib/sampleBank";
import { getSampleAudioContext } from "../../lib/audioContext";
import { projectDurationTick } from "../../features/playback/usePlaybackController";
import { midiToName } from "../../lib/music";
import "../../styles.css";

const SCENARIOS = [
  "t3-shared-transport", "t3-learning-metronome-loop", "t3-mixer-structural-stop",
  "t3-projects", "t3-workspace-390", "t3-score-390", "t3-learn-390", "t3-keyboard-camera",
  "t3-save-remote-error", "t3-save-local-error", "t3-save-library-refresh",
  "t3-follow-pending-cancel", "t3-follow-loop-rearm", "t3-loop-reconciliation",
] as const;
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const clone = <T,>(value: T): T => structuredClone(value);

async function observeFor(check: () => boolean | Promise<boolean>, timeout: number): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return true;
    await delay(25);
  }
  return false;
}

async function waitFor(check: () => boolean | Promise<boolean>, label: string, timeout = 15000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return;
    await delay(25);
  }
  throw new Error(`timeout: ${label}`);
}

function required<T>(value: T | null | undefined, label: string): T {
  if (value === null || value === undefined) throw new Error(`missing required control/element: ${label}`);
  return value;
}

function button(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === label);
  if (!found) throw new Error(`button not found: ${label}`);
  return found;
}

function aria(label: string): HTMLButtonElement {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!found) throw new Error(`aria button not found: ${label}`);
  return found;
}

function select(label: string, value: string): void {
  const selector = label.startsWith("#") ? label : `select[aria-label="${label}"]`;
  const input = required(document.querySelector<HTMLSelectElement>(selector), label);
  if (![...input.options].some((option) => option.value === value)) throw new Error(`option missing: ${label}=${value}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  if (!setter) throw new Error(`select setter missing: ${label}`);
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function input(label: string, value: string): void {
  const selector = label.startsWith("#") ? label : `input[aria-label="${label}"]`;
  const input = required(document.querySelector<HTMLInputElement>(selector), label);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error(`input setter missing: ${label}`);
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function transportNode(): HTMLElement {
  return required(document.querySelector<HTMLElement>('[role="region"][aria-label="共享播放器"]'), "shared transport");
}

function transportStopButton(): HTMLButtonElement {
  return required(transportNode().querySelector<HTMLButtonElement>('button[title="停止"]'), "transport stop");
}

function transportDom() {
  const nodes = [...document.querySelectorAll<HTMLElement>('[role="region"][aria-label="共享播放器"]')];
  const node = nodes[0];
  if (!node) return { count: 0, sameNode: false, id: null, text: "", playLabel: null, seek: null, rate: null };
  const identity = node as HTMLElement & { __task3Identity?: number };
  identity.__task3Identity ??= Math.random();
  return {
    count: nodes.length,
    sameNode: window.__task3TransportNode ? node === window.__task3TransportNode : null,
    id: identity.__task3Identity,
    text: node.textContent?.replace(/\s+/g, " ").trim() ?? "",
    playLabel: node.querySelector("button")?.textContent?.trim() ?? null,
    seek: (node.querySelector<HTMLInputElement>('input[aria-label="播放位置 tick"]')?.value) ?? null,
    rate: node.querySelector<HTMLSelectElement>("#transport-rate")?.value ?? null,
  };
}

function domState() {
  const visibleButtons = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((item) => {
    const style = getComputedStyle(item);
    return style.display !== "none" && style.visibility !== "hidden" && item.getClientRects().length > 0;
  });
  return {
    title: document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    hash: location.hash,
    shellView: document.querySelector(".shell-root")?.className ?? "",
    transport: transportDom(),
    viewport: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth },
    learningRegions: ["曲目与乐器导航", "仿真乐器操作演示", "完整当前乐谱", "PC 摄像头教练", "练习反馈"]
      .map((label) => ({ label, count: document.querySelectorAll(`section[aria-label="${label}"]`).length })),
    forbidden: {
      projects: document.querySelectorAll(".projects-view").length,
      toolbar: document.querySelectorAll(".workspace-toolbar").length,
      compose: document.querySelectorAll(".compose-panel").length,
      mixer: document.querySelectorAll(".mixer-panel").length,
      editorTools: document.querySelectorAll(".editor-sidebar").length,
    },
    buttons: visibleButtons.map((item) => ({
      text: item.textContent?.trim() ?? "", aria: item.getAttribute("aria-label") ?? "", title: item.title ?? "",
    })),
    videos: document.querySelectorAll("video").length,
    bodyText: document.body.innerText.replace(/\s+/g, " ").trim().slice(-2500),
  };
}

interface MediaRequest { resolve(stream: MediaStream): void; settled: boolean }
interface HarnessControls {
  remoteError: string | null;
  localSaveError: string | null;
  remoteCalls: number;
  mediaRequests: MediaRequest[];
  analyserCreations: number;
}
interface SyntheticMedia { stream: MediaStream; oscillator: OscillatorNode; gain: GainNode; context: AudioContext }
interface HarnessContext {
  scenario: string;
  controls: HarnessControls;
  dbName: string;
  db: ProjectDb;
  state: WorkbenchStateSnapshot | null;
  saveStates: WorkbenchStateSnapshot["saveState"][];
  actions: Array<Record<string, unknown>>;
  transportSnapshots: Array<{ at: number; state: TransportState }>;
  stateSnapshots: Array<{ at: number; historyLength: number; selection: WorkbenchStateSnapshot["selection"] }>;
  events: Array<{ at: number; event: ScheduledEvent }>;
}
interface AudioStart { id: number; kind: "buffer" | "oscillator"; scheduledTime: number | null; wallSeconds: number; frequency: number | null; playbackRate: number | null; bufferDuration: number | null; bufferLength: number | null; bufferSampleRate: number | null; bufferChannels: number | null; startStack: string; active: boolean; stoppedAt: number | null; endedAt: number | null }
interface ClickRecord { note: string; time: number | null; wallSeconds: number; sourceId: number; disposed: boolean; transportSeconds: number; contextTime: number; stack: string }
interface ClickDisposalRecord { sourceId: number; wallSeconds: number; stack: string }
interface PlayProbeRecord { wallSeconds: number; options: Record<string, unknown>; state: TransportState; transportSeconds: number; transportTicks: number; contextTime: number }
interface ScheduleProbeRecord { id: number; requestedSeconds: number; eventTick: number; floatTick: number; remainder: number; wallSeconds: number; bpm: number; transportSeconds: number; transportTicks: number; contextTime: number; stack: string }
interface TransportBoundaryRecord { kind: "start" | "stop" | "cancel"; wallSeconds: number; transportSeconds: number; transportTicks: number; contextTime: number }
interface ScheduleInvocationRecord { id: number; callbackTime: number | null; wallSeconds: number; transportSeconds: number; transportTicks: number; contextTime: number }
interface ProcessTickRecord { tick: number; tickTime: number; wallSeconds: number; eventIds: number[]; transportSeconds: number; contextTime: number; bpm: number }
interface AudioProbe { bufferStarts: AudioStart[]; oscillatorStarts: AudioStart[]; getUserMediaRequests: number; patchErrors: string[] }
interface HarnessResult extends Record<string, unknown> { scenario: string; pass: boolean; checks: Record<string, unknown>; details: Record<string, unknown>; measuredAt: string; harnessError?: string }

declare global {
  interface Window {
    __TASK3_AUDIO__?: AudioProbe;
    __TASK3_CLICKS__?: ClickRecord[];
    __TASK3_CLICK_DISPOSALS__?: ClickDisposalRecord[];
    __TASK3_PLAYS__?: PlayProbeRecord[];
    __TASK3_SCHEDULES__?: ScheduleProbeRecord[];
    __TASK3_TRANSPORT_BOUNDARIES__?: TransportBoundaryRecord[];
    __TASK3_SCHEDULE_INVOCATIONS__?: ScheduleInvocationRecord[];
    __TASK3_PROCESS_TICKS__?: ProcessTickRecord[];
    __TASK3_PENDING_CLOCK_LAG_MS__?: number;
    __TASK3_RESULTS__?: HarnessResult;
    __TASK3_CONTEXT__?: HarnessContext;
    __TASK3_STATE__?: TransportState;
    __TASK3_DB_NAME__?: string;
    __TASK3_KEYBOARD_READY__?: "space" | "save" | "pause";
    __TASK3_KEYBOARD_DONE__?: boolean;
    __TASK3_SAVE_DONE__?: boolean;
    __TASK3_PAUSE_DONE__?: boolean;
    __TASK2_CLEANED__?: boolean;
    __TASK2_CLEANUP_ERROR__?: string;
    __task3TransportNode?: HTMLElement;
  }
}

const synthPrototype = Tone.Synth.prototype as unknown as {
  triggerAttackRelease(this: Tone.Synth, note: string, duration: string, time?: number): unknown;
  dispose(this: Tone.Synth): unknown;
  __task3ClickProbe?: boolean;
};
if (!synthPrototype.__task3ClickProbe) {
  const originalTrigger = synthPrototype.triggerAttackRelease;
  const originalDispose = synthPrototype.dispose;
  const sourceIds = new WeakMap<Tone.Synth, number>();
  const disposedSynths = new WeakSet<Tone.Synth>();
  let nextSourceId = 1;
  synthPrototype.triggerAttackRelease = function (this: Tone.Synth, note: string, duration: string, time?: number) {
    let sourceId = sourceIds.get(this);
    if (sourceId === undefined) {
      sourceId = nextSourceId++;
      sourceIds.set(this, sourceId);
    }
    (window.__TASK3_CLICKS__ ??= []).push({
      note: String(note),
      time: typeof time === "number" ? time : null,
      wallSeconds: performance.now() / 1000,
      sourceId,
      disposed: disposedSynths.has(this),
      transportSeconds: Tone.Transport.seconds,
      contextTime: getSampleAudioContext().currentTime,
      stack: new Error().stack?.split("\n").slice(1, 12).join("\n") ?? "",
    });
    return originalTrigger.call(this, note, duration, time);
  };
  synthPrototype.dispose = function (this: Tone.Synth) {
    let sourceId = sourceIds.get(this);
    if (sourceId === undefined) {
      sourceId = nextSourceId++;
      sourceIds.set(this, sourceId);
    }
    disposedSynths.add(this);
    (window.__TASK3_CLICK_DISPOSALS__ ??= []).push({
      sourceId,
      wallSeconds: performance.now() / 1000,
      stack: new Error().stack?.split("\n").slice(1, 12).join("\n") ?? "",
    });
    return originalDispose.call(this);
  };
  synthPrototype.__task3ClickProbe = true;
}

const transportProbe = Tone.Transport as unknown as {
  scheduleOnce(callback: (time?: number) => void, seconds: number): unknown;
  start(): unknown;
  stop(): unknown;
  cancel(): unknown;
  ticks: number;
  seconds: number;
  bpm: { value: number };
  _scheduledEvents: Record<string, { event: { id: number; time: number; floatTime: number; _remainderTime: number } }>;
  _timeline: { _timeline: Array<{ time: number; id: number }> };
  _clock: { callback(tickTime: number, ticks: number): unknown };
  __task3ScheduleProbe?: boolean;
};
if (!transportProbe.__task3ScheduleProbe) {
  const originalSchedule = transportProbe.scheduleOnce;
  const originalStart = transportProbe.start;
  const originalStop = transportProbe.stop;
  const originalCancel = transportProbe.cancel;
  const originalClockCallback = transportProbe._clock.callback;
  transportProbe.scheduleOnce = function (callback, seconds) {
    let eventId = 0;
    const id = originalSchedule.call(this, (time?: number) => {
      (window.__TASK3_SCHEDULE_INVOCATIONS__ ??= []).push({
        id: eventId,
        callbackTime: typeof time === "number" ? time : null,
        wallSeconds: performance.now() / 1000,
        transportSeconds: this.seconds,
        transportTicks: this.ticks,
        contextTime: getSampleAudioContext().currentTime,
      });
      return callback(time);
    }, seconds);
    const event = this._scheduledEvents[String(id)]?.event;
    if (event) {
      eventId = event.id;
      (window.__TASK3_SCHEDULES__ ??= []).push({
        id: event.id,
        requestedSeconds: seconds,
        eventTick: event.time,
        floatTick: event.floatTime,
        remainder: event._remainderTime,
        wallSeconds: performance.now() / 1000,
        bpm: this.bpm.value,
        transportSeconds: this.seconds,
        transportTicks: this.ticks,
        contextTime: getSampleAudioContext().currentTime,
        stack: new Error().stack?.split("\n").slice(1, 10).join("\n") ?? "",
      });
    }
    return id;
  };
  const recordBoundary = (kind: TransportBoundaryRecord["kind"]) => {
    (window.__TASK3_TRANSPORT_BOUNDARIES__ ??= []).push({
      kind,
      wallSeconds: performance.now() / 1000,
      transportSeconds: Tone.Transport.seconds,
      transportTicks: Tone.Transport.ticks,
      contextTime: getSampleAudioContext().currentTime,
    });
  };
  transportProbe.start = function () {
    recordBoundary("start");
    const result = originalStart.call(this);
    const lag = window.__TASK3_PENDING_CLOCK_LAG_MS__ ?? 0;
    window.__TASK3_PENDING_CLOCK_LAG_MS__ = 0;
    if (Number.isFinite(lag) && lag > 0) {
      const until = performance.now() + Math.min(500, lag);
      while (performance.now() < until) { /* reproduce a missed Clock start-boundary tick */ }
    }
    return result;
  };
  transportProbe.stop = function () {
    recordBoundary("stop");
    return originalStop.call(this);
  };
  transportProbe._clock.callback = (tickTime, ticks) => {
    const eventIds = transportProbe._timeline._timeline
      .filter((item) => Number(item.time) === Number(ticks))
      .map((item) => item.id);
    if (eventIds.length > 0 || (window.__TASK3_PROCESS_TICKS__?.length ?? 0) < 20) {
      (window.__TASK3_PROCESS_TICKS__ ??= []).push({
        tick: ticks,
        tickTime,
        wallSeconds: performance.now() / 1000,
        eventIds,
        transportSeconds: transportProbe.seconds,
        contextTime: getSampleAudioContext().currentTime,
        bpm: transportProbe.bpm.value,
      });
    }
    return originalClockCallback.call(transportProbe, tickTime, ticks);
  };
  transportProbe.cancel = function () {
    recordBoundary("cancel");
    return originalCancel.call(this);
  };
  transportProbe.__task3ScheduleProbe = true;
}

const originalEnsemblePlay = ensembleTransport.play.bind(ensembleTransport);
ensembleTransport.play = async (project, options = {}) => {
  (window.__TASK3_PLAYS__ ??= []).push({
    wallSeconds: performance.now() / 1000,
    options: {
      startTick: options.startTick,
      rate: options.rate,
      loop: options.loop,
      metronome: options.metronome,
      beatsPerBar: options.beatsPerBar,
      projectPpq: project.ppq,
      projectTempoMap: project.tempoMap,
    },
    state: clone(ensembleTransport.getState()),
    transportSeconds: Tone.Transport.seconds,
    transportTicks: Tone.Transport.ticks,
    contextTime: getSampleAudioContext().currentTime,
  });
  return originalEnsemblePlay(project, options);
};

function snapshot(ctx: HarnessContext) {
  return {
    dom: domState(),
    workbench: ctx.state ? clone(ctx.state) : null,
    transport: clone(ensembleTransport.getState()),
    audio: clone(window.__TASK3_AUDIO__ ?? null),
    audioContext: { state: getSampleAudioContext().state, sampleBank: getInstrumentBankStatus("guitar") },
  };
}

function finish(ctx: HarnessContext, pass: boolean, checks: Record<string, unknown>, details: Record<string, unknown> = {}, harnessError?: string): void {
  const result: HarnessResult = { scenario: ctx.scenario, pass, checks, details: { ...details, allClicks: clone(window.__TASK3_CLICKS__ ?? []), plays: clone(window.__TASK3_PLAYS__ ?? []), schedules: clone(window.__TASK3_SCHEDULES__ ?? []), scheduleInvocations: clone(window.__TASK3_SCHEDULE_INVOCATIONS__ ?? []), processTicks: clone(window.__TASK3_PROCESS_TICKS__ ?? []), transportBoundaries: clone(window.__TASK3_TRANSPORT_BOUNDARIES__ ?? []), clickDisposals: clone(window.__TASK3_CLICK_DISPOSALS__ ?? []), actions: ctx.actions, transportSnapshots: ctx.transportSnapshots, stateSnapshots: ctx.stateSnapshots, events: ctx.events, final: snapshot(ctx) }, measuredAt: new Date().toISOString(), ...(harnessError ? { harnessError } : {}) };
  window.__TASK3_RESULTS__ = result;
  window.__TASK2_RESULTS__ = result;
  const output = document.querySelector("#task3-results");
  if (output) output.textContent = JSON.stringify(result, null, 2);
}

async function action(ctx: HarnessContext, label: string, run: () => void | Promise<void>): Promise<void> {
  const before = snapshot(ctx);
  await run();
  await delay(60);
  const after = snapshot(ctx);
  ctx.actions.push({ label, at: new Date().toISOString(), before, after });
}

async function ready(ctx: HarnessContext): Promise<void> {
  await waitFor(() => Boolean(ctx.state?.project) && transportNode().querySelector<HTMLButtonElement>("button")?.disabled === false, `project ready: ${ctx.scenario}`);
  await waitFor(() => document.querySelectorAll('[role="region"][aria-label="共享播放器"]').length === 1, "one shared transport");
  window.__task3TransportNode = transportNode();
}

async function loadDemo(ctx: HarnessContext, requireSamples = true): Promise<void> {
  await waitFor(() => Boolean(document.querySelector(".workspace-toolbar")), "workspace toolbar");
  await action(ctx, "load built-in Jasmine", () => button("♪ 茉莉花").click());
  await ready(ctx);
  if (!ctx.state?.project?.title.includes("茉莉花")) throw new Error("real Jasmine project did not load");
  if (!requireSamples) return;
  const initialSamples = getInstrumentBankStatus("guitar");
  if (initialSamples.state === "idle" || initialSamples.state === "error") {
    await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>("button")].some((item) => item.textContent?.trim() === (initialSamples.state === "error" ? "重试" : "加载")), "instrument stage sample load control", 60000);
    await action(ctx, initialSamples.state === "error" ? "retry real guitar samples through stage" : "load real guitar samples through stage", () => button(initialSamples.state === "error" ? "重试" : "加载").click());
  }
  await waitFor(() => {
    const status = getInstrumentBankStatus("guitar");
    return status.state === "ready" || status.state === "error";
  }, "real guitar sample bank settlement", 600000);
  const samples = getInstrumentBankStatus("guitar");
  if (samples.state !== "ready") throw new Error(`real guitar sample bank failed: ${samples.error ?? samples.state}`);
}

async function navigate(ctx: HarnessContext, label: string, view: string): Promise<void> {
  await action(ctx, `navigate ${label}`, () => button(label).click());
  await waitFor(() => document.querySelector(".shell-root")?.classList.contains(`shell-view-${view}`) === true, `view ${view}`);
  await delay(250);
}

async function compose(ctx: HarnessContext, measures = 2): Promise<void> {
  await action(ctx, "open rule composer", () => button("✦ 创作").click());
  await action(ctx, "configure composed meter 3/4", () => select("#compose-meter", "3/4"));
  await action(ctx, "configure composed BPM 180", () => input("#compose-bpm", "180"));
  await action(ctx, "configure composed measures", () => input("#compose-measures", String(measures)));
  await action(ctx, "configure composed march style", () => select("#compose-style", "march"));
  await action(ctx, "generate real multi-part 3/4 score", () => button("生成乐谱").click());
  await waitFor(() => ctx.state?.project?.tracks.length === 2 && ctx.state.score?.time_sig.beats === 3, "composed two-part 3/4 score");
  if ((ctx.state?.project?.tempoMap[0]?.bpm ?? 0) !== 180) throw new Error("composer BPM was not applied");
  await action(ctx, "close rule composer", () => aria("关闭创作面板").click());
}

async function play(ctx: HarnessContext): Promise<void> {
  await action(ctx, "play", () => transportNode().querySelector<HTMLButtonElement>("button")?.click());
  await waitFor(() => ensembleTransport.getState().status === "playing", "transport playing", 120000);
}

async function pause(ctx: HarnessContext): Promise<void> {
  await action(ctx, "pause", () => transportNode().querySelector<HTMLButtonElement>("button")?.click());
  await waitFor(() => ensembleTransport.getState().status === "paused", "transport paused");
}

async function seek(ctx: HarnessContext, tick: number): Promise<void> {
  const node = required(document.querySelector<HTMLInputElement>('input[aria-label="播放位置 tick"]'), "transport seek");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error("range setter missing");
  await action(ctx, `seek ${tick}`, () => {
    setter.call(node, String(tick));
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await waitFor(() => Math.abs(ensembleTransport.getState().tick - tick) <= 2, `seek tick ${tick}`);
}

function audioCounts() {
  const audio = window.__TASK3_AUDIO__;
  if (!audio) throw new Error("pre-navigation audio probe missing");
  return { buffers: audio.bufferStarts.length, oscillators: audio.oscillatorStarts.length };
}

function followStats() {
  const panel = required(document.querySelector<HTMLElement>(".follow-panel"), "follow panel");
  const text = panel.innerText;
  const number = (label: string) => Number(text.match(new RegExp(`${label}\\s*(\\d+)`))?.[1] ?? -1);
  return {
    active: panel.querySelector("button")?.getAttribute("aria-pressed") === "true",
    listening: text.includes("目标"),
    current: panel.querySelector("b")?.textContent?.trim() ?? "",
    hits: number("✓ 命中"),
    misses: number("✗ 弹错"),
    combo: number("⚡ 连击"),
  };
}

async function syntheticMedia(): Promise<SyntheticMedia> {
  const context = new AudioContext();
  await context.resume();
  const destination = context.createMediaStreamDestination();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 440;
  gain.gain.value = 0;
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start();
  return { stream: destination.stream, oscillator, gain, context };
}

async function resolveMediaRequests(ctx: HarnessContext): Promise<SyntheticMedia[]> {
  const pending = ctx.controls.mediaRequests.filter((request) => !request.settled);
  const media: SyntheticMedia[] = [];
  for (const request of pending) {
    const value = await syntheticMedia();
    media.push(value);
    request.settled = true;
    request.resolve(value.stream);
  }
  return media;
}

async function closeSyntheticMedia(media: SyntheticMedia[]): Promise<void> {
  for (const value of media) {
    try { value.oscillator.stop(); } catch { /* already stopped */ }
    await value.context.close();
  }
}

async function saveError(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx, false);
  await action(ctx, "save through sole Header entry", () => button("保存").click());
  await waitFor(() => ctx.state?.saveState.status === "error", "save error published");
  const state = clone(ctx.state?.saveState ?? null);
  const alerts = [...document.querySelectorAll<HTMLElement>('[role="alert"]')].map((node) => node.textContent?.trim() ?? "");
  const headerText = document.querySelector("h1")?.innerText ?? "";
  const summaryText = document.querySelector<HTMLElement>(".project-summary-grid")?.innerText ?? "";
  const persisted = await ctx.db.list();
  const remote = ctx.controls.remoteError !== null;
  const checks = {
    authoritativeErrorVisible: alerts.some((value) => value.includes(state?.error ?? "")),
    headerSaveErrorState: headerText.includes("保存异常") && !headerText.includes("· 已保存"),
    summarySaveErrorState: summaryText.includes("保存异常"),
    localPersistenceMatchesOutcome: remote ? state?.localSaved === true && persisted.length === 1 : state?.localSaved === false && persisted.length === 0,
    remoteCallMatchesOutcome: remote ? ctx.controls.remoteCalls === 1 : ctx.controls.remoteCalls === 0,
    oneSaveEntryPoint: [...document.querySelectorAll<HTMLButtonElement>("button")].filter((node) => node.textContent?.trim() === "保存").length === 1,
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { state, alerts, headerText, summaryText, persisted, remoteCalls: ctx.controls.remoteCalls });
}

async function saveLibraryRefresh(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx, false);
  const project = required(ctx.state?.project, "current project");
  if ((await ctx.db.list()).length !== 0) throw new Error("refresh scenario must start with an empty real library");
  await action(ctx, "open library before save", () => button("打开作品库").click());
  await waitFor(() => document.querySelector(".projects-view") !== null && document.querySelectorAll(".project-row").length === 0, "empty open library");
  await action(ctx, "save while library remains open", () => button("保存").click());
  await waitFor(() => ctx.state?.saveState.status === "saved", "save complete");
  const observedRowCount = document.querySelectorAll(".project-row").length;
  const libraryRefreshed = await observeFor(() => document.querySelectorAll(".project-row").length === 1, 3000);
  const title = document.querySelector(".project-row strong")?.textContent ?? "";
  const persisted = await ctx.db.list();
  const checks = {
    libraryStayedOpen: document.querySelector(".projects-view") !== null && button("收起作品库") !== null,
    savedRowAppearedWithoutReopen: title === project.title && document.querySelectorAll(".project-row").length === 1,
    realProjectPersisted: persisted.length === 1 && persisted[0]?.id === project.id,
    saveFullySucceeded: ctx.state?.saveState.status === "saved" && ctx.state.saveState.error === null,
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { projectId: project.id, title, observedRowCount, libraryRefreshed, persisted, finalHash: location.hash });
}

async function followPendingCancel(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx, false);
  await navigate(ctx, "学习模式", "learn");
  await action(ctx, "activate follow with pending controlled getUserMedia", () => aria("开始跟弹").click());
  await waitFor(() => ctx.controls.mediaRequests.length > 0, "controlled media request pending");
  await delay(150);
  const requestCount = ctx.controls.mediaRequests.length;
  await action(ctx, "deactivate follow before permission resolves", () => aria("停止跟弹").click());
  await waitFor(() => aria("开始跟弹").getAttribute("aria-pressed") === "false", "follow inactive");
  const analyserBefore = ctx.controls.analyserCreations;
  const media = await resolveMediaRequests(ctx);
  const tracks = media.map((value) => value.stream.getTracks().map((track) => ({ kind: track.kind, readyState: track.readyState })));
  await observeFor(() => media.every((value) => value.stream.getTracks().length > 0 && value.stream.getTracks().every((track) => track.readyState === "ended")), 1500);
  const observedTracks = media.map((value) => value.stream.getTracks().map((track) => ({ kind: track.kind, readyState: track.readyState })));
  const checks = {
    controlledRequestObserved: requestCount > 0,
    everyLateTrackEnded: observedTracks.every((value) => value.length > 0 && value.every((track) => track.readyState === "ended")),
    noAnalyserCreatedAfterCancellation: ctx.controls.analyserCreations === analyserBefore,
    followInactive: followStats().active === false,
    requestCountRecorded: window.__TASK3_AUDIO__?.getUserMediaRequests === requestCount,
  };
  await closeSyntheticMedia(media);
  finish(ctx, Object.values(checks).every(Boolean), checks, { requestCount, analyserBefore, analyserAfter: ctx.controls.analyserCreations, tracks: observedTracks, immediateTracks: tracks });
}

async function followLoopRearm(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx);
  await compose(ctx, 1);
  await navigate(ctx, "学习模式", "learn");
  await action(ctx, "enable one-measure follow loop", () => button("⟳ 循环").click());
  await waitFor(() => ensembleTransport.getState().loop !== null, "follow loop enabled");
  await action(ctx, "set trainer start 0.75", () => select("#practice-trainer-start", "0.75"));
  await action(ctx, "set trainer target 1", () => select("#practice-trainer-target", "1"));
  await action(ctx, "set trainer step 0.05", () => select("#practice-trainer-step", "0.05"));
  await action(ctx, "start automatic rate trainer", () => aria("开始变速训练").click());
  await action(ctx, "activate follow with controlled synthetic oscillator", () => aria("开始跟弹").click());
  await waitFor(() => ctx.controls.mediaRequests.length > 0, "synthetic media request");
  await delay(150);
  const requestCount = ctx.controls.mediaRequests.length;
  const media = await resolveMediaRequests(ctx);
  const source = media[media.length - 1];
  await waitFor(() => followStats().listening, "synthetic follow listening");
  const names = new Map(Array.from({ length: 128 }, (_, midi) => [midiToName(midi), midi]));
  const driver = window.setInterval(() => {
    const playing = ensembleTransport.getState().status === "playing";
    const label = followStats().current;
    const midi = names.get(label.split(" ")[0] ?? "");
    if (midi != null) source.oscillator.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), source.context.currentTime);
    source.gain.gain.setTargetAtTime(playing && midi != null ? 0.2 : 0, source.context.currentTime, 0.005);
  }, 20);
  try {
    await play(ctx);
    await waitFor(() => followStats().hits >= 1, "one synthetic hit during playback", 20000);
    await action(ctx, "stop after first synthetic hit", () => transportStopButton().click());
    await waitFor(() => ensembleTransport.getState().status === "stopped", "stopped with cumulative follow state");
    const stopped = followStats();
    await delay(350);
    const stoppedLater = followStats();
    await play(ctx);
    await waitFor(() => followStats().hits > stopped.hits, "replay increases cumulative hits", 20000);
    await waitFor(() => {
      const text = document.querySelector<HTMLElement>(".practice-panel")?.innerText ?? "";
      return text.includes("成功循环 1") && ensembleTransport.getState().rate > 0.75;
    }, "first clean replay loop establishes the failure baseline", 45000);
    const replay = followStats();
    const replayTrainerText = document.querySelector<HTMLElement>(".practice-panel")?.innerText ?? "";
    await waitFor(() => {
      const text = document.querySelector<HTMLElement>(".practice-panel")?.innerText ?? "";
      return text.includes("成功循环 2") && ensembleTransport.getState().rate > 0.75;
    }, "two clean loops with automatic rate progression", 45000);
    const final = followStats();
    const transport = clone(ensembleTransport.getState());
    const trainerText = document.querySelector<HTMLElement>(".practice-panel")?.innerText ?? "";
    const parseFailures = (text: string) => {
      const match = text.match(/失败\s+(\d+)/);
      return match ? Number(match[1]) : Number.NaN;
    };
    const replayFailures = parseFailures(replayTrainerText);
    const finalFailures = parseFailures(trainerText);
    const checks = {
      syntheticInputOnly: media.length > 0 && media.every((value) => value.stream.getAudioTracks().length === 1),
      stopReplayPreservesHits: stopped.hits >= 1 && stoppedLater.hits === stopped.hits && replay.hits > stopped.hits,
      twoLoopsIncreaseCumulativeHits: final.hits >= replay.hits + 2,
      missesDoNotRegress: final.misses <= replay.misses,
      trainerFailuresDoNotIncrease: Number.isFinite(replayFailures) && finalFailures === replayFailures,
      twoCleanLoops: Number.isFinite(replayFailures) && finalFailures === replayFailures && trainerText.includes("成功循环 2"),
      automaticRateProgressed: transport.rate > 0.75 && trainerText.includes("成功循环 2"),
      noMicrophoneReacquisition: window.__TASK3_AUDIO__?.getUserMediaRequests === requestCount,
    };
    finish(ctx, Object.values(checks).every(Boolean), checks, { requestCount, stopped, stoppedLater, replay, finalStats: final, transport, replayTrainerText, trainerText, replayFailures, finalFailures });
  } finally {
    window.clearInterval(driver);
    await closeSyntheticMedia(media);
  }
}

async function sharedTransport(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx);
  const initial = transportDom();
  await play(ctx);
  await delay(400);
  const playingWorkspace = clone(ensembleTransport.getState());
  await navigate(ctx, "乐谱编辑", "score");
  await waitFor(() => {
    const state = ensembleTransport.getState();
    return state.status === "playing" && state.tick > playingWorkspace.tick;
  }, "playback continues across page switch", 2000);
  const playingScore = clone(ensembleTransport.getState());
  await waitFor(() => {
    const state = ensembleTransport.getState();
    return state.status === "playing" && state.tick > playingScore.tick;
  }, "score tick continuity", 2000);
  const laterScore = clone(ensembleTransport.getState());
  await pause(ctx);
  const pauseWallStart = Date.now();
  const paused = clone(ensembleTransport.getState());
  await delay(2200);
  const pausedLater = clone(ensembleTransport.getState());
  await action(ctx, "resume", () => transportNode().querySelector<HTMLButtonElement>("button")?.click());
  await waitFor(() => ensembleTransport.getState().status === "playing", "resume playing");
  await delay(400);
  const resumed = clone(ensembleTransport.getState());
  await pause(ctx);
  const beforeSeekCounts = audioCounts();
  // Tone's initialization probes intentionally start one-frame buffers outside the transport.
  const isCapabilityProbe = (source: AudioStart) => source.kind === "buffer" && (
    source.startStack.includes("testAudioBufferSourceNodeStartMethodOffsetClampingSupport") ||
    source.startStack.includes("testAudioScheduledSourceNodeStopMethodConsecutiveCallsSupport")
  );
  const capabilityProbes = clone((window.__TASK3_AUDIO__?.bufferStarts ?? []).filter(isCapabilityProbe));
  const beforeSeekSources = clone((window.__TASK3_AUDIO__?.bufferStarts ?? []).filter((source) =>
    source.kind === "buffer" && source.bufferDuration !== null && !isCapabilityProbe(source),
  ));
  const tick = 960;
  await seek(ctx, tick);
  const afterSeek = clone(ensembleTransport.getState());
  const resumeCounts = audioCounts();
  await action(ctx, "resume after exact paused seek", () => transportNode().querySelector<HTMLButtonElement>("button")?.click());
  await waitFor(() => ensembleTransport.getState().status === "playing", "playing after paused seek");
  await waitFor(() => (window.__TASK3_AUDIO__?.bufferStarts.length ?? 0) > resumeCounts.buffers, "post-seek real buffer starts");
  await delay(300);
  const resumedAfterSeek = clone(ensembleTransport.getState());
  const postSeekStarts = (window.__TASK3_AUDIO__?.bufferStarts ?? []).slice(resumeCounts.buffers);
  const settledSources = (window.__TASK3_AUDIO__?.bufferStarts ?? []).filter((source) => beforeSeekSources.some((old) => old.id === source.id));
  const preseedInactive = settledSources.length > 0 && settledSources.every((source) => source.active === false);
  await navigate(ctx, "学习模式", "learn");
  await waitFor(() => {
    const state = ensembleTransport.getState();
    return state.status === "playing" && state.tick > resumedAfterSeek.tick;
  }, "learn transport continuity", 2000);
  const learnContinuity = clone(ensembleTransport.getState());
  await navigate(ctx, "工作台", "workspace");
  const desktop = responsiveSnapshot();
  await navigate(ctx, "乐谱编辑", "score");
  const scoreDesktop = responsiveSnapshot();
  await navigate(ctx, "学习模式", "learn");
  const learnDesktop = responsiveSnapshot();
  await action(ctx, "stop", () => transportStopButton().click());
  const sameNode = transportNode() === window.__task3TransportNode;
  const checks = {
    realJasmineLoaded: ctx.state?.project?.title.includes("茉莉花") === true,
    oneTransportEveryPage: ctx.actions.filter((item) => String(item.label).startsWith("navigate")).every((item) => {
      const before = item.before as ReturnType<typeof snapshot>; const after = item.after as ReturnType<typeof snapshot>;
      return before.dom.transport.count === 1 && after.dom.transport.count === 1;
    }),
    sharedTransportNodeIdentity: sameNode && initial.sameNode !== false,
    playingAcrossSwitch: playingWorkspace.status === "playing" && playingScore.status === "playing" && playingScore.tick > playingWorkspace.tick,
    tickContinuity: laterScore.tick > playingScore.tick,
    pauseAtLeastTwoSeconds: Date.now() - pauseWallStart >= 2000 && pausedLater.tick === paused.tick,
    resumeFromPausedTick: resumed.status === "playing" && resumed.tick >= paused.tick && resumed.tick < paused.tick + 300,
    seekExactWhilePaused: afterSeek.status === "paused" && Math.abs(afterSeek.tick - tick) <= 2,
    seekRecordedRealStarts: postSeekStarts.length > 0 && postSeekStarts.every((source) => source.kind === "buffer"),
    preSeekSourcesInactive: preseedInactive,
    learnTransportContinuous: learnContinuity.status === "playing" && learnContinuity.tick > resumedAfterSeek.tick,
    desktopNoOverflow: desktop.noOverflow && scoreDesktop.noOverflow && learnDesktop.noOverflow,
    desktopButtonsNamed: desktop.allNamed && scoreDesktop.allNamed && learnDesktop.allNamed,
    getUserMediaZero: window.__TASK3_AUDIO__?.getUserMediaRequests === 0,
    noMockCamera: ctx.actions.every((item) => {
      const value = item.after as ReturnType<typeof snapshot>; return value.dom.videos === 0 && !/置信度|动作判定|confidence/i.test(value.dom.bodyText);
    }),
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { initial, playingWorkspace, playingScore, laterScore, paused, pausedLater, resumed, beforeSeekCounts, capabilityProbes, beforeSeekSources, afterSeek, resumeCounts, resumedAfterSeek, postSeekStarts, settledSources, tick, learnContinuity, desktop, scoreDesktop, learnDesktop });
}

function responsiveSnapshot() {
  const unnamed = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((item) => item.getClientRects().length > 0 && getComputedStyle(item).visibility !== "hidden" && getComputedStyle(item).display !== "none")
    .filter((item) => !(item.getAttribute("aria-label") ?? "").trim() && !item.textContent?.trim() && !item.title?.trim()).map((item) => item.outerHTML);
  return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, noOverflow: document.documentElement.scrollWidth <= innerWidth, allNamed: unnamed.length === 0, unnamed };
}

async function learning(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx);
  await play(ctx);
  await navigate(ctx, "学习模式", "learn");
  const learningPlayback = clone(ensembleTransport.getState());
  await waitFor(() => {
    const state = ensembleTransport.getState();
    return state.status === "playing" && state.tick > learningPlayback.tick;
  }, "learning playback continues across page switch", 2000);
  const learningContinuous = clone(ensembleTransport.getState());
  await navigate(ctx, "工作台", "workspace");
  await action(ctx, "open composer from workspace for learning score", () => button("✦ 创作").click());
  await action(ctx, "configure learning meter 3/4", () => select("#compose-meter", "3/4"));
  await action(ctx, "configure learning BPM 180", () => input("#compose-bpm", "180"));
  await action(ctx, "configure learning measures", () => input("#compose-measures", "2"));
  await action(ctx, "configure learning march style", () => select("#compose-style", "march"));
  await action(ctx, "generate short 3/4 multi-part learning score", () => button("生成乐谱").click());
  await waitFor(() => ctx.state?.project?.tracks.length === 2 && ctx.state.score?.time_sig.beats === 3, "learning composed score");
  await action(ctx, "close rule composer", () => aria("关闭创作面板").click());
  await navigate(ctx, "学习模式", "learn");
  const regions = domState().learningRegions;
  const clockLag = Number(new URLSearchParams(location.search).get("clockLag") ?? 0);
  if (Number.isFinite(clockLag) && clockLag > 0) window.__TASK3_PENDING_CLOCK_LAG_MS__ = Math.min(500, clockLag);
  await action(ctx, "enable metronome", () => button("♩ 节拍器").click());
  await waitFor(() => ensembleTransport.getState().metronome, "metronome enabled");
  const clickStart = window.__TASK3_CLICKS__?.length ?? 0;
  await play(ctx);
  await delay(1500);
  const clicks = (window.__TASK3_CLICKS__ ?? []).slice(clickStart)
    .filter((click) => click.note === "C6" || click.note === "C5");
  const frequencies = clicks.map((click) => click.note === "C6" ? 1046.502 : 523.251);
  const c6 = clicks.filter((click) => click.note === "C6").length;
  const c5 = clicks.filter((click) => click.note === "C5").length;
  const beatMap = clone(ctx.state?.beat ?? null);
  await action(ctx, "disable metronome", () => button("♩ 节拍器").click());
  await waitFor(() => !ensembleTransport.getState().metronome, "metronome disabled");
  const offCount = window.__TASK3_CLICKS__?.length ?? 0;
  await delay(1300);
  const noNewClicks = offCount === (window.__TASK3_CLICKS__?.length ?? 0);
  await navigate(ctx, "乐谱编辑", "score");
  const scoreHasMetronome = Boolean([...document.querySelectorAll("button")].find((item) => item.textContent?.includes("节拍器")));
  await navigate(ctx, "工作台", "workspace");
  const workspaceHasMetronome = Boolean([...document.querySelectorAll("button")].find((item) => item.textContent?.includes("节拍器")));
  await navigate(ctx, "学习模式", "learn");
  await action(ctx, "stop before isolated loop verification", () => transportStopButton().click());
  await waitFor(() => ensembleTransport.getState().status === "stopped", "stopped before loop controls");
  await action(ctx, "re-enable metronome for retention", () => button("♩ 节拍器").click());
  await waitFor(() => ensembleTransport.getState().metronome, "metronome re-enabled");
  await action(ctx, "enable learning loop", () => button("⟳ 循环").click());
  await waitFor(() => ensembleTransport.getState().loop !== null, "loop enabled");
  await action(ctx, "set real transport rate 0.75", () => select("#transport-rate", "0.75"));
  await action(ctx, "configure trainer start 0.75", () => select("#practice-trainer-start", "0.75"));
  await action(ctx, "configure trainer target 0.75", () => select("#practice-trainer-target", "0.75"));
  await action(ctx, "configure trainer step 0.05", () => select("#practice-trainer-step", "0.05"));
  await action(ctx, "start trainer at 0.75", () => aria("开始变速训练").click());
  await play(ctx);
  const loop = clone(ensembleTransport.getState().loop);
  const loopStart = loop?.startTick ?? -1;
  const loopEnd = loop?.endTick ?? -1;
  await waitFor(() => ensembleTransport.getState().tick > loopStart + 20, "advance beyond loop start", 10000);
  const beforeBoundary = clone(ensembleTransport.getState());
  const boundarySnapshotIndex = ctx.transportSnapshots.length;
  let boundaryEvidence: { previous: TransportState; returned: TransportState } | null = null;
  await waitFor(() => {
    const later = ctx.transportSnapshots.slice(boundarySnapshotIndex);
    for (let index = 1; index < later.length; index += 1) {
      const previous = later[index - 1].state;
      const returned = later[index].state;
      if (previous.tick > loopEnd - 40 && returned.tick <= loopStart + 8 && returned.status === "playing") {
        boundaryEvidence = { previous, returned };
        return true;
      }
    }
    return false;
  }, "cross loop boundary", 15000);
  const boundary = boundaryEvidence as { previous: TransportState; returned: TransportState } | null;
  const returned = clone(ensembleTransport.getState());
  await waitFor(() => [...document.querySelectorAll(".practice-stats")].some((item) => item.textContent?.includes("成功循环 1")), "one trainer completion");
  const stats = [...document.querySelectorAll(".practice-stats")].map((item) => item.textContent).find((text) => text?.includes("成功循环")) ?? "";
  await delay(500);
  const preserved = clone(ensembleTransport.getState());
  const expectedSpacing = 60 / 180;
  const checks = {
    fiveExactLearningRegions: regions.length === 5 && regions.every((region) => region.count === 1),
    noEditorOrProjectLibrary: (() => { const d = domState(); return d.forbidden.projects === 0 && d.forbidden.toolbar === 0 && d.forbidden.compose === 0 && d.forbidden.mixer === 0 && d.forbidden.editorTools === 0; })(),
    oneSharedTransport: domState().transport.count === 1 && transportNode() === window.__task3TransportNode,
    learningPlaybackContinuous: learningPlayback.status === "playing" && learningContinuous.status === "playing" && learningContinuous.tick > learningPlayback.tick,
    realMetronomeC6C5Order: [1046.502, 523.251, 523.251].every((expected, index) => Math.abs((frequencies[index] ?? 0) - expected) < 2),
    metronomeThreeFourAccent: c6 >= 2 && c5 >= 1,
    metronomeClicksForwardTime: clicks.length > 0 && clicks.every((click) => typeof click.time === "number" && Number.isFinite(click.time)),
    metronomeClickTimesMonotonic: clicks.length > 0 && clicks.every((click, index) => index === 0 || click.time! > clicks[index - 1].time!),
    tempoMapMiddleScheduled: clicks.length >= 3 && clicks.every((click, index) => {
      if (index === 0) return true;
      const previous = clicks[index - 1];
      return click.time !== null && previous.time !== null && Math.abs(click.time - previous.time - expectedSpacing) < 1e-6;
    }) && ctx.state?.project?.tempoMap[0]?.tick === 0 && (beatMap?.downbeats.length ?? 0) > 1 && ctx.state?.project?.tempoMap[0]?.bpm === 180,
    metronomeOffSilent: noNewClicks,
    noGlobalMetronomeOutsideLearning: !scoreHasMetronome && !workspaceHasMetronome,
    loopAndRateReal: loop !== null && returned.loop !== null && returned.rate === 0.75 && preserved.rate === 0.75 && preserved.metronome === true && preserved.loop?.startTick === loopStart && preserved.loop?.endTick === loopEnd,
    loopReturnedToStart: boundary !== null && Math.abs(boundary.returned.tick - loopStart) <= 8,
    crossedBoundary: boundary !== null && beforeBoundary.tick > loopStart,
    oneTrainerCompletion: stats.includes("成功循环 1") && !stats.includes("成功循环 2"),
    microphoneFollowNotEnabled: document.querySelector('button[aria-label="开始跟弹"]')?.getAttribute("aria-pressed") === "false",
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { regions, learningPlayback, learningContinuous, clicks, frequencies, c6, c5, beatMap, expectedSpacing, offCount, noNewClicks, scoreHasMetronome, workspaceHasMetronome, loop, beforeBoundary, boundaryEvidence, returned, preserved, stats });
}

async function loopReconciliation(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx, false);
  await navigate(ctx, "学习模式", "learn");
  let loopEmissionCount = 0;
  const unsubscribe = ensembleTransport.subscribe((snapshot) => {
    if (snapshot.type === "state" && snapshot.state.loop !== null) loopEmissionCount += 1;
  });
  try {
    await action(ctx, "enable loop for reconciliation", () => button("⟳ 循环").click());
    await waitFor(() => ensembleTransport.getState().loop !== null, "reconciliation loop enabled");
    await delay(250);
  } finally {
    unsubscribe();
  }
  const initialLoop = clone(ensembleTransport.getState().loop);
  const measureCount = ctx.state?.score?.parts[0]?.measures.length ?? 0;
  if (!initialLoop || measureCount < 4) throw new Error("Jasmine loop fixture is incomplete");

  await action(ctx, "select measures 2 through 3", () => {
    select("#practice-loop-to", "3");
    select("#practice-loop-from", "2");
  });
  await waitFor(() => {
    const from = document.querySelector<HTMLSelectElement>("#practice-loop-from")?.value;
    const to = document.querySelector<HTMLSelectElement>("#practice-loop-to")?.value;
    return from === "2" && to === "3" && ensembleTransport.getState().loop !== null;
  }, "explicit loop range applied");
  const stableLoop = clone(ensembleTransport.getState().loop);

  await navigate(ctx, "乐谱编辑", "score");
  await selectJianpuNote(ctx, 0);
  await action(ctx, "shift first note without changing duration", () => button("♯ +1").click());
  await waitFor(() => ctx.state?.history.length === 1, "pitch edit recorded");
  const afterPitch = clone(ensembleTransport.getState().loop);
  await action(ctx, "undo pitch edit", () => button("撤销").click());
  await waitFor(() => ctx.state?.history.length === 0 && ctx.state?.future.length === 1, "pitch edit undone");
  const afterUndo = clone(ensembleTransport.getState().loop);
  await action(ctx, "redo pitch edit", () => button("重做").click());
  await waitFor(() => ctx.state?.history.length === 1 && ctx.state?.future.length === 0, "pitch edit redone");
  const afterRedo = clone(ensembleTransport.getState().loop);

  await navigate(ctx, "学习模式", "learn");
  await action(ctx, "select final measure as loop range", () => {
    select("#practice-loop-to", String(measureCount));
    select("#practice-loop-from", String(measureCount));
  });
  const durationBeforeDelete = projectDurationTick(ctx.state?.project ?? null);
  await waitFor(() => {
    const loop = ensembleTransport.getState().loop;
    return loop !== null && loop.endTick === durationBeforeDelete && durationBeforeDelete > 0;
  }, "final-measure loop reaches project duration");
  const beforeDeleteLoop = clone(ensembleTransport.getState().loop);
  await navigate(ctx, "乐谱编辑", "score");
  await selectJianpuNote(ctx, -1);
  await action(ctx, "delete final note to shorten project", () => button("删除").click());
  const durationAfterDelete = projectDurationTick(ctx.state?.project ?? null);
  await waitFor(() => ctx.state?.history.length === 2 && durationAfterDelete < durationBeforeDelete, "project shortened by final-note deletion");
  await waitFor(() => {
    const loop = ensembleTransport.getState().loop;
    return loop !== null && loop.endTick === durationAfterDelete && loop.endTick < (beforeDeleteLoop?.endTick ?? 0);
  }, "loop end clamped to shortened duration");
  const afterDeleteLoop = clone(ensembleTransport.getState().loop);
  await action(ctx, "undo final-note deletion", () => button("撤销").click());
  await waitFor(() => ctx.state?.history.length === 1 && projectDurationTick(ctx.state?.project ?? null) === durationBeforeDelete, "deletion undone");
  await waitFor(() => {
    const loop = ensembleTransport.getState().loop;
    return loop !== null && loop.endTick === durationBeforeDelete;
  }, "loop end restored with project duration");
  const afterDeleteUndo = clone(ensembleTransport.getState().loop);
  await action(ctx, "redo final-note deletion", () => button("重做").click());
  await waitFor(() => ctx.state?.history.length === 2 && projectDurationTick(ctx.state?.project ?? null) === durationAfterDelete, "deletion redone");
  await waitFor(() => {
    const loop = ensembleTransport.getState().loop;
    return loop !== null && loop.endTick === durationAfterDelete;
  }, "loop end clamped again after redo");
  const afterDeleteRedo = clone(ensembleTransport.getState().loop);

  await navigate(ctx, "工作台", "workspace");
  await action(ctx, "replace Jasmine with public Twinkle", () => select("公版曲库", "twinkle"));
  await waitFor(() => ctx.state?.project?.title === "小星星" && ensembleTransport.getState().loop === null, "public song replacement clears loop");
  const afterSongLoop = clone(ensembleTransport.getState().loop);
  await action(ctx, "save Twinkle for real restore", () => button("保存").click());
  await waitFor(() => ctx.state?.saveState.status === "saved", "Twinkle saved");
  await navigate(ctx, "学习模式", "learn");
  const twinkleMeasureCount = ctx.state?.score?.parts[0]?.measures.length ?? 0;
  const songRangeReset = document.querySelector<HTMLButtonElement>('button[aria-label="循环全曲"]')?.getAttribute("aria-pressed") === "true"
    && document.querySelector<HTMLSelectElement>("#practice-loop-from")?.value === "1"
    && document.querySelector<HTMLSelectElement>("#practice-loop-to")?.value === String(twinkleMeasureCount);

  await action(ctx, "enable explicit loop before project restore", () => {
    button("⟳ 循环").click();
  });
  await waitFor(() => ensembleTransport.getState().loop !== null, "loop enabled before restore");
  await action(ctx, "set explicit range before project restore", () => {
    select("#practice-loop-to", "2");
    select("#practice-loop-from", "1");
  });
  await waitFor(() => document.querySelector<HTMLSelectElement>("#practice-loop-from")?.value === "1" && document.querySelector<HTMLSelectElement>("#practice-loop-to")?.value === "2", "explicit restore loop range");
  await navigate(ctx, "工作台", "workspace");
  await action(ctx, "open saved project library", () => button("打开作品库").click());
  await waitFor(() => document.querySelectorAll(".project-row").length === 1, "saved Twinkle row");
  await action(ctx, "restore saved Twinkle with loop active", () => aria("打开作品 小星星").click());
  await waitFor(() => ensembleTransport.getState().loop === null && ctx.state?.history.length === 0, "project restore clears loop and edit history");
  await navigate(ctx, "学习模式", "learn");
  const restoredLoop = clone(ensembleTransport.getState().loop);
  const restoreRangeReset = document.querySelector<HTMLButtonElement>('button[aria-label="循环全曲"]')?.getAttribute("aria-pressed") === "true"
    && document.querySelector<HTMLSelectElement>("#practice-loop-from")?.value === "1"
    && document.querySelector<HTMLSelectElement>("#practice-loop-to")?.value === String(twinkleMeasureCount);
  const sameLoop = (left: TransportState["loop"], right: TransportState["loop"]) => left !== null && right !== null
    && left.startTick === right.startTick && left.endTick === right.endTick;
  const checks = {
    loopPublishesOnceWhenEnabled: loopEmissionCount === 1,
    pitchEditPreservesLoop: sameLoop(stableLoop, afterPitch),
    undoPreservesLoop: sameLoop(stableLoop, afterUndo),
    redoPreservesLoop: sameLoop(stableLoop, afterRedo),
    deletionShortensProject: durationAfterDelete < durationBeforeDelete,
    deletionClampsLoop: afterDeleteLoop !== null && afterDeleteLoop.endTick === durationAfterDelete,
    deletionUndoRestoresLoop: sameLoop(beforeDeleteLoop, afterDeleteUndo),
    deletionRedoReclampsLoop: afterDeleteRedo !== null && afterDeleteRedo.endTick === durationAfterDelete,
    songReplacementClearsLoop: afterSongLoop === null,
    songReplacementResetsRange: songRangeReset,
    restoreClearsLoop: restoredLoop === null,
    restoreResetsRange: restoreRangeReset,
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, {
    loopEmissionCount, initialLoop, stableLoop, afterPitch, afterUndo, afterRedo,
    durationBeforeDelete, durationAfterDelete, beforeDeleteLoop, afterDeleteLoop,
    afterDeleteUndo, afterDeleteRedo, afterSongLoop, twinkleMeasureCount,
    songRangeReset, restoredLoop, restoreRangeReset,
  });
}

async function selectJianpuNote(ctx: HarnessContext, index = 0): Promise<void> {
  await action(ctx, "select Jianpu view", () => button("简谱").click());
  await waitFor(() => document.querySelectorAll(".card svg g rect[fill='transparent']").length > 0, "Jianpu note hit targets");
  const notes = [...document.querySelectorAll<SVGGElement>(".card svg g:has(rect[fill='transparent'])")];
  const note = index < 0 ? notes[notes.length + index] : notes[index];
  if (!note) throw new Error(`Jianpu note missing: ${index}`);
  await action(ctx, `click Jianpu note ${index < 0 ? notes.length + index : index}`, () => { note.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await waitFor(() => ctx.state?.selection !== null && ctx.state?.selection !== undefined, "note selected");
}

async function selectFirstNote(ctx: HarnessContext): Promise<void> {
  await selectJianpuNote(ctx, 0);
}

async function mixer(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx);
  await compose(ctx, 2);
  await navigate(ctx, "乐谱编辑", "score");
  const track = required(ctx.state?.project?.tracks[0], "first composed track");
  const mixerPresent = Boolean(document.querySelector(".mixer-panel"));
  await action(ctx, `mute ${track.name} before playback`, () => aria(`${track.name} 静音`).click());
  await waitFor(() => ctx.state?.project?.tracks[0]?.mixer.mute === true, "track muted");
  const mutedStateEvidence = clone(ctx.state?.project?.tracks[0]?.mixer ?? null);
  const mutedEventBaseline = ctx.events.length;
  await play(ctx);
  await delay(700);
  const mutedEventCount = ctx.events.slice(mutedEventBaseline).filter((item) => item.event.trackId === track.id).length;
  await action(ctx, `unmute ${track.name}`, () => aria(`${track.name} 静音`).click());
  await waitFor(() => ctx.state?.project?.tracks[0]?.mixer.mute === false, "track unmuted");
  const unmuteAt = performance.now();
  const otherTrack = required(ctx.state?.project?.tracks[1], "second composed track");
  await action(ctx, `isolate unmuted track by muting ${otherTrack.name}`, () => aria(`${otherTrack.name} 静音`).click());
  await waitFor(() => ctx.state?.project?.tracks[1]?.mixer.mute === true, "other track muted for source isolation");
  await delay(350);
  const bufferBefore = window.__TASK3_AUDIO__?.bufferStarts.length ?? 0;
  await waitFor(() => ctx.events.some((item) => item.event.trackId === track.id && item.at >= unmuteAt), "later unmuted event");
  await waitFor(() => (window.__TASK3_AUDIO__?.bufferStarts.length ?? 0) > bufferBefore, "later real buffer start");
  const laterStarts = (window.__TASK3_AUDIO__?.bufferStarts ?? []).slice(bufferBefore);
  await selectFirstNote(ctx);
  const beforeEdit = clone(ensembleTransport.getState());
  const editEventCount = ctx.events.length;
  const buffersBeforeEdit = window.__TASK3_AUDIO__?.bufferStarts.length ?? 0;
  const transportBeforeEditIndex = ctx.transportSnapshots.length;
  const stateBeforeEditIndex = ctx.stateSnapshots.length;
  await action(ctx, "structural note pitch edit", () => button("♯ +1").click());
  const stopped = clone(ensembleTransport.getState());
  await waitFor(() => ctx.state?.history.length === 1 && stopped.status === "stopped", "structural edit history and stop");
  const stopTrace = ctx.transportSnapshots.slice(transportBeforeEditIndex).find((item) => item.state.status === "stopped");
  const replacementTrace = ctx.stateSnapshots.slice(stateBeforeEditIndex).find((item) => item.historyLength === 1);
  const stoppedBeforeReplacement = stopTrace !== undefined && replacementTrace !== undefined && stopTrace.at <= replacementTrace.at;
  await delay(1400);
  const noOldEvents = ctx.events.length === editEventCount;
  const noOldAudio = (window.__TASK3_AUDIO__?.bufferStarts.length ?? 0) === buffersBeforeEdit;
  await navigate(ctx, "工作台", "workspace");
  const workspaceMixerAbsent = document.querySelectorAll(".mixer-panel").length === 0;
  const workspaceMixerEntry = button("进入混音").textContent?.includes("混音") === true;
  const checks = {
    realMultiPartScore: (ctx.state?.project?.tracks.length ?? 0) === 2,
    editorMixerPresent: mixerPresent,
    initiallyMutedTrackSilent: mutedStateEvidence?.mute === true && mutedEventCount === 0,
    realMuteApplied: mutedStateEvidence?.mute === true && ctx.state?.project?.tracks[0]?.mixer.mute === false,
    laterUnmutedEvent: ctx.events.some((item) => item.event.trackId === track.id && item.at >= unmuteAt),
    laterRealBufferStarts: laterStarts.length > 0 && laterStarts.every((start) => start.kind === "buffer"),
    transportStoppedBeforeReplacement: stopped.status === "stopped" && stopped.tick === 0 && stoppedBeforeReplacement,
    oldEventsDidNotContinue: noOldEvents,
    oldAudioDidNotContinue: noOldAudio,
    structuralEditApplied: ctx.state?.history.length === 1,
    workspaceOnlyMixerEntry: workspaceMixerEntry,
    workspaceMixerAbsent,
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { track, mutedStateEvidence, mutedEventCount, unmuteAt, laterStarts, beforeEdit, stopped, stopTrace, replacementTrace, stoppedBeforeReplacement, editEventCount, noOldEvents, noOldAudio, workspaceMixerAbsent, workspaceMixerEntry });
}

async function projects(ctx: HarnessContext): Promise<void> {
  const repository = createProjectRepository({ local: ctx.db });
  const now = "2026-11-28T00:00:00.000Z";
  for (const [id, title, bpm] of [["task3-alpha", "Task3 Alpha", 100], ["task3-zulu", "Task3 Zulu", 120]] as const) {
    const score = composeScore({ mode: "major", tonic: 60, bpm, beats: 3, beatType: 4, measures: 1, style: "march", seed: id === "task3-alpha" ? 3 : 4 });
    const generated = musicalScoreToProject(score, { beats: [0], downbeats: [0], bpm, beats_per_bar: 3 }, "guitar", { id, title, now });
    await repository.save(generated.project);
  }
  await waitFor(() => document.querySelector(".projects-view") !== null, "workspace for legacy deep link");
  const normalized = document.querySelector(".shell-root")?.classList.contains("shell-view-workspace") === true && Boolean(document.querySelector(".projects-view"));
  const legacyHash = location.hash;
  await waitFor(() => document.querySelectorAll(".project-row").length === 2, "seeded library rows");
  await action(ctx, "search Task3 Alpha", () => input("搜索作品", "Task3 Alpha"));
  await waitFor(() => document.querySelectorAll(".project-row").length === 1, "search filters one project");
  const searchTitle = document.querySelector(".project-row strong")?.textContent ?? "";
  await action(ctx, "sort by title", () => select("作品排序", "title"));
  await action(ctx, "clear search", () => input("搜索作品", ""));
  await waitFor(() => document.querySelectorAll(".project-row").length === 2, "clear search");
  const sortedTitles = [...document.querySelectorAll(".project-row strong")].map((item) => item.textContent);
  await action(ctx, "open Task3 Zulu", () => aria("打开作品 Task3 Zulu").click());
  await waitFor(() => ctx.state?.project?.id === "task3-zulu", "open real repository project");
  await action(ctx, "save opened project through UI", () => button("保存").click());
  await waitFor(() => ctx.state?.saveState.status === "saved", "UI save complete");
  await action(ctx, "open internal library", () => button("打开作品库").click());
  await waitFor(() => document.querySelectorAll(".project-row").length === 2, "library reopened");
  await action(ctx, "request delete Task3 Alpha", () => aria("删除作品 Task3 Alpha").click());
  await action(ctx, "confirm delete Task3 Alpha", () => aria("确认删除作品 Task3 Alpha").click());
  await waitFor(async () => (await ctx.db.list()).length === 1 && (await ctx.db.load("task3-alpha")) === null, "repository delete complete");
  const remaining = await ctx.db.list();
  const checks = {
    seededThroughRealRepository: remaining.length === 1 && remaining[0]?.id === "task3-zulu",
    legacyProjectsNormalizedToWorkspace: normalized && legacyHash.includes("view=projects"),
    internalLibrarySearch: searchTitle === "Task3 Alpha",
    internalLibrarySort: sortedTitles.join(",") === "Task3 Alpha,Task3 Zulu",
    internalLibraryOpen: ctx.state?.project?.id === "task3-zulu",
    keyboardIndependentUiSave: ctx.state?.saveState.localSaved === true,
    internalLibraryDelete: remaining.length === 1 && remaining[0]?.id === "task3-zulu",
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { searchTitle, sortedTitles, remaining, finalHash: location.hash });
}

async function responsive(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx, false);
  const page = ctx.scenario === "t3-workspace-390" ? "workspace" : ctx.scenario === "t3-score-390" ? "score" : "learn";
  if (page !== "workspace") await navigate(ctx, page === "score" ? "乐谱编辑" : "学习模式", page);
  await delay(800);
  const measured = responsiveSnapshot();
  const checks = {
    correct390Viewport: innerWidth === 390 && innerHeight === 844,
    noPageHorizontalOverflow: measured.scrollWidth <= innerWidth,
    allVisibleButtonsNamed: measured.allNamed,
    oneSharedTransport: domState().transport.count === 1,
    getUserMediaZero: window.__TASK3_AUDIO__?.getUserMediaRequests === 0,
    noVideo: domState().videos === 0,
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { page, measured, dom: domState() });
}

async function keyboardCamera(ctx: HarnessContext): Promise<void> {
  await loadDemo(ctx);
  window.__TASK3_KEYBOARD_READY__ = "space";
  await waitFor(() => window.__TASK3_KEYBOARD_DONE__ === true, "runner real Space key");
  await waitFor(() => ensembleTransport.getState().status === "playing", "Space started playback");
  const afterSpace = clone(ensembleTransport.getState());
  window.__TASK3_KEYBOARD_READY__ = "save";
  await waitFor(() => window.__TASK3_SAVE_DONE__ === true, "runner real Ctrl+S key");
  const afterSave = ctx.state?.saveState;
  window.__TASK3_KEYBOARD_READY__ = "pause";
  await waitFor(() => window.__TASK3_PAUSE_DONE__ === true, "runner second real Space key");
  await waitFor(() => ensembleTransport.getState().status === "paused", "Space paused playback");
  await navigate(ctx, "学习模式", "learn");
  const cameraText = document.querySelector(".learning-camera")?.textContent ?? "";
  const checks = {
    spaceStartedRealTransport: afterSpace.status === "playing",
    ctrlSSavedRealProject: afterSave?.localSaved === true && (await ctx.db.list()).length === 1,
    spacePausedRealTransport: ensembleTransport.getState().status === "paused",
    cameraExplicitlyDisabled: cameraText.includes("将在独立教练阶段启用") && cameraText.includes("当前不请求摄像头"),
    getUserMediaZero: window.__TASK3_AUDIO__?.getUserMediaRequests === 0,
    noMockVideo: document.querySelectorAll("video").length === 0,
    noMockConfidenceOrAction: !/置信度|confidence|动作判定|mock video/i.test(document.body.innerText),
    noMicrophoneFollow: document.querySelector('button[aria-label="开始跟弹"]')?.getAttribute("aria-pressed") === "false",
  };
  finish(ctx, Object.values(checks).every(Boolean), checks, { afterSpace, afterSave, cameraText, dom: domState() });
}

async function run(ctx: HarnessContext): Promise<void> {
  try {
    if (!SCENARIOS.includes(ctx.scenario as typeof SCENARIOS[number])) throw new Error(`unknown Task3 scenario ${ctx.scenario}`);
    switch (ctx.scenario) {
      case "t3-shared-transport": await sharedTransport(ctx); break;
      case "t3-learning-metronome-loop": await learning(ctx); break;
      case "t3-mixer-structural-stop": await mixer(ctx); break;
      case "t3-projects": await projects(ctx); break;
      case "t3-workspace-390": case "t3-score-390": case "t3-learn-390": await responsive(ctx); break;
      case "t3-keyboard-camera": await keyboardCamera(ctx); break;
      case "t3-save-remote-error": case "t3-save-local-error": await saveError(ctx); break;
      case "t3-save-library-refresh": await saveLibraryRefresh(ctx); break;
      case "t3-follow-pending-cancel": await followPendingCancel(ctx); break;
      case "t3-follow-loop-rearm": await followLoopRearm(ctx); break;
      case "t3-loop-reconciliation": await loopReconciliation(ctx); break;
    }
  } catch (error) {
    finish(ctx, false, { harnessError: error instanceof Error ? error.message : String(error) }, { stage: "scenario exception" }, error instanceof Error ? error.message : String(error));
  }
}

async function cleanup(): Promise<void> {
  delete window.__TASK2_CLEANUP_ERROR__;
  try {
    const name = sessionStorage.getItem("task3-db-name");
    if (name) await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error("deleteDatabase failed"));
      request.onblocked = () => reject(new Error("deleteDatabase blocked"));
    });
    localStorage.clear();
    sessionStorage.clear();
    window.__TASK2_CLEANED__ = true;
  } catch (error) {
    window.__TASK2_CLEANUP_ERROR__ = error instanceof Error ? error.message : String(error);
  }
}

function Harness({ runtime, scenario }: { runtime: WorkbenchRuntime; scenario: string }) {
  const stable = useMemo(() => runtime, [runtime]);
  return <><Workbench runtime={stable} /><pre id="task3-results" data-scenario={scenario} style={{ position: "fixed", right: 8, top: 8, zIndex: 100, maxWidth: 480, maxHeight: 180, overflow: "auto", background: "white", border: "1px solid #333", fontSize: 11 }} /></>;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  if (params.get("cleanup") === "1") { await cleanup(); return; }
  const scenario = required(params.get("scenario"), "scenario query");
  const dbName = `task3-${scenario}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  sessionStorage.setItem("task3-db-name", dbName);
  window.__TASK3_DB_NAME__ = dbName;
  if (scenario === "t3-projects") location.hash = "#studio?instrument=guitar&view=projects";
  else if (!location.hash.startsWith("#studio")) location.hash = "#studio?instrument=guitar&view=workspace";
  localStorage.removeItem("sw-project");
  localStorage.removeItem("sw-view");
  localStorage.setItem("sw-view", "workspace");
  const db = createProjectDb({ dbName });
  const controls: HarnessControls = {
    remoteError: scenario === "t3-save-remote-error" ? "Task3 controlled remote sync failure" : null,
    localSaveError: scenario === "t3-save-local-error" ? "Task3 controlled local persistence failure" : null,
    remoteCalls: 0,
    mediaRequests: [],
    analyserCreations: 0,
  };
  const ctx: HarnessContext = { scenario, dbName, db, controls, state: null, saveStates: [], actions: [], transportSnapshots: [], stateSnapshots: [], events: [] };
  window.__TASK3_CONTEXT__ = ctx;
  if (scenario.startsWith("t3-follow-")) {
    navigator.mediaDevices.getUserMedia = () => {
      if (window.__TASK3_AUDIO__) window.__TASK3_AUDIO__.getUserMediaRequests += 1;
      return new Promise<MediaStream>((resolve) => controls.mediaRequests.push({ resolve, settled: false }));
    };
    const createAnalyser = AudioContext.prototype.createAnalyser;
    AudioContext.prototype.createAnalyser = function (this: AudioContext) {
      controls.analyserCreations += 1;
      return createAnalyser.call(this);
    };
  }
  const observeKeyboard = (event: KeyboardEvent) => {
    const phase = window.__TASK3_KEYBOARD_READY__;
    const isSpace = event.code === "Space" && (phase === "space" || phase === "pause");
    const isSave = event.ctrlKey && event.code === "KeyS" && phase === "save";
    if (!isSpace && !isSave) return;
    const before = snapshot(ctx);
    const label = isSave ? "CDP Ctrl+S" : phase === "pause" ? "CDP Space pause" : "CDP Space play";
    void delay(100).then(() => {
      ctx.actions.push({ label, trusted: event.isTrusted, defaultPrevented: event.defaultPrevented, before, after: snapshot(ctx) });
      if (isSave) window.__TASK3_SAVE_DONE__ = ctx.state?.saveState.status === "saved";
      else if (phase === "pause") window.__TASK3_PAUSE_DONE__ = ensembleTransport.getState().status === "paused";
      else window.__TASK3_KEYBOARD_DONE__ = ensembleTransport.getState().status === "playing";
    });
  };
  document.addEventListener("keydown", observeKeyboard, true);
  window.__TASK3_STATE__ = clone(ensembleTransport.getState());
  ensembleTransport.subscribe((value: TransportSnapshot) => {
    if (value.type === "state") {
      const state = clone(value.state);
      window.__TASK3_STATE__ = state;
      ctx.transportSnapshots.push({ at: performance.now(), state });
    } else if (value.type === "eventstart") ctx.events.push({ at: performance.now(), event: clone(value.event) });
  });
  let previousPoll = "";
  const pollTransport = window.setInterval(() => {
    const state = clone(ensembleTransport.getState());
    const identity = JSON.stringify(state);
    if (identity === previousPoll) return;
    previousPoll = identity;
    ctx.transportSnapshots.push({ at: performance.now(), state });
  }, 50);
  window.addEventListener("pagehide", () => window.clearInterval(pollTransport), { once: true });
  const runtimeDb: ProjectDb = controls.localSaveError ? {
    ...db,
    save: async () => { throw new Error(controls.localSaveError ?? "Task3 controlled local persistence failure"); },
  } : db;
  const runtime: WorkbenchRuntime = {
    localDb: runtimeDb,
    onStateChange: (state) => {
      ctx.state = clone(state);
      ctx.stateSnapshots.push({ at: performance.now(), historyLength: state.history.length, selection: clone(state.selection) });
    },
    onSaveStateChange: (state) => {
      ctx.saveStates.push(clone(state));
      if (window.__TASK3_KEYBOARD_READY__ === "save" && state.status === "saved") window.__TASK3_SAVE_DONE__ = true;
    },
    fetchScore: async () => { throw new Error("Task3 harness must not use transcription API"); },
    fetchFingering: async () => [],
    fetchProject: async () => null,
    postProject: async (project) => {
      controls.remoteCalls += 1;
      if (controls.remoteError) throw new Error(controls.remoteError);
      return { id: project.id, updatedAt: project.updatedAt };
    },
  };
  const root = createRoot(document.getElementById("root")!);
  root.render(<StrictMode><Harness runtime={runtime} scenario={scenario} /></StrictMode>);
  await delay(100);
  await run(ctx);
}

void boot();
