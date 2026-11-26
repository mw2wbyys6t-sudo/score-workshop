# Real Sampled Instruments Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Deliver fail-closed, real multi-velocity-layer sample playback for guitar, piano, bass and drums, with one instrument type and honest UI states.

**Architecture:** Generated immutable JSON manifests describe every sample and source mapping. Pure selection/validation code chooses native samples; a lazy Tone.Player/ToneAudioBuffer engine loads each instrument fully before Transport scheduling. UI consumes the same canonical type and never sends bass/drums to pitched-only transcription endpoints in phase 1.

**Tech Stack:** TypeScript, React 19, Tone.js 15, Vite 8, Vitest, Python 3.14 asset builder, FFmpeg FLAC encoder, existing Rust axum API.

**Spec:** `docs/superpowers/specs/2026-11-24-real-instrument-sampling-design.md`

## Global Constraints

- Real recordings only; no oscillator, Karplus-Strong or synthesis fallback for instruments.
- Missing, corrupt, unsupported or incomplete samples must raise an error before playback and stop all voices.
- Preserve source-declared velocity layers, round-robin, PCM, sample rate and bit depth.
- No undeclared transposition; Growlybass MIDI 28–32 must fail.
- Lossless FLAC web assets, source ZIP SHA-256 verification, source URLs, fixed versions, licenses and PCM hashes recorded.
- Keep Rust backend and existing guitar/piano transcription APIs unchanged.
- No git commits unless the user explicitly requests one.
- Preserve all unrelated dirty and untracked files.

---

### Task 1: Canonical instrument model and pure sample selection

**Files:**
- Create: `web/src/lib/instrument.ts`
- Create: `web/src/lib/sampleSelection.ts`
- Create: `web/src/lib/sampleSelection.test.ts`
- Modify: `web/src/types/ScoreElement.ts`
- Modify: `web/src/App.tsx:19` to import the canonical type
- Modify: `web/src/lib/api.ts` to consume that type while keeping transcription/fingering restricted to guitar/piano

**Interfaces:**
```ts
export const INSTRUMENTS = ["guitar", "piano", "bass", "drums"] as const;
export type Instrument = (typeof INSTRUMENTS)[number];
export type PitchedInstrument = Exclude<Instrument, "drums">;
export interface SampleLayer {
  velocityLow: number; velocityHigh: number;
  low: number; high: number; center: number; string?: string;
  variants: string[];
}
export interface SampleGroup { key: string; piece: string; technique: string; layers: SampleLayer[]; }
export interface SampleSource { url: string; version: string; archiveSha256?: string; }
export interface InstrumentManifest {
  version: 1; instrument: Instrument; license: string; source: SampleSource;
  checksums: Record<string, string>;
  groups: SampleGroup[];
}
export interface SamplePick { group: SampleGroup; layer: SampleLayer; variant: string; index: number; }
export class SampleRangeError extends Error {}
export function pickSample(groups: SampleGroup[], midi: number, velocity: number, cursors: Map<string, number>, key?: string): SamplePick;
export function validateVelocity(velocity: number): number;
export function validateManifest(value: unknown): InstrumentManifest;
```

- [x] Write tests for velocity 1/60/61/95/96/120/121/127, four-variant cycling, separate cursor per pitch/layer, missing group, malformed layer, invalid velocity and duplicate ranges. Bass 28/32 must throw `SampleRangeError`; 33 must select its native layer.
- [x] Run `npm --prefix web test -- src/lib/sampleSelection.test.ts`; verify the new tests fail before implementation.
- [x] Implement exact SFZ range semantics: low <= midi <= high; velocity <= high; first matching group only; within a selected layer round-robin `variants[index % variants.length]`; cursor key must include group/key/center/layer bounds; reject zero variants and invalid velocity 0, 128, fractional or NaN.
- [x] Add optional `velocity?: number` to `ScoreElement`; add a pure default of 100 where score events are built. Do not change Rust serialization.
- [x] Replace duplicated frontend unions with `Instrument`; `ScoreOpts.instrument` and `fetchFingering` remain `PitchedInstrument` so drums/bass cannot be mislabeled as guitar. Reject bass uploads/refetch/fingering requests explicitly at the UI boundary in phase 1.
- [x] Run selection tests and `npm --prefix web run build`; both must pass.

### Task 2: Reproducible source acquisition and FLAC manifest builder

**Files:**
- Create: `scripts/build-sample-assets.py`
- Create: `scripts/test-sample-assets.py`
- Create: `web/public/samples/{guitar,piano,bass,drums}.json`
- Create: `web/public/samples/LICENSE.txt`
- Create: `web/public/samples/provenance.json`
- Modify: `.gitignore` only if source-cache exclusions are missing

**Interfaces:**
```text
python scripts/build-sample-assets.py --cache F:/tmp/instrument-samples --verify-only
python scripts/build-sample-assets.py --cache F:/tmp/instrument-samples
python scripts/test-sample-assets.py
```

