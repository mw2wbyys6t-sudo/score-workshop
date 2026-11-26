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
import NoteSprite from "./components/NoteSprite";
import { Sparkle } from "./components/AccentMotifs";

// Phase 8 代码分割：3D 舞台（three/@react-three）与乐谱渲染（vexflow）按需动态加载，
// 主包不再携带重型 vendor；Suspense 期间保留玻璃风格 loading 占位。
const InstrumentStage = lazy(() => import("./components/InstrumentStage"));
const ScoreWorkspace = lazy(() => import("./components/ScoreWorkspace"));
import { useFollow } from "./lib/useFollow";
import { loopBounds, type LoopRange } from "./lib/practiceLoop";
import { initTrainer, loopCompleted, type TrainerConfig } from "./lib/practiceTrainer";
import { fetchScore, fetchFingering, fetchMusicXml } from "./lib/api";
import { parseSavedProject, serializeSavedProject } from "./lib/projectStorage";
import { decodeToMonoWav, computePeaks } from "./lib/waveform";
import { createMicRecorder, type MicRecorder, type RecorderState } from "./lib/recorder";
import { playScore, playNote, preloadInstrument, stop, setVolume, setTonePreset, transportSeconds } from "./lib/player";
import { playDrumSample } from "./lib/sampleBank";
import type { TonePreset } from "./lib/tonePresets";
import { shiftPitch, cycleDuration, deleteElement, editKey, flatElementIndex } from "./score/scoreEdit";
import { jasmineScore, jasmineAudio, JASMINE_BPM } from "./score/jasmine";
import ComposePanel from "./components/ComposePanel";
import MixerPanel, { type MixerSaveState } from "./components/MixerPanel";
import { composeScore, composeAudio, DEFAULT_COMPOSE_PARAMS, type ComposeParams } from "./lib/composer";
import { musicalScoreToProject, projectToMusicalScore, validateMusicProject, type MusicProject, type TrackMixer } from "./lib/musicIr";
import { ensembleTransport } from "./lib/ensembleTransport";
import { saveProjectToDb, loadProjectFromDb } from "./lib/projectDb";
import { postProject, fetchProject } from "./lib/api";
import type { MusicalScore, BeatInfo, ElementFingering } from "./types";
import { isTranscriptionInstrument, type Instrument } from "./lib/instrument";
import { bassUnsupportedMessage, canPlayBassMidi } from "./lib/bass";
import { projectToMidi, scoreToMidi } from "./lib/midi";
import { SITE_DEMO, siteCapabilities } from "./lib/siteMode";
import jasmineFingering from "./score/jasmineFingering.json";

export type { Instrument } from "./lib/instrument";
export type Status = "idle" | "loading" | "ready" | "error";

const GRID: Record<View, string> = {
  workspace: "minmax(0, 1fr) minmax(0, 1fr)",
  score: "minmax(0, 0.38fr) minmax(0, 0.62fr)",
  learn: "minmax(0, 0.62fr) minmax(0, 0.38fr)",
};

function initialView(): View {
  const saved = localStorage.getItem("sw-view");
  if (saved === "fingering3d") return "learn";
  return saved === "workspace" || saved === "score" || saved === "learn" ? saved : "workspace";
}

const SITE_CAPS = siteCapabilities(SITE_DEMO);
const DEMO_FINGERING = jasmineFingering.fingering as Record<"guitar" | "piano", ElementFingering[][]>;
const DEMO_UPLOAD_MESSAGE =
  "线上演示不包含音频上传识别。内置曲目、真实采样播放、创作、编辑、混音、练习和 MIDI 导出仍可使用；音频转谱请使用本地完整版。";
const DEMO_RECORD_MESSAGE =
  "线上演示不包含麦克风转谱。请使用内置曲目体验跟弹；录音识别请使用本地完整版。";
const DEMO_MUSICXML_MESSAGE =
  "线上演示不提供 MusicXML 服务端导出；MIDI 导出仍可使用，MusicXML 请在本地完整版中导出。";

