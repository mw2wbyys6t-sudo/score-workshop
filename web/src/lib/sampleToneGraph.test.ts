import { beforeEach, describe, expect, it, vi } from "vitest";
import { TONE_ROUTES, getRouteToneSettings, type TonePreset, type ToneRoute } from "./tonePresets";

interface MockRamp {
  value: number;
  duration: number;
  startTime: number;
  endTime: number;
}

interface MockParam {
  value: number;
  ramps: MockRamp[];
  rampTo: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

interface MockNode {
  connections: unknown[];
  connect(target: unknown): MockNode;
  disconnect: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  toDestination: ReturnType<typeof vi.fn>;
}

interface MockGain extends MockNode {
  gain: MockParam;
  options: Record<string, unknown>;
}

interface MockProcessor extends MockNode {
  options: Record<string, unknown>;
}

interface MockEq extends MockProcessor {
  Q: { value: number };
}

const state = vi.hoisted(() => {
  const context = { currentTime: 12 };
  return {
    context,
    gains: [] as MockGain[],
    filters: [] as MockProcessor[],
    eqs: [] as MockEq[],
    compressors: [] as MockProcessor[],
    freeverbs: [] as MockProcessor[],
    failNextRoom: false,
    getContext: vi.fn(() => context),
  };
});

vi.mock("tone", () => {
  class Param {
    value: number;
    ramps: MockRamp[] = [];
    rampTo = vi.fn((value: number, duration: number, startTime = state.context.currentTime) => {
      this.value = value;
      this.ramps.push({ value, duration, startTime, endTime: startTime + duration });
      return this;
    });
    cancelScheduledValues = vi.fn(() => this);
    constructor(value = 1) { this.value = value; }
  }
  class Node {
    connections: unknown[] = [];
    connect(target: unknown) { this.connections.push(target); return this; }
    disconnect = vi.fn();
    dispose = vi.fn();
    toDestination = vi.fn(() => this);
  }
  class Gain extends Node {
    gain: Param;
    constructor(public options: Record<string, unknown> = {}) {
      super();
      this.gain = new Param(typeof options.gain === "number" ? options.gain : 1);
      state.gains.push(this);
    }
  }
  class Filter extends Node {
    constructor(public options: Record<string, unknown>) { super(); state.filters.push(this); }
  }
  class Eq extends Node {
    Q = { value: 1 };
    constructor(public options: Record<string, unknown>) { super(); state.eqs.push(this); }
  }
  class Compressor extends Node {
    constructor(public options: Record<string, unknown>) { super(); state.compressors.push(this); }
  }
  class Freeverb extends Node {
    constructor(public options: Record<string, unknown>) {
      super();
      if (state.failNextRoom) {
        state.failNextRoom = false;
        throw new Error("room create failed");
      }
      state.freeverbs.push(this);
    }
  }
  return {
    Gain,
    Filter,
    EQ3: Eq,
    Compressor,
    Freeverb,
    getContext: state.getContext,
    dbToGain: (value: number) => 10 ** (value / 20),
  };
});

import { createSampleToneGraph } from "./sampleToneGraph";

function master() {
  return {
    gain: { value: 0.9 },
    connect: vi.fn(),
    disconnect: vi.fn(),
    dispose: vi.fn(),
    toDestination: vi.fn(),
  } as unknown as Parameters<typeof createSampleToneGraph>[0];
}

let currentMaster: ReturnType<typeof master>;

function routeNodes(index: number) {
  const offset = index * 5;
  return {
    input: state.gains[offset],
    raw: state.gains[offset + 1],
    trim: state.gains[offset + 2],
    dry: state.gains[offset + 3],
    send: state.gains[offset + 4],
  };
}

function roomReturn() {
  return state.gains[state.gains.length - 1];
}

describe("sample tone graph", () => {
  beforeEach(() => {
    state.gains.length = 0;
    state.filters.length = 0;
    state.eqs.length = 0;
    state.compressors.length = 0;
    state.freeverbs.length = 0;
    state.failNextRoom = false;
    state.context.currentTime = 12;
    state.getContext.mockClear();
    currentMaster = master();
  });

  it("builds nine independent routed inputs with the approved processors", () => {
    const graph = createSampleToneGraph(currentMaster);
    expect(state.gains).toHaveLength(46);
    expect(state.freeverbs).toHaveLength(0);
    expect(new Set(TONE_ROUTES.map((_, index) => graph.input(TONE_ROUTES[index]))).size).toBe(9);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      const settings = getRouteToneSettings(route);
      expect(nodes.input.connections).toEqual([nodes.raw, state.filters[index]]);
      expect(nodes.raw.connections).toContain(currentMaster);
      expect(nodes.dry.connections).toContain(currentMaster);
      expect(state.filters[index].options).toMatchObject({ frequency: settings.highpassHz, type: "highpass", rolloff: -12, Q: 0.707 });
      expect(state.eqs[index].options).toMatchObject({ low: settings.lowDb, mid: settings.midDb, high: settings.highDb, lowFrequency: settings.lowFrequencyHz, highFrequency: settings.highFrequencyHz });
      expect(state.eqs[index].Q.value).toBe(0.707);
      expect(state.compressors[index].options).toMatchObject({ threshold: settings.compressorThresholdDb, ratio: settings.compressorRatio, attack: settings.attackSeconds, release: settings.releaseSeconds, knee: 12 });
    });
  });

