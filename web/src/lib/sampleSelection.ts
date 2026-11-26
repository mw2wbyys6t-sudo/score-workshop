import { isInstrument, type Instrument } from "./instrument";

export interface SampleSource {
  url: string;
  version: string;
  archiveSha256?: string;
}

export interface SampleLayer {
  velocityLow: number;
  velocityHigh: number;
  low: number;
  high: number;
  center: number;
  string?: string;
  variants: string[];
}

export interface SampleGroup {
  key: string;
  piece: string;
  technique: string;
  layers: SampleLayer[];
}

export interface InstrumentManifest {
  version: 1;
  instrument: Instrument;
  license: string;
  source: SampleSource;
  checksums: Record<string, string>;
  groups: SampleGroup[];
}

export interface SamplePick {
  group: SampleGroup;
  layer: SampleLayer;
  variant: string;
  index: number;
  playbackRate: number;
}

export class SampleRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SampleRangeError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerIn(value: unknown, low: number, high: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high;
}

export function validateVelocity(velocity: number): number {
  if (!isIntegerIn(velocity, 1, 127)) throw new RangeError(`velocity must be an integer from 1 to 127; received ${velocity}`);
  return velocity;
}

const SAMPLE_EXTENSION = /\.(flac|mp3|ogg|m4a)$/i;

function validateUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !url || url.startsWith("/") || /[\\:]/.test(url) || !SAMPLE_EXTENSION.test(url)) {
    throw new Error("sample must be a relative .flac, .mp3, .ogg or .m4a URL");
  }
  if (url.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("sample must be a normalized relative sample URL");
}

function validateLayer(value: unknown, path: string): asserts value is SampleLayer {
  if (!isRecord(value)) throw new Error(`${path} must be an object`);
  if (!isIntegerIn(value.velocityLow, 1, 127) || !isIntegerIn(value.velocityHigh, 1, 127) || value.velocityLow > value.velocityHigh) {
    throw new Error(`${path} has invalid velocity bounds`);
  }
  if (!isIntegerIn(value.low, 0, 127) || !isIntegerIn(value.high, 0, 127) || value.low > value.high) {
    throw new Error(`${path} has invalid key bounds`);
  }
  if (!isIntegerIn(value.center, 0, 127) || value.center < value.low || value.center > value.high) {
    throw new Error(`${path}.center must be inside its declared key range`);
  }
  if (value.string !== undefined && (typeof value.string !== "string" || !value.string)) throw new Error(`${path}.string is invalid`);
  if (!Array.isArray(value.variants) || value.variants.length === 0) throw new Error(`${path}.variants must not be empty`);
  value.variants.forEach(validateUrl);
}

export function validateManifest(value: unknown): InstrumentManifest {
  if (!isRecord(value) || value.version !== 1 || !isInstrument(value.instrument)) throw new Error("invalid sample manifest header");
  if (typeof value.license !== "string" || !value.license) throw new Error("sample manifest license is required");
  if (!isRecord(value.source) || typeof value.source.url !== "string" || !value.source.url || typeof value.source.version !== "string" || !value.source.version) {
    throw new Error("sample manifest source is required");
  }
  if (!isRecord(value.checksums)) throw new Error("sample manifest checksums are required");
  if (!Array.isArray(value.groups) || value.groups.length === 0) throw new Error("sample manifest groups must not be empty");

  const keys = new Set<string>();
  const variants = new Set<string>();
  for (const [groupIndex, group] of value.groups.entries()) {
    const path = `groups[${groupIndex}]`;
    if (!isRecord(group) || typeof group.key !== "string" || !group.key || keys.has(group.key)) throw new Error(`${path}.key must be non-empty and unique`);
    keys.add(group.key);
    if (typeof group.piece !== "string" || !group.piece || typeof group.technique !== "string" || !group.technique) throw new Error(`${path} piece/technique are required`);
    if (!Array.isArray(group.layers) || group.layers.length === 0) throw new Error(`${path}.layers must not be empty`);
    const layerKeys = new Set<string>();
    for (const [layerIndex, layer] of group.layers.entries()) {
      validateLayer(layer, `${path}.layers[${layerIndex}]`);
      const identity = `${layer.velocityLow}:${layer.velocityHigh}:${layer.center}:${layer.string ?? ""}`;
      if (layerKeys.has(identity)) throw new Error(`${path} has a duplicate layer`);
      layerKeys.add(identity);
      for (const variant of layer.variants) variants.add(variant);
    }
  }
  for (const [variant, hash] of Object.entries(value.checksums)) {
    validateUrl(variant);
    if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) throw new Error(`invalid PCM checksum for ${variant}`);
    if (!variants.has(variant)) throw new Error(`checksum references unknown sample ${variant}`);
  }
  for (const variant of variants) {
    if (!(variant in value.checksums)) throw new Error(`missing checksum for ${variant}`);
  }
  return value as unknown as InstrumentManifest;
}

export function pickSample(
  groups: SampleGroup[],
  midi: number,
  velocity: number,
  cursors: Map<string, number>,
  key?: string,
): SamplePick {
  validateVelocity(velocity);
  if (!isIntegerIn(midi, 0, 127)) throw new SampleRangeError(`invalid MIDI note ${midi}`);
  const group = key === undefined
    ? groups.find((candidate) => candidate.layers.some((layer) => midi >= layer.low && midi <= layer.high))
    : groups.find((candidate) => candidate.key === key);
  if (!group) throw new SampleRangeError(`no native sample for ${key ?? `MIDI ${midi}`}`);
  const layers = group.layers.filter((layer) => midi >= layer.low && midi <= layer.high && velocity >= layer.velocityLow && velocity <= layer.velocityHigh);
  if (layers.length === 0) throw new SampleRangeError(`no native sample for ${key ?? `MIDI ${midi}`} at velocity ${velocity}`);

  const choices = layers.flatMap((layer) => layer.variants.map((variant) => ({ layer, variant })));
  const centers = [...new Set(layers.map((layer) => layer.center))].join(",");
  const velocityBounds = [...new Set(layers.map((layer) => `${layer.velocityLow}:${layer.velocityHigh}`))].join(",");
  const cursorKey = `${group.key}:${centers}:${velocityBounds}`;
  const index = cursors.get(cursorKey) ?? 0;
  cursors.set(cursorKey, (index + 1) % choices.length);
  const choice = choices[index % choices.length];
  return {
    group,
    layer: choice.layer,
    variant: choice.variant,
    index,
    playbackRate: 2 ** ((midi - choice.layer.center) / 12),
  };
}
