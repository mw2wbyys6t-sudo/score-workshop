import * as Tone from "tone";
import { getSampleAudioContext } from "./audioContext";
import {
  TONE_ROUTES,
  assertTonePreset,
  assertToneRoute,
  getPresetRouteSettings,
  getRouteToneSettings,
  type TonePreset,
  type ToneRoute,
} from "./tonePresets";

export type SampleMaster = Tone.ToneAudioNode & { gain: { value: number } };

export interface SampleToneGraph {
  input(route: ToneRoute): Tone.ToneAudioNode;
  setPreset(preset: TonePreset): void;
  resetRoom(): void;
  dispose(): void;
}

interface RouteNodes {
  input: Tone.Gain;
  raw: Tone.Gain;
  highpass: Tone.Filter;
  eq: Tone.EQ3;
  compressor: Tone.Compressor;
  trim: Tone.Gain;
  dry: Tone.Gain;
  send: Tone.Gain;
}

const SMOOTH_SECONDS = 0.02;
const EQ_Q = 0.707;
const COMPRESSOR_KNEE = 12;

export function createSampleToneGraph(master: SampleMaster, routes: readonly ToneRoute[] = TONE_ROUTES): SampleToneGraph {
  const context = getSampleAudioContext();
  const built = new Map<ToneRoute, RouteNodes>();
  let currentPreset: TonePreset = "natural";
  let room: Tone.Freeverb | undefined;

  const gain = (value: number) => new Tone.Gain({ context, gain: value });

  for (const route of routes) {
    const settings = getRouteToneSettings(route);
    const eq = new Tone.EQ3({ context, low: settings.lowDb, mid: settings.midDb, high: settings.highDb, lowFrequency: settings.lowFrequencyHz, highFrequency: settings.highFrequencyHz });
    eq.Q.value = EQ_Q;
    const nodes: RouteNodes = {
      input: gain(1),
      raw: gain(0),
      highpass: new Tone.Filter({ context, frequency: settings.highpassHz, type: "highpass", rolloff: -12, Q: EQ_Q }),
      eq,
      compressor: new Tone.Compressor({ context, threshold: settings.compressorThresholdDb, ratio: settings.compressorRatio, attack: settings.attackSeconds, release: settings.releaseSeconds, knee: COMPRESSOR_KNEE }),
      trim: gain(Tone.dbToGain(settings.trimDb)),
      dry: gain(1),
      send: gain(0),
    };
    nodes.input.connect(nodes.raw);
    nodes.raw.connect(master);
    nodes.input.connect(nodes.highpass);
    nodes.highpass.connect(nodes.eq);
    nodes.eq.connect(nodes.compressor);
    nodes.compressor.connect(nodes.trim);
    nodes.trim.connect(nodes.dry);
    nodes.dry.connect(master);
    nodes.trim.connect(nodes.send);
    built.set(route, nodes);
  }

  const roomReturn = gain(0);
  roomReturn.connect(master);

  const writeGain = (target: Tone.Gain["gain"], value: number, smooth: boolean) => {
    if (smooth) target.rampTo(value, SMOOTH_SECONDS, context.currentTime);
    else target.value = value;
  };

  const makeRoom = () => {
    const next = new Tone.Freeverb({ context, roomSize: 0.48, dampening: 5200, wet: 1 });
    for (const nodes of built.values()) nodes.send.connect(next);
    next.connect(roomReturn);
    return next;
  };

  const replaceRoom = (audible: boolean) => {
    const previous = room;
    room = undefined;
    roomReturn.gain.cancelScheduledValues(context.currentTime);
    roomReturn.gain.value = 0;
    if (previous) {
      previous.disconnect();
      previous.dispose();
    }
    const next = makeRoom();
    room = next;
    roomReturn.gain.cancelScheduledValues(context.currentTime);
    roomReturn.gain.value = audible ? 1 : 0;
  };

  const applyPreset = (preset: TonePreset, smooth: boolean) => {
    assertTonePreset(preset);
    const plans = routes.map((route) => ({ route, target: getPresetRouteSettings(preset, route) }));

    if (preset === "room") {
      if (!room) replaceRoom(false);
    } else if (room) {
      roomReturn.gain.cancelScheduledValues(context.currentTime);
      roomReturn.gain.value = 0;
      const previous = room;
      room = undefined;
      previous.disconnect();
      previous.dispose();
    }

    for (const { route, target } of plans) {
      const nodes = built.get(route)!;
      writeGain(nodes.raw.gain, target.rawGain, smooth);
      writeGain(nodes.trim.gain, Tone.dbToGain(target.trimDb), smooth);
      writeGain(nodes.dry.gain, target.dryGain, smooth);
      writeGain(nodes.send.gain, target.roomSendDb === null ? 0 : Tone.dbToGain(target.roomSendDb), smooth);
    }

    if (preset === "room") writeGain(roomReturn.gain, 1, smooth);
    currentPreset = preset;
  };

  applyPreset("natural", false);

  return {
    input(route) {
      assertToneRoute(route);
      const nodes = built.get(route);
      if (!nodes) throw new Error(`音色图未包含路由：${route}`);
      return nodes.input;
    },
    setPreset(preset) {
      applyPreset(preset, true);
    },
    resetRoom() {
      if (room) replaceRoom(currentPreset === "room");
    },
    dispose() {
      roomReturn.gain.cancelScheduledValues(context.currentTime);
      roomReturn.gain.value = 0;
      for (const nodes of built.values()) {
        for (const node of [nodes.input, nodes.raw, nodes.highpass, nodes.eq, nodes.compressor, nodes.trim, nodes.dry, nodes.send]) {
          node.disconnect();
          node.dispose();
        }
      }
      roomReturn.disconnect();
      roomReturn.dispose();
      room?.disconnect();
      room?.dispose();
      room = undefined;
    },
  };
}