export default function Workbench() {
  const [instrument, setInstrument] = useState<Instrument>("guitar");
  const [view, setView] = useState<View>(initialView);
  const changeView = (v: View) => { setView(v); localStorage.setItem("sw-view", v); };
  const [score, setScore] = useState<MusicalScore | null>(null);
  const [beat, setBeat] = useState<BeatInfo | null>(null);
  const [activeNotes, setActiveNotes] = useState<number[]>([]);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [duration, setDuration] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const playbackRequest = useRef(0);
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;

  const [sel, setSel] = useState<{ p: number; m: number; e: number } | null>(null);
  const [history, setHistory] = useState<MusicalScore[]>([]);
  const [future, setFuture] = useState<MusicalScore[]>([]);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(new Set());
  const [file, setFile] = useState<File | null>(null);
  const [fingering, setFingering] = useState<ElementFingering[][]>([]);
  const [saved, setSaved] = useState(true);
  const [followActive, setFollowActive] = useState(false);
  const [rate, setRate] = useState(1);
  const follow = useFollow(score, followActive, { beat, rate });
  const [dragOver, setDragOver] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeParams, setComposeParams] = useState<ComposeParams>(DEFAULT_COMPOSE_PARAMS);

  // Phase 5：Music IR 项目 + 多轨混音 + 合奏播放 + 持久化
  const [project, setProject] = useState<MusicProject | null>(null);
  const [ensemblePlaying, setEnsemblePlaying] = useState(false);
  const [ensembleNotes, setEnsembleNotes] = useState<Partial<Record<Instrument, number[]>> | null>(null);
  const [mixerSaveState, setMixerSaveState] = useState<MixerSaveState>("idle");
  const [mixerSaveError, setMixerSaveError] = useState<string | null>(null);
  const projectIdRef = useRef(`proj-${Date.now().toString(36)}`);
  const ensembleRequest = useRef(0);
  const skipDeriveRef = useRef(false);
  const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  // 麦克风录音（Phase 3）：控制器在 effect 中创建/销毁，StrictMode 双挂载安全
  const [recState, setRecState] = useState<RecorderState>("idle");
  const [recSeconds, setRecSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const recorderRef = useRef<MicRecorder | null>(null);
  const jasmineSource = useRef<MusicalScore | null>(null);
  const uploadRef = useRef<(f: File) => void>(() => {});
  uploadRef.current = handleUpload;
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

  // 播放控制
  const [volume, setVolumeState] = useState(0.9);
  const [tonePreset, setTonePresetState] = useState<TonePreset>("natural");
  const handleTonePreset = (preset: TonePreset) => {
    try {
      setTonePreset(preset);
      setTonePresetState(preset);
    } catch (e) {
      setErrorMsg("音色: " + (e instanceof Error ? e.message : String(e)));
    }
  };
  const [metronome, setMetronome] = useState(false);
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const [startSec, setStartSec] = useState(0);

  // Phase 7：练习循环范围 + 渐进变速训练器
  const [loopRange, setLoopRange] = useState<LoopRange | null>(null);
  const bounds = useMemo(() => (score ? loopBounds(score, loopRange, beat) : null), [score, loopRange, beat]);
  const [trainerOn, setTrainerOn] = useState(false);
  const [trainer, setTrainer] = useState(() => initTrainer());
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const trainerRef = useRef(trainer);
  trainerRef.current = trainer;
  const trainerOnRef = useRef(trainerOn);
  trainerOnRef.current = trainerOn;
  const followRef = useRef(follow.state);
  followRef.current = follow.state;
  const followActiveRef = useRef(followActive);
  followActiveRef.current = followActive;
  const loopFollowSnapshot = useRef({ hits: 0, misses: 0 });

  const kbRange = useMemo(() => {
    if (!score) return { low: 48, high: 84 };
    let mn = 127, mx = 0;
    for (const p of score.parts) for (const m of p.measures) for (const e of m.elements)
      if (!e.is_rest) for (const q of e.pitches) { mn = Math.min(mn, q); mx = Math.max(mx, q); }
    return mx === 0 ? { low: 48, high: 84 } : { low: mn, high: mx };
  }, [score]);

  // 挂载时恢复上次保存的项目；非法数据保留原样并明确报错，不静默清空
  useEffect(() => {
    const raw = localStorage.getItem("sw-project");
    if (!raw) return;
    const restored = parseSavedProject(raw);
    if (!restored) {
      setErrorMsg("无法恢复上次保存的项目：数据格式无效。原数据已保留，请重新上传音频或加载示例。");
      return;
    }
    setScore(restored.score);
    setBeat(restored.beat);
    setFingering(restored.fingering);
    setInstrument(restored.instrument);
    setPeaks(restored.peaks);
    setDuration(restored.duration);
    setFile(null);
    setSaved(true);
    setStatus("ready");
  }, []);

  // 编辑/undo/redo 后重算指法（Rust 同算法），TAB/3D/指法面板同步
  useEffect(() => {
    if (!score || !isTranscriptionInstrument(instrument) || !SITE_CAPS.serverFingering) return;
    let on = true;
    const t = setTimeout(() => {
      fetchFingering(score, instrument).then((f) => { if (on) setFingering(f); }).catch(() => {});
    }, 150);
    return () => { on = false; clearTimeout(t); };
  }, [score, instrument]);

  useEffect(() => {
    if (!SITE_DEMO) return;
    if (!score) { setFingering([]); return; }
    if (score === jasmineSource.current && isTranscriptionInstrument(instrument)) setFingering(DEMO_FINGERING[instrument]);
    else setFingering([]);
  }, [score, instrument]);

  // 谱面视图 → Music IR 项目（每个 Part 一轨）；保留已有轨道的 mixer/preset 状态。
  useEffect(() => {
    if (skipDeriveRef.current) { skipDeriveRef.current = false; return; }
    if (!score) { setProject(null); return; }
    const { project: next } = musicalScoreToProject(score, beat, instrument, {
      id: projectIdRef.current,
      title: score.parts[0]?.name ?? "乐谱项目",
    });
    setProject((prev) => {
      if (!prev || prev.id !== next.id) return next;
      return {
        ...next,
        tracks: next.tracks.map((t) => {
          const old = prev.tracks.find((o) => o.id === t.id && o.kind === t.kind);
          return old ? { ...t, mixer: old.mixer, tonePreset: old.tonePreset } : t;
        }),
        updatedAt: new Date().toISOString(),
      };
    });
  }, [score, beat, instrument]);

  useEffect(() => () => stopPlayback(), []);

  function stopEnsemble() {
    ensembleRequest.current += 1;
    ensembleTransport.stop();
    setEnsemblePlaying(false);
    setEnsembleNotes(null);
  }

  function stopPlayback() {
    playbackRequest.current += 1;
    stop();
    stopEnsemble();
    setIsPlaying(false);
    setPlayhead(null);
    setActiveNotes([]);
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  }

  // 合奏：单一共享 Transport 调度所有可闻轨的真实采样；高亮来自同一事件边界。
  async function startEnsemble() {
    if (!project) return;
    stopPlayback();
    const request = ++ensembleRequest.current;
    setEnsemblePlaying(true);
    try {
      await ensembleTransport.play(project, {
        onActive: (active) => {
          if (request !== ensembleRequest.current) return;
          setActiveNotes(active.notes);
          setEnsembleNotes(active.byKind);
        },
        onEnd: () => { if (request === ensembleRequest.current) stopEnsemble(); },
      });
    } catch (e) {
      if (request !== ensembleRequest.current) return;
      stopEnsemble();
      setErrorMsg("ensemble: " + errMsg(e));
    }
  }

  function applyMixer(trackId: string, patch: Partial<TrackMixer>) {
    if (!project) return;
    const next: MusicProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, mixer: { ...t.mixer, ...patch } } : t)),
    };
    setProject(next);
    ensembleTransport.applyProject(next);
  }
  function applyPreset(trackId: string, preset: TonePreset) {
    if (!project) return;
    const next: MusicProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, tonePreset: preset } : t)),
    };
    setProject(next);
    ensembleTransport.applyProject(next);
  }

  // 持久化：IndexedDB 为主，后端 /api/project 镜像；失败明确报错不静默。
  async function handleProjectSave() {
    if (!project) return;
    setMixerSaveState("saving");
    setMixerSaveError(null);
    try {
      await saveProjectToDb(project);
    } catch (e) {
      setMixerSaveState("error");
      setMixerSaveError("本地保存失败：" + errMsg(e));
      return;
    }
    if (!SITE_CAPS.backendProjects) {
      setMixerSaveState("saved");
      return;
    }
    try {
      await postProject(project);
      setMixerSaveState("saved");
    } catch (e) {
      setMixerSaveState("error");
      setMixerSaveError("已保存到本地 IndexedDB；服务器同步失败：" + errMsg(e));
    }
  }
  async function handleProjectLoad() {
    if (!project) return;
    setMixerSaveError(null);
    try {
      let restored: MusicProject | null = null;
      try { restored = await loadProjectFromDb(project.id); } catch { restored = null; }
      if (!restored && SITE_CAPS.backendProjects) restored = await fetchProject(project.id);
      if (!restored) {
        setMixerSaveState("error");
        setMixerSaveError("没有找到已保存的项目。");
        return;
      }
      const errors = validateMusicProject(restored);
      if (errors.length > 0) {
        setMixerSaveState("error");
        setMixerSaveError("项目数据无效：" + errors.join("；"));
        return;
      }
      stopPlayback();
      jasmineSource.current = null;
      setProject(restored);
      const first = restored.tracks[0];
      if (first) {
        skipDeriveRef.current = true;
        const { score: view, loss } = projectToMusicalScore(restored, first.id, { divisions: 12 });
        setScore(view);
        setInstrument(first.kind);
        setBeat({ beats: [], downbeats: [], bpm: restored.tempoMap[0]?.bpm ?? 120, beats_per_bar: view.time_sig.beats });
        setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
        setSaved(true);
        setStatus("ready");
        if (loss.length > 0) setErrorMsg("项目已恢复；视图转换信息损失：" + loss.map((l) => l.field).join(", "));
      }
      setMixerSaveState("saved");
    } catch (e) {
      setMixerSaveState("error");
      setMixerSaveError("恢复失败：" + errMsg(e));
    }
  }

  async function startPlayback(from: number) {
    if (!score) return;
    stopEnsemble();
    const request = ++playbackRequest.current;
    const bpm = beat?.bpm && beat.bpm > 0 ? beat.bpm : 120;
    const r = rateRef.current;
    const b = boundsRef.current;
    // 练习区间：bounds 为名义 bpm 秒，player 时间基按 rate 缩放
    const endSec = b && from < b.toSec / r ? b.toSec / r : undefined;
    setIsPlaying(true);
    setStartSec(from);
    loopFollowSnapshot.current = { hits: followRef.current.hits, misses: followRef.current.misses };
    try {
      await playScore(score, bpm, (m) => setActiveNotes(m), () => {
        if (loopRef.current && trainerOnRef.current) {
          const f = followRef.current;
          const snap = loopFollowSnapshot.current;
          const success = !followActiveRef.current || (f.misses === snap.misses && f.hits > snap.hits);
          const next = loopCompleted(trainerRef.current, success);
          trainerRef.current = next;
          setTrainer(next);
          if (!next.done) {
            rateRef.current = next.currentRate;
            setRate(next.currentRate);
          }
        }
        if (loopRef.current) {
          const boundsNow = boundsRef.current;
          startPlayback(boundsNow ? boundsNow.fromSec / rateRef.current : 0);
        } else { stopPlayback(); setStartSec(0); }
      }, { rate: r, volume, startSec: from, endSec, metronome, beatsPerBar: score.time_sig.beats, instrument });
      if (request !== playbackRequest.current) return;
      if (timer.current) window.clearInterval(timer.current);
      timer.current = window.setInterval(() => setPlayhead(from + transportSeconds()), 100);
    } catch (e) {
      if (request !== playbackRequest.current) return;
      stopPlayback();
      setErrorMsg("play: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  // Phase 7：循环范围变更即时生效（播放中从新区间起点重启）
  function handleLoopRange(range: LoopRange | null) {
    setLoopRange(range);
    if (isPlayingRef.current && score) {
      const b = range ? loopBounds(score, range, beat) : null;
      startPlayback(b ? b.fromSec / rateRef.current : 0);
    }
  }
  function handleTrainerToggle() {
    if (trainerOn) { setTrainerOn(false); return; }
    const t = initTrainer({ startRate: trainer.startRate, targetRate: trainer.targetRate, step: trainer.step });
    trainerRef.current = t;
    setTrainer(t);
    setTrainerOn(true);
    setLoop(true); // 训练以循环为前提
    rateRef.current = t.currentRate;
    setRate(t.currentRate);
  }
  function handleTrainerConfig(config: TrainerConfig) {
    const t = initTrainer(config);
    trainerRef.current = t;
    setTrainer(t);
    if (trainerOnRef.current) {
      rateRef.current = t.currentRate;
      setRate(t.currentRate);
    }
  }

  function handlePlay() {
    if (isPlaying) {
      const pos = playhead ?? startSec;
      playbackRequest.current += 1;
      stop();
      if (timer.current) window.clearInterval(timer.current);
      setIsPlaying(false);
      setStartSec(pos);
      return;
    }
    startPlayback(startSec);
  }
  function handleStop() {
    stopPlayback();
    setStartSec(0);
  }
  function handleSeek(sec: number) {
    setStartSec(sec);
    if (isPlaying) startPlayback(sec);
    else setPlayhead(sec);
  }

  function loadJasmine() {
    stopPlayback();
    setStartSec(0);
    const sc = jasmineScore();
    jasmineSource.current = sc;
    const au = jasmineAudio();
    const spb = 60 / JASMINE_BPM;
    const totalBeats = sc.parts[0].measures.length * 2;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % 2 === 0) downbeats.push(i * spb); }
    setScore(sc);
    setFile(null);
    setBeat({ beats, downbeats, bpm: JASMINE_BPM, beats_per_bar: 2 });
    setPeaks(au.peaks);
    setDuration(au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setSaved(false);
    setStatus("ready");
  }

  // 规则化创作（Phase 4）：纯规则生成旋律+伴奏，加载为当前 score，走现有播放/编辑/导出链路。
  function handleCompose() {
    stopPlayback();
    setStartSec(0);
    jasmineSource.current = null;
    const sc = composeScore(composeParams);
    const au = composeAudio(sc, composeParams.bpm);
    const spb = (4 / composeParams.beatType) * (60 / composeParams.bpm);
    const totalBeats = composeParams.measures * composeParams.beats;
    const beats: number[] = [];
    const downbeats: number[] = [];
    for (let i = 0; i < totalBeats; i++) { beats.push(i * spb); if (i % composeParams.beats === 0) downbeats.push(i * spb); }
    setScore(sc);
    setFile(null);
    setBeat({ beats, downbeats, bpm: composeParams.bpm, beats_per_bar: composeParams.beats });
    setPeaks(au.peaks);
    setDuration(au.duration);
    setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
    setSaved(false);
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
    stopPlayback();
    setStartSec(0);
    jasmineSource.current = null;
    setStatus("loading");
    setErrorMsg("");
    try {
      let decoded;
      try {
        decoded = await decodeToMonoWav(f);
      } catch (e) {
        setStatus("error");
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        setErrorMsg(`无法读取或处理“${f.name}”。可能是编码不受支持、文件受保护或损坏。\nQQ 音乐 QMC/MFLAC/MGG 等受保护格式不支持，请改用无保护音频。\n技术信息：${detail}`);
        return;
      }
      const wavFile = new File([decoded.wav], "audio.wav", { type: "audio/wav" });
      const res = await fetchScore(wavFile, { instrument });
      setFile(wavFile);
      setScore(res.score);
      setBeat(res.beat);
      setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null);
      setPeaks(computePeaks(decoded.samples, 240));
      setDuration(decoded.duration);
      setSaved(false);
      setStatus("ready");
    } catch (e) {
      setStatus("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function refetch(opts: { beatsPerBar?: number; instrument?: Instrument }) {
    if (!SITE_CAPS.audioUpload || !file) return;
    const target = opts.instrument ?? instrument;
    if (!isTranscriptionInstrument(target)) return;
    stopPlayback();
    try {
      const res = await fetchScore(file, { instrument: target, beatsPerBar: opts.beatsPerBar });
      setScore(res.score); setBeat(res.beat); setFingering(res.fingering);
      setHistory([]); setFuture([]); setEditedKeys(new Set()); setSel(null); setSaved(false);
    } catch (e) {
      setErrorMsg(String(e instanceof Error ? e.message : e));
    }
  }
  const handleMeterChange = (bpb: number) => refetch({ beatsPerBar: bpb });
  async function changeInstrument(i: Instrument) {
    stopPlayback();
    instrumentRef.current = i;
    setInstrument(i);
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

  function applyEdit(next: MusicalScore, key: string) {
    if (!score) return;
    setHistory((h) => [...h, score]);
    setFuture([]);
    setScore(next);
    setEditedKeys((s) => new Set(s).add(key));
    setSaved(false);
  }
  function undo() {
    if (!history.length || !score) return;
    const prev = history[history.length - 1];
    setFuture((f) => [score, ...f]);
    setScore(prev);
    setHistory((h) => h.slice(0, -1));
    setSaved(false);
  }
  function redo() {
    if (!future.length || !score) return;
    const nxt = future[0];
    setHistory((h) => [...h, score]);
    setScore(nxt);
    setFuture((f) => f.slice(1));
    setSaved(false);
  }
  const doShift = (d: number) => sel && score && applyEdit(shiftPitch(score, sel.p, sel.m, sel.e, d), editKey(sel.p, sel.m, sel.e));
  const doCycle = () => sel && score && applyEdit(cycleDuration(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e));
  const doDelete = () => { if (sel && score) { applyEdit(deleteElement(score, sel.p, sel.m, sel.e), editKey(sel.p, sel.m, sel.e)); setSel(null); } };

  function handleSave() {
    if (!score) return;
    localStorage.setItem("sw-project", serializeSavedProject({ score, beat, fingering, instrument, peaks, duration }));
    setSaved(true);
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
    setErrorMsg("");
    try {
      await preloadInstrument("drums");
      await playDrumSample(piece, technique, 100, 0.7);
      return true;
    } catch (e) {
      stopPlayback();
      setErrorMsg(e instanceof Error ? e.message : String(e));
      return false;
    }
  }
  function handleSelect(p: number, m: number, e: number) {
    setSel({ p, m, e });
    if (!isPlaying && !followActive) {
      const el = score?.parts[p]?.measures[m]?.elements[e];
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

  const playheadBeats = playhead != null && beat?.bpm ? (playhead * beat.bpm) / 60 : null;
  const displayNotes = followActive && follow.current ? [follow.current.midi] : activeNotes;
  const displaySel = followActive && follow.current ? { p: 0, m: follow.current.measure, e: follow.current.element } : sel;
  const selNotes = sel && score && fingering[sel.p] ? fingering[sel.p][flatElementIndex(score, sel.p, sel.m, sel.e)]?.notes ?? [] : [];
  const selEl = sel && score ? score.parts[sel.p]?.measures[sel.m]?.elements[sel.e] : null;

  return (
    <AppShell
      gridColumns={GRID[view]}
      onDragOver={SITE_CAPS.audioUpload ? (e) => { e.preventDefault(); setDragOver(true); } : undefined}
      onDragLeave={SITE_CAPS.audioUpload ? () => setDragOver(false) : undefined}
      onDrop={SITE_CAPS.audioUpload ? handleDrop : undefined}
      header={<Header view={view} onView={changeView} onUndo={undo} onRedo={redo} onSave={handleSave} onExport={handleExport} canUndo={history.length > 0} canRedo={future.length > 0} saved={saved} canExport={SITE_CAPS.serverMusicXml && Boolean(score && isTranscriptionInstrument(instrument))} exportHint="线上演示不提供 MusicXML 导出" onExportMidi={handleExportMidi} canExportMidi={Boolean(project || score)} demoMode={SITE_DEMO} />}
      stage={<Suspense fallback={<PanelLoading label="正在加载 3D 乐器舞台…" minHeight={320} />}><InstrumentStage instrument={instrument} onInstrumentChange={changeInstrument} activeNotes={displayNotes} onPick={handlePick} onDrum={handleDrum} fingering={fingering.flat()} low={kbRange.low} high={kbRange.high} ensembleNotes={ensembleNotes ?? undefined} /></Suspense>}
      score={<Suspense fallback={<PanelLoading label="正在加载乐谱渲染…" minHeight={280} />}><ScoreWorkspace score={score} onSelect={handleSelect} selected={displaySel} editedKeys={editedKeys} playheadBeats={playheadBeats} fingering={fingering} instrument={instrument} drumEvents={project?.tracks.find((t) => t.kind === "drums")?.events} /></Suspense>}
      panels={
        <>
          <div style={{ flex: 1, minWidth: 260 }}>
            <EditPanel sel={sel} score={score} onShift={doShift} onCycle={doCycle} onDelete={doDelete} onUndo={undo} onRedo={redo} canUndo={history.length > 0} canRedo={future.length > 0} />
          </div>
          <FingeringPanel notes={selNotes} instrument={instrument} element={selEl} measure={sel ? sel.m + 1 : null} />
          <div style={{ width: 300 }}>
            <FollowPanel active={followActive} onToggle={toggleFollow} disabled={!score || !isTranscriptionInstrument(instrument)} state={follow.state} targets={follow.targets} current={follow.current} error={follow.error} listening={follow.listening} />
          </div>
          <MixerPanel
            project={project}
            isPlaying={ensemblePlaying}
            onPlay={() => void startEnsemble()}
            onStop={stopEnsemble}
            onMixerChange={applyMixer}
            onPresetChange={applyPreset}
            onSave={() => void handleProjectSave()}
            onLoad={() => void handleProjectLoad()}
            saveState={mixerSaveState}
            saveError={mixerSaveError}
          />
          <PracticePanel
            measureCount={score?.parts[0]?.measures.length ?? 0}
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
          {composeOpen && (
            <ComposePanel params={composeParams} onChange={setComposeParams} onGenerate={handleCompose} onClose={() => setComposeOpen(false)} />
          )}
        </>
      }
      waveform={<Waveform peaks={peaks} duration={duration} beat={beat} playhead={playhead} onSeek={handleSeek} />}
      transport={
        <Toolbar
          status={status} errorMsg={errorMsg} bpm={beat?.bpm ?? null} beatsPerBar={score?.time_sig.beats ?? null}
          isPlaying={isPlaying} onUpload={handleUpload} onPlay={handlePlay} onStop={handleStop} onMeterChange={isTranscriptionInstrument(instrument) ? handleMeterChange : undefined} onDemo={loadJasmine}
          rate={rate} onRate={setRate} volume={volume} onVolume={(v) => { setVolumeState(v); setVolume(v); }}
          tonePreset={tonePreset} onTonePreset={handleTonePreset}
          metronome={metronome} onMetronome={() => setMetronome((m) => !m)} loop={loop} onLoop={() => setLoop((l) => !l)} playbackDisabled={instrument === "drums"}
          recordState={recState} recordSeconds={recSeconds} recordError={recError} onRecordToggle={handleRecordToggle}
          onCompose={() => setComposeOpen((o) => !o)} composeOpen={composeOpen}
          audioUploadEnabled={SITE_CAPS.audioUpload} microphoneEnabled={SITE_CAPS.microphone} demoMode={SITE_DEMO}
        />
      }
      overlay={
        (dragOver || status === "loading") ? (
          <div style={{ position: "absolute", inset: 0, background: "rgba(246,247,251,.7)", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, pointerEvents: "none" }}>
            <div style={{ background: C.surface, border: `2px dashed ${C.primary}`, borderRadius: 18, padding: "24px 40px", textAlign: "center", boxShadow: "0 16px 40px rgba(15,18,34,.12)" }}>
              {status === "loading" ? <div className="sw-spin" style={{ margin: "0 auto" }} /> : <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}><NoteSprite title="上传音频" size={40} /><Sparkle title="上传装饰" size={22} /></div>}
              <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, marginTop: 6 }}>{status === "loading" ? "正在解析音频 · 转谱中" : "松开以上传音频"}</div>
              <div style={{ fontSize: 12, color: C.ink2, marginTop: 4 }}>MP3 / WAV / FLAC / M4A</div>
            </div>
          </div>
        ) : null
      }
    />
  );
}