**Inputs and exact package hashes:**
- Piano WAV: `https://github.com/facebookincubator/Meta-open-sound/releases/download/meta-piano-v1.0.0/meta-open-sound-meta-piano-wav.zip`, SHA-256 `0536f29ea2342fe63571d3031e9c8edde2558f6abf7f31ebc866dee3a635bf60`, CC0.
- Steel guitar WAV: `https://github.com/facebookincubator/Meta-open-sound/releases/download/meta-steel-guitar-v1.0.0/meta-open-sound-meta-steel-guitar-wav.zip`, SHA-256 `caaa8a9c07217f4a82d1dfd9f5657c286155464b66bf4dd27797811c2558a909`, CC0.
- Growlybass: `https://github.com/sfzinstruments/karoryfer.growlybass/releases/download/v1.002/Karoryfer.Growlybass.v1.002.zip`, SHA-256 measured from the verified download (record it in provenance), CC0.
- Big Rusty Drums: `https://github.com/sfzinstruments/karoryfer.big-rusty-drums/releases/download/v1.100/Big_Rusty_Drums_1100.zip`, SHA-256 measured from the verified download (record it in provenance), CC0.

**Generated shape:**
```json
{"version":1,"instrument":"bass","license":"CC0-1.0","source":{"url":"https://github.com/sfzinstruments/karoryfer.growlybass","version":"v1.002"},"groups":[{"key":"33","piece":"bass","technique":"sustain","layers":[{"velocityLow":1,"velocityHigh":60,"low":33,"high":38,"center":37,"variants":["bass/33/pp_1.flac","bass/33/pp_2.flac","bass/33/pp_3.flac","bass/33/pp_4.flac"]},{"velocityLow":61,"velocityHigh":95,"low":33,"high":38,"center":37,"variants":["bass/33/p_1.flac","bass/33/p_2.flac","bass/33/p_3.flac","bass/33/p_4.flac"]},{"velocityLow":96,"velocityHigh":120,"low":33,"high":38,"center":37,"variants":["bass/33/f_1.flac","bass/33/f_2.flac","bass/33/f_3.flac","bass/33/f_4.flac"]},{"velocityLow":121,"velocityHigh":127,"low":33,"high":38,"center":37,"variants":["bass/33/ff_1.flac","bass/33/ff_2.flac","bass/33/ff_3.flac","bass/33/ff_4.flac"]}]}]}
```

- [x] Write builder tests with synthetic filenames proving exact counts and no dropped layers. A test fixture must fail if one expected velocity/RR file disappears or if a generated range is widened without source evidence.
- [x] Implement verified download/cache, ZIP hash check, safe extraction, FLAC conversion via FFmpeg (`ffmpeg -i input.wav -c:a flac -sample_fmt s32 output.flac`, preserving source rate/channels), and PCM verification by decoding both source and FLAC with FFmpeg to `s32le` and comparing SHA-256. Never downsample or mix to mono.
- [x] Parse Meta manifests for exact note/layer/string mappings. Piano must produce 352 files; guitar 375; guitar duplicate-pitch groups must include actual sampled strings and round-robin among their variants.
- [x] Parse Growlybass clean SFZ respecting `<group>` inheritance and `#` includes. Produce one MIDI-key group per native range, four layers with velocity bounds 1–60, 61–95, 96–120, 121–127 and four RR each. Never map below key 33.
- [x] Parse Big Rusty sample-level SFZ files for kick, snare center/top, closed/open hi-hat, four toms, ride and crash. Preserve all source velocity/RR variants for each selected key/articulation; record excluded articulations and mic positions. Do not claim the excluded SFZ microphone/EQ/mute-group engine is reproduced.
- [x] Generate deterministic names, compact manifests, provenance and measured asset-size report. Include PCM SHA-256 for every output and source filename. Fail on missing, duplicate or corrupt expected files.
- [x] Run builder tests, then `--verify-only`, then a full build. Inspect measured total bytes, per-instrument counts/ranges and source hashes. Record actual outputs in `web/public/samples/provenance.json`.

### Task 3: Lazy sample bank with complete preflight and stop-all

**Files:**
- Create: `web/src/lib/sampleBank.ts`
- Create: `web/src/lib/sampleBank.test.ts`
- Modify: `web/src/lib/player.ts` to remove instrument synthesizers

**Interfaces:**
```ts
export type BankState = "idle" | "loading" | "ready" | "error";
export interface SampleBankStatus { state: BankState; loaded: number; total: number; error: string | null; }
export function getSampleBankStatus(): SampleBankStatus;
export function subscribeSampleBank(listener: () => void): () => void;
export async function loadInstrument(instrument: Instrument): Promise<void>;
export async function playSample(instrument: Instrument, midi: number, velocity: number, duration: number, time?: number): Promise<void>;
export function playDrumSample(piece: string, technique: string, velocity: number, duration: number, time?: number): Promise<void>;
export function stopSamples(): void;
```

