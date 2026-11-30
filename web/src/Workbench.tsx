import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { C } from "./theme";
import AppShell from "./components/AppShell";
import Header, { type View } from "./components/Header";
import PanelLoading from "./components/PanelLoading";
import Waveform from "./components/Waveform";
import Toolbar from "./components/Toolbar";
import EditPanel from "./components/EditPanel";
import FingeringPanel from "./components/FingeringPanel";
import FollowPanel from "./components/FollowPanel";
import PracticePanel from "./components/PracticePanel";
import ProjectsView from "./components/ProjectsView";
import NoteSprite from "./components/NoteSprite";
import { SoundRings } from "./components/AccentMotifs";

// Phase 8 代码分割：3D 舞台（three/@react-three）与乐谱渲染（vexflow）按需动态加载，
// 主包不再携带重型 vendor；Suspense 期间保留实色 loading 占位。
const InstrumentStage = lazy(() => import("./components/InstrumentStage"));
const ScoreWorkspace = lazy(() => import("./components/ScoreWorkspace"));
import type { FollowState } from "./lib/follow";
import { useFollow } from "./lib/useFollow";
import { loopBounds, resolveLoopTicks, type LoopRange } from "./lib/practiceLoop";
import { initTrainer, type TrainerConfig } from "./lib/practiceTrainer";
import { advanceLoopFollow } from "./lib/followLoop";
import { fetchScore, fetchFingering, fetchMusicXml, fetchProject, postProject } from "./lib/api";
import { planLegacyMigration } from "./lib/projectStorage";
import { decodeToMonoWav, computePeaks } from "./lib/waveform";
import { createMicRecorder, type MicRecorder, type RecorderState } from "./lib/recorder";
import { playNote, preloadInstrument, setVolume, setTonePreset } from "./lib/player";
import { playDrumSample } from "./lib/sampleBank";
import { drumGmMidi } from "./lib/drumKit";
import type { TonePreset } from "./lib/tonePresets";
import { shiftPitch, cycleDuration, deleteElement, editKey, flatElementIndex, createElement, insertElement, setPitch, setTimeSignature, setKeySignature, addMeasure, deleteMeasure, insertionPosition, selectionAfterElementDeletion, selectionAfterMeasureDeletion, remapEditedKeys, clampSelection, captureEditSnapshot, undoEditSnapshot, redoEditSnapshot, type EditedKeyRemap, type EditSnapshot } from "./score/scoreEdit";
import { jasmineScore, jasmineAudio, JASMINE_BPM } from "./score/jasmine";
import { LIBRARY_SONGS, libraryAudio, libraryScore, librarySong } from "./score/librarySongs";
import { beatInfoForLocalSong, fetchLocalLibraryIndex, fetchLocalSongAsset, type LocalSongSummary } from "./score/localLibrary";
import ComposePanel from "./components/ComposePanel";
import MixerPanel from "./components/MixerPanel";
import { composeScore, composeAudio, DEFAULT_COMPOSE_PARAMS, type ComposeParams } from "./lib/composer";
import { musicalScoreToProject, projectToMusicalScore, type MusicProject, type TrackMixer } from "./lib/musicIr";
import { secondsToTick, tickToSeconds } from "./lib/ensembleTransport";
import { getProjectDb, selectMostRecentProject, type ProjectDb, type ProjectSummary } from "./lib/projectDb";
import { createProjectRepository, type ProjectSaveState } from "./features/projects/ProjectRepository";
import { deriveProjectView } from "./features/projects/mergeProjectView";
import { useProjectLibrary } from "./features/projects/useProjectLibrary";
import { createProjectRestoreGuard } from "./features/projects/projectRestoreGuard";
import WorkspaceHome from "./features/projects/WorkspaceHome";
import LearningWorkspace from "./features/learning/LearningWorkspace";
import { scheduleLoopRate, usePlaybackController, type PlaybackController } from "./features/playback/usePlaybackController";
import TransportBar from "./features/playback/TransportBar";
import type { MusicalScore, BeatInfo, ElementFingering } from "./types";
import { isTranscriptionInstrument, INSTRUMENT_NAMES, type Instrument } from "./lib/instrument";
import { bassUnsupportedMessage, canPlayBassMidi } from "./lib/bass";
import { projectToMidi, scoreToMidi } from "./lib/midi";
import { SITE_DEMO, siteCapabilities, buildStudioHash, resolveStudioSelection, type StudioSelection } from "./lib/siteMode";
import { measureLabel, measureProgress } from "./lib/measureProgress";
import jasmineFingering from "./score/jasmineFingering.json";

export type { Instrument } from "./lib/instrument";
export type Status = "idle" | "loading" | "ready" | "error";

export interface WorkbenchStateSnapshot {
  project: MusicProject | null;
  score: MusicalScore | null;
  beat: BeatInfo | null;
  fingering: ElementFingering[][];
  history: MusicalScore[];
  future: MusicalScore[];
  editedKeys: string[];
  selection: { p: number; m: number; e: number } | null;
  status: Status;
  errorMsg: string;
  projectsError: string | null;
  saveState: ProjectSaveState;
  file: { name: string; size: number; type: string; lastModified: number } | null;
}

export interface WorkbenchRuntime {
  localDb?: ProjectDb;
  onStateChange?: (state: WorkbenchStateSnapshot) => void;
  onSaveStateChange?: (state: ProjectSaveState) => void;
  onSynchronousEditState?: (edit: "hash" | "undo" | "redo", state: ProjectSaveState) => void;
  fetchScore?: typeof fetchScore;
  fetchFingering?: typeof fetchFingering;
  fetchProject?: typeof fetchProject;
  postProject?: typeof postProject;
}

interface WorkbenchProps {
  runtime?: WorkbenchRuntime;
}

const GRID: Record<View, string> = {
  workspace: "minmax(0, 1fr) minmax(0, 1fr)",
  score: "minmax(0, 0.38fr) minmax(0, 0.62fr)",
  learn: "minmax(0, 0.62fr) minmax(0, 0.38fr)",
};

function normalizeSelection(hash: string, saved: string | null): Omit<StudioSelection, "view"> & { view: View; projectsOpen: boolean } {
  const selection = resolveStudioSelection(
    hash,
    saved === "workspace" || saved === "score" || saved === "learn" || saved === "projects" ? saved : "workspace",
    "guitar",
  );
  const hasHashView = /[?&]view=/.test(hash);
  const projectsOpen = hasHashView ? /[?&]view=projects(?:&|$)/.test(hash) : saved === "projects";
  return { ...selection, view: selection.view === "projects" ? "workspace" : selection.view, projectsOpen };
}

function initialSelection(): Omit<StudioSelection, "view"> & { view: View; projectsOpen: boolean } {
  return normalizeSelection(window.location.hash, localStorage.getItem("sw-view"));
}

const SITE_CAPS = siteCapabilities(SITE_DEMO);
const DEMO_FINGERING = jasmineFingering.fingering as Record<"guitar" | "piano", ElementFingering[][]>;
const DEMO_UPLOAD_MESSAGE =
  "线上演示不包含音频上传识别。内置曲目、真实采样播放、创作、编辑、混音、练习和 MIDI 导出仍可使用；音频转谱请使用本地完整版。";
