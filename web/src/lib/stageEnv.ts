export type StageEnvMode = "live" | "rehearsal";

export interface StageEnvConfig {
  mode: StageEnvMode;
  label: string;
  floor: { color: string; ring: string; radius: number; rings: number };
  backdrop: { color: string; glow: string; led: boolean };
  walls: { color: string; panel: string; panels: number; window: boolean } | null;
  truss: boolean;
  amps: number;
  monitors: number;
  fog: { color: string; density: number };
}

export const STAGE_ENVS: Record<StageEnvMode, StageEnvConfig> = {
  live: {
    mode: "live",
    label: "Live 舞台",
    floor: { color: "#111A28", ring: "#25E6D2", radius: 15.5, rings: 3 },
    backdrop: { color: "#080D16", glow: "#25E6D2", led: true },
    walls: null,
    truss: true,
    amps: 2,
    monitors: 2,
    fog: { color: "#0B1220", density: 0.016 },
  },
  rehearsal: {
    mode: "rehearsal",
    label: "排练室",
    floor: { color: "#2B241F", ring: "#DDAE80", radius: 14.5, rings: 2 },
    backdrop: { color: "#3A2F28", glow: "#F2B880", led: false },
    walls: { color: "#4A3B30", panel: "#6B5543", panels: 4, window: true },
    truss: false,
    amps: 2,
    monitors: 2,
    fog: { color: "#2A211C", density: 0.008 },
  },
};

export function stageEnvConfig(mode: StageEnvMode): StageEnvConfig {
  return STAGE_ENVS[mode];
}