- [x] Write failing tests using injectable manifest loader, fetch/decode factory and clock: complete preflight before ready; one bad URL/decode rejects and clears bank; unsupported bass key rejects without Player creation; voices are independent; `stopSamples` stops every active voice; each layer/pitch RR advances independently; repeated failed load can retry.
- [x] Run `npm --prefix web test -- src/lib/sampleBank.test.ts`; confirm red.
- [x] Implement one manifest fetch per instrument, strict structural validation and `Promise.all` loading of every unique URL with `Tone.ToneAudioBuffer.fromUrl`. Loading state must report loaded/total. Cache buffer promises so duplicate URLs decode once.
- [x] Implement native `pickSample` selection before Player creation. Each trigger creates `new Tone.Player(buffer).connect(masterGain)`, calls `start(time, 0, duration)` with a very short 5 ms fade at both boundaries, and registers an `onstop` cleanup. No synthesis or resampling/pitch shift.
- [x] Implement stop-all: cancel Transport first, call `stop()` on every active Player, clear the active set and disconnect stopped voices. Loading is invalidated so stale async completion cannot create playable voices.
- [x] Make tests pass, then run TypeScript build. Browser network verification must show `.flac`, not synthesized instrument nodes.

### Task 4: Transport integration and four-instrument UI

**Files:**
- Modify: `web/src/lib/player.ts`
- Modify: `web/src/App.tsx:73-109,152-197,247,294-301`
- Modify: `web/src/components/InstrumentStage.tsx:47-102`
- Modify: `web/src/components/FingeringPanel.tsx:15-42`
- Modify: `web/src/components/Toolbar.tsx` only if an explicit sample-error banner is needed

**Interfaces:** retain `playNote`, `playScore`, `setVolume`, `stop`, `transportSeconds`; add `preloadInstrument(instrument): Promise<void>` and `getPlaybackError(): string | null`.

- [x] Write a player integration test using a fake bank: all score pitches/velocities are preflighted, unsupported bass notes reject before `Transport.start`, stop clears scheduled events and voices, and metronome remains a separate synthesized click (not an instrument substitute).
- [x] Replace `Tone.PluckSynth`, instrument `Tone.Synth` and `Tone.PolySynth` with `playSample`. Preload the selected bank, validate every pitched event before scheduling any event, and use `element.velocity ?? 100`. `playNote` propagates errors to its caller.
- [x] Add four buttons and labels 吉他/钢琴/贝斯/架子鼓. Changing instrument stops playback. Preload only after a trusted click; show bank state and progress in the stage.
- [x] For bass/drums render an explicit phase-1 notice: real sampled audition and existing melody playback only; fingering/TAB/drum notation/3D/follow teaching arrive later. Never render piano as a fallback or send bass/drums to `/api/fingering`/`/api/score`.
- [x] Catch `playNote` errors, stop playback, show a persistent visible sample error and clear active notes. `handleUpload`, `refetch` and export guard non-guitar/piano selections.
- [x] Disable follow for bass/drums in phase 1 so pitch-only evaluation is not presented as bass/drum teaching. Keep guitar/piano existing behavior.
- [x] Run all Vitest tests and `npm --prefix web run build`.

### Task 5: Real browser, audio and failure-path verification

**Files:**
- Create: `docs/real-samples-phase-1-verification.md`
- Create: `docs/screenshots/real-samples-{guitar,piano,bass,drums,error}.png`

- [x] Start existing Vite dev server and open it with Chrome DevTools. Use a real trusted click for each instrument; programmatic clicks alone do not unlock AudioContext.
- [x] Observe non-zero analyser output after trusted guitar/piano/bass notes and drum triggers. Confirm FLAC responses 200, decoded buffers equal manifest counts and no instrument synthesis fallback.
- [x] Verify velocity changes choose different manifest files, repeated triggers cycle RR, overlapping drum voices remain independent and Stop ends all active voices.
- [x] With a test-only manifest or route interception, verify one missing FLAC, one decode failure, one invalid manifest and bass MIDI 28 produce visible errors and no Transport playback. Restore routes immediately.
- [x] Test score play, pause/resume, seek, loop, tempo, volume, metronome and score highlight for guitar/piano. Check four selection states and no backend calls for bass/drums.
- [x] Capture actual screenshots, console/network evidence, measured asset bytes and load time. Record every executed command and result in the verification report; do not estimate.
- [x] Report completed phase-1 behavior, explicit later-phase gaps and any defect found. Do not claim whole-SFZ-engine equivalence or unmeasured “perfect” audio identity.

## Completion Gate

All tests/build pass; all four sample banks load complete; trusted-click audio is non-silent; failure paths are audible/visible as specified; no instrument synthesizer remains; actual screenshots and provenance exist. Commit only if explicitly requested.