  it("defaults to natural without allocating a room", () => {
    createSampleToneGraph(currentMaster);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(0);
      expect(nodes.dry.gain.value).toBe(1);
      expect(nodes.send.gain.value).toBe(0);
      expect(nodes.trim.gain.value).toBeCloseTo(10 ** (getRouteToneSettings(route).trimDb / 20));
    });
    expect(roomReturn().gain.value).toBe(0);
    expect(state.freeverbs).toHaveLength(0);
  });

  it("raw enables only the raw branch", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("raw");
    TONE_ROUTES.forEach((_, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(1);
      expect(nodes.trim.gain.value).toBe(1);
      expect(nodes.dry.gain.value).toBe(0);
      expect(nodes.send.gain.value).toBe(0);
    });
    expect(roomReturn().gain.value).toBe(0);
    expect(state.freeverbs).toHaveLength(0);
  });

  it("room adds one shared effect and per-family sends while keeping the same inputs", () => {
    const graph = createSampleToneGraph(currentMaster);
    const inputs = TONE_ROUTES.map((route) => graph.input(route));
    graph.setPreset("room");
    expect(inputs.map((route, index) => graph.input(TONE_ROUTES[index]))).toEqual(inputs);
    expect(state.gains).toHaveLength(46);
    expect(state.freeverbs).toHaveLength(1);
    expect(state.freeverbs[0].options).toMatchObject({ roomSize: 0.48, dampening: 5200, wet: 1 });
    expect(state.freeverbs[0].connections).toContain(roomReturn());
    expect(roomReturn().connections).toContain(currentMaster);
    expect(roomReturn().gain.rampTo).toHaveBeenCalledWith(1, 0.02, 12);
    expect(roomReturn().gain.ramps).toEqual([{ value: 1, duration: 0.02, startTime: 12, endTime: 12.02 }]);
    expect(roomReturn().gain.value).toBe(1);
    TONE_ROUTES.forEach((route, index) => {
      const nodes = routeNodes(index);
      expect(nodes.raw.gain.value).toBe(0);
      expect(nodes.dry.gain.value).toBe(1);
      expect(nodes.send.gain.value).toBeCloseTo(10 ** (getRouteToneSettings(route).roomSendDb / 20));
      expect(nodes.send.connections).toContain(state.freeverbs[0]);
    });
  });

  it("smooths every route target over 20 ms without rebuilding inputs", () => {
    const graph = createSampleToneGraph(currentMaster);
    const inputs = TONE_ROUTES.map((route) => graph.input(route));
    state.gains.forEach((gain) => gain.gain.rampTo.mockClear());
    graph.setPreset("raw");
    TONE_ROUTES.forEach((_, index) => {
      const nodes = routeNodes(index);
      const targets = [
        { param: nodes.raw.gain, value: 1 },
        { param: nodes.trim.gain, value: 1 },
        { param: nodes.dry.gain, value: 0 },
        { param: nodes.send.gain, value: 0 },
      ];
      targets.forEach(({ param, value }) => {
        expect(param.rampTo).toHaveBeenCalledWith(value, 0.02, 12);
        expect(param.ramps).toEqual([{ value, duration: 0.02, startTime: 12, endTime: 12.02 }]);
      });
    });
    expect(state.gains).toHaveLength(46);
    expect(inputs.map((_, index) => graph.input(TONE_ROUTES[index]))).toEqual(inputs);
  });

  it("validates every route before mutating any gain or room", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    state.gains.forEach((gain) => gain.gain.rampTo.mockClear());
    const values = state.gains.map((gain) => gain.gain.value);
    const rooms = state.freeverbs.length;
    expect(() => graph.setPreset("wide" as unknown as TonePreset)).toThrow("未知音色预设");
    expect(state.gains.map((gain) => gain.gain.value)).toEqual(values);
    expect(state.freeverbs).toHaveLength(rooms);
    expect(state.gains.every((gain) => gain.gain.rampTo.mock.calls.length === 0)).toBe(true);
  });

  it("cuts and disposes the old room when leaving the room preset", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    graph.setPreset("natural");
    expect(roomReturn().gain.value).toBe(0);
    expect(roomReturn().gain.cancelScheduledValues).toHaveBeenCalledWith(12);
    expect(oldRoom.disconnect).toHaveBeenCalledOnce();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(1);
  });

  it("resetRoom is a no-op without a room and replaces the room on stop", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.resetRoom();
    expect(state.freeverbs).toHaveLength(0);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    graph.resetRoom();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(2);
    expect(state.freeverbs[1]).not.toBe(oldRoom);
    expect(roomReturn().gain.value).toBe(1);
  });

  it("detaches the old room before replacement and fails closed if recreation throws", () => {
    const graph = createSampleToneGraph(currentMaster);
    graph.setPreset("room");
    const oldRoom = state.freeverbs[0];
    state.failNextRoom = true;
    expect(() => graph.resetRoom()).toThrow("room create failed");
    expect(roomReturn().gain.value).toBe(0);
    expect(oldRoom.disconnect).toHaveBeenCalledOnce();
    expect(oldRoom.dispose).toHaveBeenCalledOnce();
    expect(state.freeverbs).toHaveLength(1);
    graph.setPreset("natural");
    expect(state.freeverbs).toHaveLength(1);
    graph.resetRoom();
    expect(state.freeverbs).toHaveLength(1);
  });

  it("disposes every owned node without disposing the shared master", () => {
    const sharedMaster = master();
    const graph = createSampleToneGraph(sharedMaster);
    graph.setPreset("room");
    graph.dispose();
    state.gains.forEach((gain) => expect(gain.dispose).toHaveBeenCalledOnce());
    state.filters.forEach((filter) => expect(filter.dispose).toHaveBeenCalledOnce());
    state.eqs.forEach((eq) => expect(eq.dispose).toHaveBeenCalledOnce());
    state.compressors.forEach((compressor) => expect(compressor.dispose).toHaveBeenCalledOnce());
    expect(state.freeverbs[0].dispose).toHaveBeenCalledOnce();
    expect(roomReturn().gain.value).toBe(0);
    expect(roomReturn().gain.cancelScheduledValues).toHaveBeenCalledWith(12);
    expect(sharedMaster.dispose).not.toHaveBeenCalled();
  });
});