const DEMO_RECORD_MESSAGE =
  "线上演示不包含麦克风转谱。请使用内置曲目体验跟弹；录音识别请使用本地完整版。";
const DEMO_MUSICXML_MESSAGE =
  "线上演示不提供 MusicXML 服务端导出；MIDI 导出仍可使用，MusicXML 请在本地完整版中导出。";

export default function Workbench({ runtime }: WorkbenchProps) {
  const [initial] = useState(initialSelection);
  const [instrument, setInstrument] = useState<Instrument>(initial.instrument);
  const [view, setView] = useState<View>(initial.view);
  const [projectsOpen, setProjectsOpen] = useState(initial.projectsOpen);
  const projectsOpenRef = useRef(projectsOpen);
  projectsOpenRef.current = projectsOpen;
  const [stageFocus, setStageFocus] = useState<Instrument | "band">(initial.focus);
  const changeView = (v: View) => {
    setView(v);
    localStorage.setItem("sw-view", v);
    const nextHash = buildStudioHash(v, instrumentRef.current);
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
  };
  const [score, setScore] = useState<MusicalScore | null>(null);
  const [beat, setBeat] = useState<BeatInfo | null>(null);
  const [activeNotes, setActiveNotes] = useState<number[]>([]);
  const [liveDrumNotes, setLiveDrumNotes] = useState<number[]>([]);
  const [drumAudition, setDrumAudition] = useState<number | null>(null);
  const [drumAuditionMidi, setDrumAuditionMidi] = useState<number | null>(null);
  const drumAuditionSequenceRef = useRef(0);
  const drumAuditionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;

  const [sel, setSel] = useState<{ p: number; m: number; e: number } | null>(null);
  const [localSongs, setLocalSongs] = useState<LocalSongSummary[]>([]);
  const [history, setHistory] = useState<EditSnapshot[]>([]);
  const [future, setFuture] = useState<EditSnapshot[]>([]);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<File | null>(null);
  const [fingering, setFingering] = useState<ElementFingering[][]>([]);
  const [followActive, setFollowActive] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeParams, setComposeParams] = useState<ComposeParams>(DEFAULT_COMPOSE_PARAMS);

  // Phase 5：Music IR 项目 + 多轨混音 + 合奏播放 + 持久化
  const [project, setProject] = useState<MusicProject | null>(null);
  const projectRef = useRef<MusicProject | null>(null);
  projectRef.current = project;
  const repository = useMemo(() => createProjectRepository({
    local: runtime?.localDb ?? getProjectDb(),
    ...(SITE_CAPS.backendProjects ? {
      remote: {
        fetchProject: runtime?.fetchProject ?? fetchProject,
        postProject: async (value: MusicProject) => { await (runtime?.postProject ?? postProject)(value); },
      },
    } : {}),
  }), [runtime]);
  const {
    saveState,
    load: loadProject,
    list: listProjects,
    remove: removeProject,
    commitLegacyMigration,
    markDirty,
  } = useProjectLibrary(repository);
  const projectSequenceRef = useRef(0);
  const projectIdRef = useRef("");
  if (!projectIdRef.current) {
    projectSequenceRef.current += 1;
    projectIdRef.current = `proj-${Date.now().toString(36)}-${projectSequenceRef.current.toString(36)}`;
  }
  const skipDeriveRef = useRef(false);
  const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const projectsRequest = useRef(0);
  const deleteRequestRef = useRef(0);
  const mountedRef = useRef(false);
  const initializationRef = useRef<Promise<void> | null>(null);
  const restoreGuardRef = useRef(createProjectRestoreGuard());
  const sourceRequestRef = useRef(0);

  useEffect(() => () => {
    if (drumAuditionTimerRef.current !== null) clearTimeout(drumAuditionTimerRef.current);
  }, []);

  useEffect(() => {
    runtime?.onStateChange?.({
      project,
      score,
      beat,
      fingering,
      history: history.map((snapshot) => snapshot.score),
      future: future.map((snapshot) => snapshot.score),
      editedKeys: [...editedKeys],
      selection: sel,
      status,
      errorMsg,
      projectsError,
      saveState,
      file: file ? { name: file.name, size: file.size, type: file.type, lastModified: file.lastModified } : null,
    });
  }, [project, score, beat, fingering, history, future, editedKeys, sel, status, errorMsg, projectsError, saveState, file, runtime?.onStateChange]);

  useEffect(() => repository.subscribeSave((state) => runtime?.onSaveStateChange?.(state)), [repository, runtime?.onSaveStateChange]);

  // 麦克风录音（Phase 3）：控制器在 effect 中创建/销毁，StrictMode 双挂载安全
  const [recState, setRecState] = useState<RecorderState>("idle");
  const [recSeconds, setRecSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);
  const jasmineSource = useRef<MusicalScore | null>(null);
  const uploadRef = useRef<(f: File) => void>(() => {});
  uploadRef.current = handleUpload;

  useEffect(() => {
    const onHash = () => {
      if (!window.location.hash.startsWith("#studio")) return;
      const saved = localStorage.getItem("sw-view");
      const next = normalizeSelection(window.location.hash, saved);
      setView(next.view);
      setProjectsOpen(next.projectsOpen);
      setStageFocus(next.focus);
      localStorage.setItem("sw-view", next.view);
      if (next.instrument !== instrumentRef.current) {
        playback.stop();
        invalidateProjectOperation();
        repository.markDirty();
        setInstrument(next.instrument);
        setFingering([]);
        runtime?.onSynchronousEditState?.("hash", repository.getSaveState());
        void preloadInstrument(next.instrument).catch((e) => setErrorMsg(errMsg(e)));
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  async function refreshProjects() {
    const request = ++projectsRequest.current;
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const items = await listProjects();
      if (!mountedRef.current || request !== projectsRequest.current) return;
      setProjects([...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    } catch (e) {
      if (mountedRef.current && request === projectsRequest.current) setProjectsError("读取本地作品失败：" + errMsg(e));
    } finally {
      if (mountedRef.current && request === projectsRequest.current) setProjectsLoading(false);
    }
  }

  useEffect(() => {
    if (projectsOpen) void refreshProjects();
  }, [projectsOpen]);
  useEffect(() => {
    if (!SITE_CAPS.microphone) return;
    const rec = createMicRecorder({
      onState: (s) => { setRecState(s); if (s === "idle") setRecSeconds(0); },
      onTick: (s) => setRecSeconds(s),
      onError: (e) => setRecError(e.message),
      onFile: (f) => { setRecError(null); uploadRef.current(f); },
    });
    recorderRef.current = rec;
    return () => { rec.dispose(); recorderRef.current = null; };
  }, []);
  function handleRecordToggle() {
    if (!SITE_CAPS.microphone) {
      setRecError(DEMO_RECORD_MESSAGE);
      return;
    }
    const rec = recorderRef.current;
    if (!rec) return;
    setRecError(null);
    const s = rec.getState();
    if (s === "recording") { rec.stop(); return; }
    if (s !== "idle") return;
    stopPlayback();
    void rec.start();
  }

  // 播放控制：全局唯一 owner，所有页面共享同一 controller 与 EnsembleTransport。
  const [volume, setVolumeState] = useState(0.9);
  const [tonePreset, setTonePresetState] = useState<TonePreset>("natural");
  const playbackRef = useRef<PlaybackController | null>(null);
  const loopFollowSnapshot = useRef({ hits: 0, misses: 0 });

  // Phase 7：练习循环范围 + 渐进变速训练器
  const [loopRange, setLoopRange] = useState<LoopRange | null>(null);
  const bounds = useMemo(() => (score ? loopBounds(score, loopRange, beat) : null), [score, loopRange, beat]);
  const [trainerOn, setTrainerOn] = useState(false);
  const [trainer, setTrainer] = useState(() => initTrainer());
  const trainerRef = useRef(trainer);
  trainerRef.current = trainer;
  const trainerOnRef = useRef(trainerOn);
  trainerOnRef.current = trainerOn;
  const followRef = useRef<FollowState | null>(null);
  const followActiveRef = useRef(followActive);
  followActiveRef.current = followActive;
  const followRearmRef = useRef<(() => void) | null>(null);
  const followLatestRef = useRef<(() => FollowState) | null>(null);
  const playback = usePlaybackController(project, score?.time_sig.beats ?? 4, {
    onEnd: () => { loopFollowSnapshot.current = { hits: 0, misses: 0 }; },
    onLoop: () => {
      if (!playbackRef.current?.state.loop) return;
      const latest = followLatestRef.current?.() ?? followRef.current;
      const followOn = followActiveRef.current && latest !== null;
      const step = advanceLoopFollow({
        followOn,
        trainerOn: trainerOnRef.current,
        hits: latest?.hits ?? 0,
        misses: latest?.misses ?? 0,
        baseline: loopFollowSnapshot.current,
        trainer: trainerRef.current,
      });
      if (trainerOnRef.current) {
        trainerRef.current = step.trainer;
        setTrainer(step.trainer);
      }
      if (step.rearm) followRearmRef.current?.();
      loopFollowSnapshot.current = step.baseline;
      if (step.nextRate != null) scheduleLoopRate(() => playbackRef.current, step.nextRate);
    },
  });
  playbackRef.current = playback;
  useEffect(() => {
    if (playback.state.status === "stopped") {
      loopFollowSnapshot.current = { hits: 0, misses: 0 };
    }
  }, [playback.state.status]);
  const rate = playback.state.rate;
  const follow = useFollow(score, followActive, { beat, rate });
  followRef.current = follow.state;
  followRearmRef.current = follow.rearm;
  followLatestRef.current = follow.latest;
  const metronome = playback.state.metronome;
  const loop = playback.state.loop !== null;

  const kbRange = useMemo(() => {
    if (!score) return { low: 48, high: 84 };
    let mn = 127, mx = 0;
    for (const p of score.parts) for (const m of p.measures) for (const e of m.elements)
      if (!e.is_rest) for (const q of e.pitches) { mn = Math.min(mn, q); mx = Math.max(mx, q); }
    return mx === 0 ? { low: 48, high: 84 } : { low: mn, high: mx };
  }, [score]);

  function invalidateProjectOperation() {
    sourceRequestRef.current += 1;
    restoreGuardRef.current.invalidate();
    repository.cancelPendingReads();
  }

  function beginProjectReplacement(nextScore: MusicalScore, nextBeat: BeatInfo | null, targetInstrument: Instrument): MusicProject {
    playback.stop();
    resetLoop();
    invalidateProjectOperation();
    projectSequenceRef.current += 1;
    const id = `proj-${Date.now().toString(36)}-${projectSequenceRef.current.toString(36)}`;
    const { project: replacement } = musicalScoreToProject(nextScore, nextBeat, targetInstrument, {
      id,
      title: nextScore.parts[0]?.name ?? "乐谱项目",
    });
    projectIdRef.current = id;
    skipDeriveRef.current = true;
    projectRef.current = replacement;
    setProject(replacement);
    repository.markDirty();
    return replacement;
  }

  async function initializeProjects() {
    const request = restoreGuardRef.current.capture();
    const libraryRequest = ++projectsRequest.current;
    const isCurrent = () => mountedRef.current && restoreGuardRef.current.isCurrent(request);
    const ownsProjects = () => mountedRef.current && libraryRequest === projectsRequest.current;
    setProjectsLoading(true);
    try {
      const items = await listProjects();
      if (!isCurrent() || !ownsProjects()) return;
      if (items.length > 0) {
        setProjects([...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        const latest = selectMostRecentProject(items);
        if (!latest) return;
        const restored = await loadProject(latest.id);
        if (!isCurrent() || !ownsProjects()) return;
        if (restored) restoreProject(restored);
        return;
      }
      const raw = localStorage.getItem("sw-project");
      if (!raw) return;
      const migration = await planLegacyMigration(raw, undefined, localStorage, (key) => (runtime?.localDb ?? getProjectDb()).readMigrationMarker(key));
      if (!isCurrent() || !ownsProjects()) return;
      if (migration.status === "consumed") return;
      if (migration.status === "invalid") {
        setErrorMsg("无法恢复上次保存的项目：数据格式无效。原数据已保留，请重新上传音频或加载示例。");
        return;
      }
      await repository.commitLegacyMigration(migration);
      if (!isCurrent() || !ownsProjects()) return;
      await refreshProjects();
      if (!isCurrent()) return;
      restoreProject(migration.project);
    } catch (e) {
      if (isCurrent() && ownsProjects()) {
        setProjectsError("初始化本地作品失败：" + errMsg(e));
        setErrorMsg("初始化本地作品失败：" + errMsg(e));
      }
    } finally {
      if (ownsProjects()) setProjectsLoading(false);
    }
  }

  // IndexedDB 列表为空时才迁移旧 localStorage；StrictMode 共用同一初始化 Promise。
  useEffect(() => {
    mountedRef.current = true;
    initializationRef.current ??= initializeProjects();
    void initializationRef.current;
    return () => { mountedRef.current = false; };
  }, [repository]);

  // 扩展曲库由 public JSON 提供；缺失时保持入口隐藏。
  useEffect(() => {
    let active = true;
    fetchLocalLibraryIndex()
      .then((songs) => { if (active) setLocalSongs(songs); })
      .catch(() => { if (active) setLocalSongs([]); });
    return () => { active = false; };
  }, []);

  // 编辑/undo/redo 后重算指法（Rust 同算法），TAB/3D/指法面板同步
  useEffect(() => {
    if (!score || !isTranscriptionInstrument(instrument) || !SITE_CAPS.serverFingering) return;
    let on = true;
    const t = setTimeout(() => {
      (runtime?.fetchFingering ?? fetchFingering)(score, instrument).then((f) => { if (on) setFingering(f); }).catch(() => {});
    }, 150);
    return () => { on = false; clearTimeout(t); };
  }, [score, instrument, runtime?.fetchFingering]);

  useEffect(() => {
    if (!SITE_DEMO) return;
    if (!score) { setFingering([]); return; }
    if (score === jasmineSource.current && isTranscriptionInstrument(instrument)) setFingering(DEMO_FINGERING[instrument]);
    else setFingering([]);
  }, [score, instrument]);

  // 谱面视图 → Music IR 项目（每个 Part 一轨）；单轨视图不得缩减已恢复的完整项目。
  useEffect(() => {
    if (skipDeriveRef.current) { skipDeriveRef.current = false; return; }
    if (!score) {
      projectRef.current = null;
      setProject(null);
      return;
    }
    const { project: next } = musicalScoreToProject(score, beat, instrument, {
      id: projectIdRef.current,
      title: score.parts[0]?.name ?? "乐谱项目",
    });
    const previous = projectRef.current;
    const derived = deriveProjectView(previous, next);
    projectRef.current = derived;
    setProject(derived);
    repository.markDirty();
  }, [score, beat, instrument, repository]);

  useEffect(() => {
    if (!loop) return;
    const current = playback.state.loop;
    const next = resolveLoopTicks(score, loopRange, beat, project);
    const changed = current === null
      ? next !== null
      : next === null || current.startTick !== next.startTick || current.endTick !== next.endTick;
    if (changed) playback.setLoop(next);
    if (!next) setLoopRange(null);
    else if (loopRange && score) {
      const normalized = loopBounds(score, loopRange, beat);
      if (normalized && (normalized.fromMeasure !== loopRange.fromMeasure || normalized.toMeasure !== loopRange.toMeasure)) {
        setLoopRange({ fromMeasure: normalized.fromMeasure, toMeasure: normalized.toMeasure });
      }
    }
  }, [project, score, beat, loopRange, loop]);

  function clearLiveDrumAudition() {
    drumAuditionSequenceRef.current += 1;
    if (drumAuditionTimerRef.current !== null) {
      clearTimeout(drumAuditionTimerRef.current);
      drumAuditionTimerRef.current = null;
    }
    setLiveDrumNotes([]);
    setDrumAudition(null);
    setDrumAuditionMidi(null);
  }

  function stopPlayback() {
    playback.stop();
    setActiveNotes([]);
    clearLiveDrumAudition();
  }

  function applyMixer(trackId: string, patch: Partial<TrackMixer>) {
    if (!project) return;
    invalidateProjectOperation();
    const next: MusicProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, mixer: { ...t.mixer, ...patch } } : t)),
    };
    projectRef.current = next;
    setProject(next);
    repository.markDirty();
    playback.applyProject(next);
  }
  function applyAllPresets(preset: TonePreset) {
    if (!project) return;
    try {
      setTonePreset(preset);
      setTonePresetState(preset);
      const next: MusicProject = {
        ...project,
        updatedAt: new Date().toISOString(),
        tracks: project.tracks.map((track) => ({ ...track, tonePreset: preset })),
      };
      invalidateProjectOperation();
      projectRef.current = next;
      setProject(next);
      repository.markDirty();
      playback.applyProject(next);
    } catch (e) {
      setErrorMsg("音色: " + errMsg(e));
    }
  }
  function applyPreset(trackId: string, preset: TonePreset) {
    if (!project) return;
    invalidateProjectOperation();
    const next: MusicProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, tonePreset: preset } : t)),
    };
    projectRef.current = next;
    setProject(next);
    repository.markDirty();
    playback.applyProject(next);
  }

  function restoreProject(restored: MusicProject): boolean {
    playback.stop();
    resetLoop();
    invalidateProjectOperation();
    const first = restored.tracks[0];
    if (!first) {
      const message = "项目没有可显示的轨道。";
      setProjectsError(message);
      setErrorMsg(message);
      return false;
    }
    setPeaks(restored.peaks ?? []);
    setDuration(restored.durationSeconds ?? 0);
    setFingering([]);
    setFile(null);
    setErrorMsg("");
    jasmineSource.current = null;
    projectIdRef.current = restored.id;
    skipDeriveRef.current = true;
    projectRef.current = restored;
    setProject(restored);
    const { score: view, loss } = projectToMusicalScore(restored, first.id, { divisions: restored.viewDivisions ?? 12 });
    setScore(view);
    setInstrument(first.kind);
    setStageFocus(first.kind);
    const grid = restored.beatGrid ?? { beats: [], downbeats: [] };
    setBeat({ ...grid, bpm: restored.tempoMap[0]?.bpm ?? 120, beats_per_bar: view.time_sig.beats });
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setStatus("ready");
    if (loss.length > 0) setErrorMsg("项目已恢复；视图转换信息损失：" + loss.map((l) => l.field).join(", "));
    return true;
  }

  async function handleProjectLoad(id: string = project?.id ?? ""): Promise<boolean> {
    if (!id) return false;
    playback.stop();
    invalidateProjectOperation();
    projectsRequest.current += 1;
    const request = restoreGuardRef.current.capture();
    const isCurrent = () => mountedRef.current && restoreGuardRef.current.isCurrent(request);
    setProjectsError(null);
    try {
      const restored = await loadProject(id);
      if (!isCurrent()) return false;
      if (!restored) {
        const message = "没有找到已保存的项目。";
        setProjectsError(message + "它可能已在其他浏览器中被删除。");
        setErrorMsg(message);
        return false;
      }
      return restoreProject(restored);
    } catch (e) {
      if (isCurrent()) {
        setProjectsError("恢复失败：" + errMsg(e));
        setErrorMsg("恢复失败：" + errMsg(e));
      }
      return false;
    }
  }

  async function openProject(id: string) {
    if (await handleProjectLoad(id)) changeView("workspace");
  }

  async function deleteProject(id: string) {
    invalidateProjectOperation();
    const request = projectsRequest.current;
    const deleteRequest = ++deleteRequestRef.current;
    const isCurrent = () => mountedRef.current
      && request === projectsRequest.current
      && deleteRequest === deleteRequestRef.current;
    setDeletingProjectId(id);
    setProjectsError(null);
    if (projectRef.current?.id === id) repository.markDirty();
    try {
      await removeProject(id);
      if (isCurrent()) setProjects((items) => items.filter((item) => item.id !== id));
    } catch (e) {
      if (isCurrent()) setProjectsError("删除本地作品失败：" + errMsg(e));
    } finally {
      if (mountedRef.current && deleteRequest === deleteRequestRef.current) setDeletingProjectId(null);
    }
  }

  function resetLoop() {
    playback.setLoop(null);
    setLoopRange(null);
  }

  function syncLoop(range: LoopRange | null, enabled: boolean) {
    playback.setLoop(enabled ? resolveLoopTicks(score, range, beat, projectRef.current) : null);
  }

  function handleLoopRange(range: LoopRange | null) {
    setLoopRange(range);
    syncLoop(range, loop);
  }
  function handleLoopToggle() {
    syncLoop(loopRange, !loop);
  }

  function handleTrainerToggle() {
    if (trainerOn) { setTrainerOn(false); return; }
    const t = initTrainer({ startRate: trainer.startRate, targetRate: trainer.targetRate, step: trainer.step });
    trainerRef.current = t;
    setTrainer(t);
    setTrainerOn(true);
    syncLoop(loopRange, true); // 训练以循环为前提
    playback.setRate(t.currentRate);
  }
  function handleTrainerConfig(config: TrainerConfig) {
    const t = initTrainer(config);
    trainerRef.current = t;
    setTrainer(t);
    if (trainerOnRef.current) {
        playback.setRate(t.currentRate);
    }
  }

  function handlePlay() {
    if (playback.state.status === "playing") {
      playback.pause();
      return;
    }
    if (playback.state.status === "paused") {
      playback.resume();
      return;
    }
    const followAtStart = followLatestRef.current?.() ?? followRef.current;
    clearLiveDrumAudition();
    loopFollowSnapshot.current = followAtStart ? { hits: followAtStart.hits, misses: followAtStart.misses } : { hits: 0, misses: 0 };
    setActiveNotes([]);
    void playback.play(playback.state.status === "ended" ? 0 : playback.state.tick);
  }
  function handleStop() {
    playback.stop();
    setActiveNotes([]);
    clearLiveDrumAudition();
    loopFollowSnapshot.current = { hits: 0, misses: 0 };
  }
  function handleSeek(sec: number) {
    clearLiveDrumAudition();
    const current = projectRef.current;
    if (current) playback.seek(secondsToTick(sec, current.tempoMap, current.ppq));
  }

  function applyAudioAnalysis(nextPeaks: number[], nextDuration: number) {
    setPeaks(nextPeaks);
    setDuration(nextDuration);
    const current = projectRef.current;
    if (!current) return;
    const next = { ...current, peaks: nextPeaks, durationSeconds: nextDuration };
    projectRef.current = next;
    setProject(next);
  }

  function loadJasmine() {
    playback.stop();
    const sc = jasmineScore();
    jasmineSource.current = sc;
    const au = jasmineAudio();
    const spb = 60 / JASMINE_BPM;
    const totalBeats = sc.parts[0].measures.length * 2;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % 2 === 0) downbeats.push(i * spb); }
    const nextBeat: BeatInfo = { beats, downbeats, bpm: JASMINE_BPM, beats_per_bar: 2 };
    beginProjectReplacement(sc, nextBeat, instrument);
    setScore(sc);
    setFile(null);
    setBeat(nextBeat);
    applyAudioAnalysis(au.peaks, au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setStatus("ready");
  }

  function loadPublicSong(id: string) {
    const song = librarySong(id);
    if (!song) return;
    playback.stop();
    const sc = libraryScore(song);
    jasmineSource.current = null;
    const au = libraryAudio(song);
    const spb = 60 / song.bpm;
    const totalBeats = sc.parts[0].measures.length * song.beats;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % song.beats === 0) downbeats.push(i * spb); }
    const nextBeat: BeatInfo = { beats, downbeats, bpm: song.bpm, beats_per_bar: song.beats };
    beginProjectReplacement(sc, nextBeat, instrument);
    setScore(sc);
    setFile(null);
    setBeat(nextBeat);
    applyAudioAnalysis(au.peaks, au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setStatus("ready");
  }

  async function loadLocalSong(id: string) {
    playback.stop();
    invalidateProjectOperation();
    const sourceRequest = sourceRequestRef.current;
    const isCurrent = () => mountedRef.current && sourceRequest === sourceRequestRef.current;
    setStatus("loading");
    setErrorMsg("");
    try {
      const asset = await fetchLocalSongAsset(id);
      if (!isCurrent()) return;
      const target = asset.instrument;
      instrumentRef.current = target;
      setInstrument(target);
      setStageFocus(target);
      jasmineSource.current = null;
      const nextBeat = beatInfoForLocalSong(asset);
      beginProjectReplacement(asset.score, nextBeat, target);
      setScore(asset.score);
      setFile(null);
      setBeat(nextBeat);
      applyAudioAnalysis(asset.peaks, asset.durationSeconds);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
      setFingering([]);
      setActiveNotes([]);
      setStatus("ready");
    } catch (e) {
      if (!isCurrent()) return;
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  // 规则化创作（Phase 4）：纯规则生成旋律+伴奏，加载为当前 score，走现有播放/编辑/导出链路。
  function handleCompose() {
    playback.stop();
    jasmineSource.current = null;
    const sc = composeScore(composeParams);
    const au = composeAudio(sc, composeParams.bpm);
    const spb = (4 / composeParams.beatType) * (60 / composeParams.bpm);
    const totalBeats = composeParams.measures * composeParams.beats;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % composeParams.beats === 0) downbeats.push(i * spb); }
    const nextBeat: BeatInfo = { beats, downbeats, bpm: composeParams.bpm, beats_per_bar: composeParams.beats };
    beginProjectReplacement(sc, nextBeat, instrument);
    setScore(sc);
    setFile(null);
    setBeat(nextBeat);
    applyAudioAnalysis(au.peaks, au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setStatus("ready");
  }

  async function handleUpload(f: File) {
    if (!SITE_CAPS.audioUpload) {
      setErrorMsg(DEMO_UPLOAD_MESSAGE);
      return;
    }
    if (!isTranscriptionInstrument(instrument)) {
      setErrorMsg("第一阶段上传转谱仅支持吉他和钢琴；贝斯与架子鼓请使用内置示例试听，后续阶段提供独立输入链路。");
      return;
    }
    playback.stop();
    invalidateProjectOperation();
    const sourceRequest = sourceRequestRef.current;
    const isCurrent = () => mountedRef.current && sourceRequest === sourceRequestRef.current;
    jasmineSource.current = null;
    setStatus("loading");
    setErrorMsg("");
    try {
      let decoded;
      try {
        decoded = await decodeToMonoWav(f);
      } catch (e) {
        if (!isCurrent()) return;
        setStatus("error");
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        setErrorMsg(`无法读取或处理“${f.name}”。可能是编码不受支持、文件受保护或损坏。\nQQ 音乐 QMC/MFLAC/MGG 等受保护格式不支持，请改用无保护音频。\n技术信息：${detail}`);
        return;
      }
      if (!isCurrent()) return;
      const wavFile = new File([decoded.wav], "audio.wav", { type: "audio/wav" });
      const res = await (runtime?.fetchScore ?? fetchScore)(wavFile, { instrument });
      if (!isCurrent()) return;
      beginProjectReplacement(res.score, res.beat, instrument);
      setFile(wavFile);
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
      const nextPeaks = computePeaks(decoded.samples, 240);
      applyAudioAnalysis(nextPeaks, decoded.duration);
      setStatus("ready");
    } catch (e) {
      if (!isCurrent()) return;
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function refetch(opts: { beatsPerBar?: number; instrument?: Instrument }) {
    if (!SITE_CAPS.audioUpload || !file) return;
    const target = opts.instrument ?? instrument;
    if (!isTranscriptionInstrument(target)) return;
    playback.stop();
    invalidateProjectOperation();
    const sourceRequest = sourceRequestRef.current;
    const isCurrent = () => mountedRef.current && sourceRequest === sourceRequestRef.current;
    try {
      const res = await (runtime?.fetchScore ?? fetchScore)(file, { instrument: target, beatsPerBar: opts.beatsPerBar });
      if (!isCurrent()) return;
      playback.stop();
      const { project: nextView } = musicalScoreToProject(res.score, res.beat, target, {
        id: projectIdRef.current,
        title: res.score.parts[0]?.name ?? "乐谱项目",
      });
      const derived = deriveProjectView(projectRef.current, nextView, { synchronizeTempo: res.beat !== null });
      skipDeriveRef.current = true;
      projectRef.current = derived;
      setProject(derived);
      repository.markDirty();
      setScore(res.score); setBeat(res.beat); setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    } catch (e) {
      if (isCurrent()) setErrorMsg(String(e instanceof Error ? e.message : e));
    }
  }
  const handleMeterChange = (bpb: number) => refetch({ beatsPerBar: bpb });
  async function changeInstrument(i: Instrument) {
    playback.stop();
    clearLiveDrumAudition();
    invalidateProjectOperation();
    repository.markDirty();
    instrumentRef.current = i;
    setInstrument(i);
    setStageFocus(i);
    setFingering([]);
    setErrorMsg("");
    if (!isTranscriptionInstrument(i)) setFollowActive(false);
    else refetch({ instrument: i, beatsPerBar: score?.time_sig.beats });
    try {
      await preloadInstrument(i);
    } catch (e) {
      if (instrumentRef.current === i) setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  function applyEdit(next: MusicalScore, key: string | null, remap?: EditedKeyRemap) {
    if (!score) return;
    playback.stop();
    invalidateProjectOperation();
    setHistory((h) => [...h, captureEditSnapshot(score, editedKeys, sel)]);
    setFuture([]);
    setScore(next);
    setEditedKeys((current) => remap ? remapEditedKeys(current, remap) : key ? new Set(current).add(key) : current);
    repository.markDirty();
  }
  function undo() {
    if (!history.length || !score) return;
    playback.stop();
    invalidateProjectOperation();
    repository.markDirty();
    const transition = undoEditSnapshot(history, future, captureEditSnapshot(score, editedKeys, sel));
    if (!transition) return;
    setHistory(transition.history);
    setFuture(transition.future);
    setScore(transition.state.score);
    setEditedKeys(transition.state.editedKeys);
    setSel(transition.state.selection);
    setFingering([]);
    runtime?.onSynchronousEditState?.("undo", repository.getSaveState());
  }
  function redo() {
    if (!future.length || !score) return;
    playback.stop();
    invalidateProjectOperation();
    repository.markDirty();
    const transition = redoEditSnapshot(history, future, captureEditSnapshot(score, editedKeys, sel));
    if (!transition) return;
    setHistory(transition.history);
    setFuture(transition.future);
    setScore(transition.state.score);
    setEditedKeys(transition.state.editedKeys);
    setSel(transition.state.selection);
    setFingering([]);
    runtime?.onSynchronousEditState?.("redo", repository.getSaveState());
  }
  const doShift = (d: number) => {
    if (!sel || !score) return;
    attemptEdit(() => applyEdit(shiftPitch(score, sel.p, sel.m, sel.e, d), editKey(sel.p, sel.m, sel.e)));
  };
  const doCycle = () => {
    if (!sel || !score) return;
    attemptEdit(() => applyEdit(cycleDuration(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e)));
  };
  const doDelete = () => {
    if (!sel || !score) return;
    const next = deleteElement(score, sel.p, sel.m, sel.e);
    applyEdit(next, null, { kind: "delete-element", ...sel });
    setSel(selectionAfterElementDeletion(score, sel.p, sel.m, sel.e));
    setFingering([]);
    setActiveNotes([]);
  };

  function attemptEdit(action: () => void) {
    try {
      action();
      setErrorMsg("");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }
  function doInsert(isRest: boolean) {
    if (!score) return;
    attemptEdit(() => {
      const at = insertionPosition(score, sel);
      const next = insertElement(score, at.p, at.m, at.e, createElement(score, { isRest }));
      applyEdit(next, null, { kind: "insert-element", ...at });
      setSel(at);
      setActiveNotes(isRest ? [] : [60]);
      setFingering([]);
    });
  }
  function doPitch(midi: number) {
    if (!sel || !score) return;
    attemptEdit(() => {
      applyEdit(setPitch(score, sel.p, sel.m, sel.e, midi), editKey(sel.p, sel.m, sel.e));
      setActiveNotes([midi]);
    });
  }
  function doTimeSignature(beats: number, beatType: number) {
    if (!score) return;
    attemptEdit(() => {
      applyEdit(setTimeSignature(score, beats, beatType), "time-signature");
      setBeat((current) => current ? { ...current, beats_per_bar: beats } : current);
    });
  }
  function doKeySignature(fifths: number) {
    if (!score) return;
    attemptEdit(() => applyEdit(setKeySignature(score, fifths), "key-signature"));
  }
  function doAddMeasure() {
    if (!score) return;
    attemptEdit(() => {
      const p = sel?.p ?? 0;
      const after = sel?.m ?? score.parts[p].measures.length - 1;
      const m = after + 1;
      const next = addMeasure(score, p, after);
      applyEdit(next, null, { kind: "insert-measure", p, m });
      setSel({ p, m, e: 0 });
      setActiveNotes([]);
      setFingering([]);
    });
  }
  function doDeleteMeasure() {
    if (!score) return;
    attemptEdit(() => {
      const p = sel?.p ?? 0;
      const m = sel?.m ?? 0;
      const next = deleteMeasure(score, p, m);
      applyEdit(next, null, { kind: "delete-measure", p, m });
      setSel(selectionAfterMeasureDeletion(next, p, m));
      setActiveNotes([]);
      setFingering([]);
    });
  }

  function handleSave() {
    if (!project) return;
    invalidateProjectOperation();
    void repository.save(project).then(() => {
      if (projectsOpenRef.current && mountedRef.current) void refreshProjects();
    }).catch(() => {}); // 统一保存状态负责呈现错误。
  }
  async function handleExport() {
    if (!SITE_CAPS.serverMusicXml) {
      setErrorMsg(DEMO_MUSICXML_MESSAGE);
      return;
    }
    if (!score || !isTranscriptionInstrument(instrument)) return;
    try {
      const musicxml = await fetchMusicXml(score);
      const blob = new Blob([musicxml], { type: "application/xml" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "score.musicxml";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErrorMsg("export: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  // Phase 6：MIDI 导出（SMF format 1，纯前端手写字节；鼓走 GM channel 10）。
  function handleExportMidi() {
    if (!project && !score) return;
    try {
      const bytes = project
        ? projectToMidi(project, { timeSig: score?.time_sig })
        : scoreToMidi(score!, beat, instrument);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/midi" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "score.mid";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setErrorMsg("midi: " + errMsg(e));
    }
  }

  async function handlePick(midi: number): Promise<boolean> {
    if (instrument === "bass" && !canPlayBassMidi(midi)) {
      setErrorMsg(bassUnsupportedMessage());
      return false;
    }
    clearLiveDrumAudition();
    setActiveNotes([midi]);
    setErrorMsg("");
    try {
      await playNote(midi, instrument);
      return true;
    } catch (e) {
      stopPlayback();
      setErrorMsg(e instanceof Error ? e.message : String(e));
      return false;
    }
  }
  async function handleDrum(piece: string, technique: string): Promise<boolean> {
    const midi = drumGmMidi(piece, technique);
    if (midi === null) {
      setErrorMsg("这个鼓点没有对应的击奏映射。");
      return false;
    }
    setErrorMsg("");
    const audition = drumAuditionSequenceRef.current + 1;
    drumAuditionSequenceRef.current = audition;
    try {
      await preloadInstrument("drums");
      await playDrumSample(piece, technique, 100, 0.7);
      if (instrumentRef.current !== "drums" || audition !== drumAuditionSequenceRef.current) return false;
      if (drumAuditionTimerRef.current !== null) clearTimeout(drumAuditionTimerRef.current);
      setLiveDrumNotes([midi]);
      setDrumAuditionMidi(midi);
      setDrumAudition(audition);
      drumAuditionTimerRef.current = setTimeout(() => {
        setLiveDrumNotes([]);
        setDrumAudition(null);
        setDrumAuditionMidi(null);
        drumAuditionTimerRef.current = null;
      }, 220);
      return true;
    } catch (e) {
      stopPlayback();
      setErrorMsg(e instanceof Error ? e.message : String(e));
      return false;
    }
  }
  function handleSelect(p: number, m: number, e: number) {
    const next = score ? clampSelection(score, { p, m, e }) : null;
    setSel(next);
    if (next && playback.state.status !== "playing" && !followActive) {
      const el = score?.parts[next.p]?.measures[next.m]?.elements[next.e];
      if (el && !el.is_rest) setActiveNotes(el.pitches);
    }
  }
  function handleDrop(ev: React.DragEvent) {
    ev.preventDefault();
    setDragOver(false);
    const f = ev.dataTransfer.files?.[0];
    if (f) handleUpload(f);
  }
  function toggleFollow() { if (!score || !isTranscriptionInstrument(instrument)) return; if (!followActive) stopPlayback(); setFollowActive((a) => !a); }

  // 快捷键（不覆盖输入框）
  const actions = useRef({ undo, redo, play: handlePlay, save: handleSave });
  actions.current = { undo, redo, play: handlePlay, save: handleSave };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? actions.current.redo() : actions.current.undo(); }
      else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); actions.current.save(); }
      else if (e.code === "Space") { e.preventDefault(); actions.current.play(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const playheadBeats = project ? playback.state.tick / project.ppq : null;
  const waveformPlayhead = project ? tickToSeconds(playback.state.tick, project.tempoMap, project.ppq) : null;
  const displayNotes = followActive && follow.current ? [follow.current.midi] : playback.active?.notes ?? activeNotes;
  const stageEnsembleNotes = playback.active?.byKind || liveDrumNotes.length > 0
    ? {
        ...playback.active?.byKind,
        drums: [...(playback.active?.byKind.drums ?? []), ...liveDrumNotes],
      }
    : undefined;
  const displaySel = followActive && follow.current ? { p: 0, m: follow.current.measure, e: follow.current.element } : sel;
  const selNotes = sel && score && fingering[sel.p] ? fingering[sel.p][flatElementIndex(score, sel.p, sel.m, sel.e)]?.notes ?? [] : [];
  const selEl = sel && score ? score.parts[sel.p]?.measures[sel.m]?.elements[sel.e] : null;
  const loopSeconds = project && playback.state.loop
    ? {
        start: tickToSeconds(playback.state.loop.startTick, project.tempoMap, project.ppq),
        end: tickToSeconds(playback.state.loop.endTick, project.tempoMap, project.ppq),
      }
    : null;
  const measureCount = score?.parts[0]?.measures.length ?? 0;
  const progress = measureProgress(playheadBeats, score?.time_sig.beats ?? null, measureCount);
  const projectTitle = project?.title?.trim() || score?.parts[0]?.name?.trim() || "未命名项目";
  const projectSaved = Boolean(project) && saveState.localSaved;
  const summary = (
    <div className="project-summary-grid">
      <div><span>当前乐器</span><strong>{INSTRUMENT_NAMES[instrument]}</strong></div>
      <div><span>小节进度</span><strong>{measureLabel(progress)}</strong></div>
      <div><span>速度</span><strong>{beat?.bpm ? `${beat.bpm} BPM` : "—"}</strong></div>
      <div><span>音频时长</span><strong>{duration > 0 ? `${duration.toFixed(1)} 秒` : "—"}</strong></div>
      <div><span>保存状态</span><strong>{saveState.status === "error" ? "保存异常" : projectSaved ? "已保存" : "未保存"}</strong></div>
    </div>
  );
  const editorPanels = (
    <>
      <div style={{ flex: 1, minWidth: 260 }}>
        {errorMsg && <div className="inline-error" role="alert" style={{ marginBottom: 8 }}>{errorMsg}</div>}
        <EditPanel
          sel={sel}
          score={score}
          onShift={doShift}
          onCycle={doCycle}
          onDelete={doDelete}
          onUndo={undo}
          onRedo={redo}
          canUndo={history.length > 0}
          canRedo={future.length > 0}
          onInsertNote={() => doInsert(false)}
          onInsertRest={() => doInsert(true)}
          onPitch={doPitch}
          onTimeSignature={doTimeSignature}
          onKeySignature={doKeySignature}
          onAddMeasure={doAddMeasure}
          onDeleteMeasure={doDeleteMeasure}
          canDeleteMeasure={!!score && score.parts[sel?.p ?? 0].measures.length > 1}
        />
      </div>
      <FingeringPanel notes={selNotes} instrument={instrument} element={selEl} measure={sel ? sel.m + 1 : null} />
      <MixerPanel project={project} masterVolume={volume} onMasterVolume={(v) => { setVolumeState(v); setVolume(v); }} tonePreset={tonePreset} onAllTonePreset={applyAllPresets} onMixerChange={applyMixer} onPresetChange={applyPreset} />
      {composeOpen && (
        <ComposePanel params={composeParams} onChange={setComposeParams} onGenerate={handleCompose} onClose={() => setComposeOpen(false)} />
      )}
    </>
  );
  const workspacePanels = (
    <WorkspaceHome
      toolbar={<Toolbar status={status} errorMsg={errorMsg} onUpload={handleUpload} onDemo={loadJasmine} librarySongs={LIBRARY_SONGS.map((song) => ({ id: song.id, title: song.title }))} onLibrarySong={loadPublicSong} localSongs={localSongs.map((song) => ({ id: song.id, title: song.title, description: song.description }))} onLocalSong={(id) => void loadLocalSong(id)} recordState={recState} recordSeconds={recSeconds} recordError={recError} onRecordToggle={handleRecordToggle} onCompose={() => setComposeOpen((o) => !o)} composeOpen={composeOpen} audioUploadEnabled={SITE_CAPS.audioUpload} microphoneEnabled={SITE_CAPS.microphone} demoMode={SITE_DEMO} />}
      summary={<>{summary}{composeOpen && <ComposePanel params={composeParams} onChange={setComposeParams} onGenerate={handleCompose} onClose={() => setComposeOpen(false)} />}</>}
      projects={<ProjectsView embedded projects={projects} loading={projectsLoading} error={projectsError} deletingId={deletingProjectId} onLoad={(id) => void openProject(id)} onDelete={(id) => void deleteProject(id)} />}
      projectsOpen={projectsOpen}
      onToggleProjects={() => setProjectsOpen((open) => !open)}
      onOpenMixer={() => changeView("score")}
    />
  );
  const learningSidebar = (
    <div className="panel" style={{ padding: 12, minWidth: 0 }}>
      <span className="micro">当前曲目与乐器</span>
      <h3 style={{ margin: "6px 0" }}>{projectTitle}</h3>
      {project?.tracks.length ? project.tracks.map((track) => (
        <div key={track.id} style={{ borderTop: "1px solid var(--line)", padding: "8px 0" }}>
          <strong>{track.name}</strong><span style={{ color: "var(--ink2)" }}> · {INSTRUMENT_NAMES[track.kind]}</span>
          <div style={{ fontSize: 12, color: "var(--ink2)" }}>音量 {Math.round(track.mixer.volume * 100)}% · {track.mixer.mute ? "静音" : track.mixer.solo ? "独奏" : "可闻"} · 声像 {track.mixer.pan}</div>
        </div>
      )) : <p style={{ color: "var(--ink2)" }}>加载曲目后显示轨道与混音状态。</p>}
    </div>
  );
  const learnPanels = (
    <>
      <div style={{ width: 300, minWidth: 0, flex: "1 1 280px" }}>
        <FollowPanel active={followActive} onToggle={toggleFollow} disabled={!score || !isTranscriptionInstrument(instrument)} state={follow.state} targets={follow.targets} current={follow.current} error={follow.error} listening={follow.listening} />
      </div>
      <PracticePanel
        measureCount={measureCount}
        loopRange={loopRange}
        onLoopRange={handleLoopRange}
        loop={loop}
        bounds={bounds}
        trainer={trainer}
        trainerOn={trainerOn}
        onTrainerToggle={handleTrainerToggle}
        onTrainerConfig={handleTrainerConfig}
        disabled={!score}
      />
    </>
  );
  const header = <Header view={view} onView={changeView} onUndo={undo} onRedo={redo} onSave={handleSave} onExport={handleExport} canUndo={history.length > 0} canRedo={future.length > 0} saved={projectSaved} canExport={SITE_CAPS.serverMusicXml && Boolean(score && isTranscriptionInstrument(instrument))} exportHint="线上演示不提供 MusicXML 导出" onExportMidi={handleExportMidi} canExportMidi={Boolean(project || score)} demoMode={SITE_DEMO} projectTitle={projectTitle} saveError={saveState.error} />;

  return (
    <AppShell
      view={view}
      summary={view === "workspace" ? undefined : summary}
      gridColumns={GRID[view]}
      editorPanels={editorPanels}
      learnPanels={learnPanels}
      learningSidebar={learningSidebar}
      cameraCoach={<div className="panel camera-coach" style={{ padding: 12 }}><span className="micro">PC 摄像头</span><p>等待独立教练阶段启用。</p><p className="camera-note">当前不请求摄像头，也不展示任何模拟识别结果。</p></div>}
      learningMetronome={<span className="chip">节拍器 {metronome ? "已开启" : "已关闭"}</span>}
      learningMetronomeEnabled={metronome}
      onLearningMetronome={() => playback.setMetronome(!metronome)}
      learningLoop={loop}
      onLearningLoop={handleLoopToggle}
      onDragOver={SITE_CAPS.audioUpload ? (e) => { e.preventDefault(); setDragOver(true); } : undefined}
      onDragLeave={SITE_CAPS.audioUpload ? () => setDragOver(false) : undefined}
      onDrop={SITE_CAPS.audioUpload ? handleDrop : undefined}
      header={header}
      stage={<Suspense fallback={<PanelLoading label="正在加载 2.5D 动漫舞台…" minHeight={320} />}><InstrumentStage key={stageFocus} instrument={instrument} initialFocus={stageFocus} onInstrumentChange={changeInstrument} activeNotes={displayNotes} onPick={handlePick} onDrum={handleDrum} fingering={fingering.flat()} low={kbRange.low} high={kbRange.high} ensembleNotes={stageEnsembleNotes} drumAudition={drumAudition} drumAuditionMidi={drumAuditionMidi} drumOnsets={playback.state.status === "playing" ? playback.drumOnsets : undefined} onDrumOnsetConsumed={playback.consumeDrumOnset} playing={playback.state.status === "playing"} playbackStatus={playback.state.status} playbackRate={playback.state.rate} animationRevision={playback.animationRevision} consumeAnimationEvents={playback.consumeAnimationEvents} registerAnimationConsumer={playback.registerAnimationConsumer} transportTick={playback.state.tick} ppq={project?.ppq} beatsPerBar={score?.time_sig.beats ?? 4} transportSeconds={playback.transportSeconds()} loopSeconds={loopSeconds} /></Suspense>}
      score={<Suspense fallback={<PanelLoading label="正在加载乐谱渲染…" minHeight={280} />}><ScoreWorkspace score={score} onSelect={handleSelect} selected={displaySel} editedKeys={editedKeys} playheadBeats={playheadBeats} fingering={fingering} instrument={instrument} drumEvents={project?.tracks.find((t) => t.kind === "drums")?.events} /></Suspense>}
      panels={workspacePanels}
      waveform={<Waveform peaks={peaks} duration={duration} beat={beat} playhead={waveformPlayhead} onSeek={handleSeek} />}
      transport={<TransportBar controller={playback} />}
      overlay={
        (dragOver || status === "loading") ? (
          <div style={{ position: "absolute", inset: 0, background: "rgba(242,240,232,.82)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, pointerEvents: "none" }}>
            <div style={{ background: C.surface, border: `2px solid ${C.ink}`, borderRadius: 4, padding: "24px 40px", textAlign: "center", boxShadow: `5px 5px 0 ${C.cyan}` }}>
              {status === "loading" ? <div className="sw-spin" style={{ margin: "0 auto" }} /> : <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}><NoteSprite title="上传音频" size={40} /></div>}
              <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, marginTop: 6 }}>{status === "loading" ? "正在解析音频 · 转谱中" : "松开以上传音频"}</div>
              <div style={{ fontSize: 12, color: C.ink2, marginTop: 4 }}>MP3 / WAV / FLAC / M4A</div>
            </div>
          </div>
        ) : null
      }
    />
  );
}