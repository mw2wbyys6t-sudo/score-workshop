/**
 * 舞台粒子：固定容量环形池 + 确定性随机，事件驱动发射。
 * 每帧零分配，长帧 dt 被夹紧，避免后台标签页回前台时粒子瞬移。
 */

export type ParticleQuality = "high" | "low" | "off";

/** 单帧积分上限：高于正常慢帧（10fps），只拦截后台标签页回前台的巨帧。 */
export const MAX_PARTICLE_STEP = 0.1;

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export interface ParticlePool {
  capacity: number;
  particles: Particle[];
  cursor: number;
}

export interface BurstOptions {
  origin: readonly [number, number, number];
  count: number;
  seed: number;
  color: readonly [number, number, number];
  speed?: number;
  life?: number;
  size?: number;
}

const GRAVITY = 3.4;
const DRAG = 0.6;
const DEFAULT_SPEED = 1.6;
const DEFAULT_LIFE = 0.9;
const DEFAULT_SIZE = 0.09;

export function particleBudget(quality: ParticleQuality): number {
  if (quality === "high") return 18;
  if (quality === "low") return 7;
  return 0;
}

function deadSlot(): Particle {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0, size: 0, r: 0, g: 0, b: 0 };
}

export function createParticlePool(capacity: number): ParticlePool {
  const size = Math.max(0, Math.floor(capacity));
  return { capacity: size, particles: Array.from({ length: size }, deadSlot), cursor: 0 };
}

/** mulberry32：同种子必得同序列，便于测试与复现。 */
function rng(seed: number): () => number {
  let a = (seed | 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function emitBurst(pool: ParticlePool, options: BurstOptions): number {
  const wanted = Math.floor(options.count);
  if (pool.capacity === 0 || wanted <= 0) return 0;
  const written = Math.min(wanted, pool.capacity);
  const next = rng(options.seed);
  const speed = options.speed ?? DEFAULT_SPEED;
  const life = options.life ?? DEFAULT_LIFE;
  const size = options.size ?? DEFAULT_SIZE;
  for (let i = 0; i < written; i += 1) {
    const theta = next() * Math.PI * 2;
    const phi = Math.acos(2 * next() - 1);
    const ring = Math.sin(phi);
    let dx = ring * Math.cos(theta);
    let dy = Math.abs(Math.cos(phi)) * 0.9 + 0.25;
    let dz = ring * Math.sin(theta);
    const norm = Math.hypot(dx, dy, dz) || 1;
    const magnitude = speed * (0.4 + 0.6 * next());
    dx = (dx / norm) * magnitude;
    dy = (dy / norm) * magnitude;
    dz = (dz / norm) * magnitude;
    const span = life * (0.7 + 0.6 * next());
    const slot = pool.particles[pool.cursor];
    slot.x = options.origin[0];
    slot.y = options.origin[1];
    slot.z = options.origin[2];
    slot.vx = dx;
    slot.vy = dy;
    slot.vz = dz;
    slot.life = span;
    slot.maxLife = span;
    slot.size = size * (0.6 + 0.8 * next());
    slot.r = options.color[0];
    slot.g = options.color[1];
    slot.b = options.color[2];
    pool.cursor = (pool.cursor + 1) % pool.capacity;
  }
  return written;
}

export function stepParticles(pool: ParticlePool, dt: number): void {
  if (!(dt > 0)) return;
  const step = Math.min(dt, MAX_PARTICLE_STEP);
  const drag = Math.max(0, 1 - DRAG * step);
  for (const p of pool.particles) {
    if (p.life <= 0) continue;
    p.vy -= GRAVITY * step;
    p.vx *= drag;
    p.vy *= drag;
    p.vz *= drag;
    p.x += p.vx * step;
    p.y += p.vy * step;
    p.z += p.vz * step;
    p.life = Math.max(0, p.life - step);
  }
}

export function aliveCount(pool: ParticlePool): number {
  let n = 0;
  for (const p of pool.particles) if (p.life > 0) n += 1;
  return n;
}

export function noteSignature(notes: readonly number[]): string {
  return [...new Set(notes)].sort((a, b) => a - b).join(",");
}

export type NoteGroups = Readonly<Record<string, readonly number[] | undefined>> | null | undefined;

/** 只返回"新发声"的分组：持续音不重复喷粒子，静音不喷。 */
export function changedNoteGroups(prev: NoteGroups, next: NoteGroups): string[] {
  if (!next) return [];
  const changed: string[] = [];
  for (const key of Object.keys(next)) {
    const notes = next[key];
    if (!notes || notes.length === 0) continue;
    const signature = noteSignature(notes);
    if (signature !== noteSignature(prev?.[key] ?? [])) changed.push(key);
  }
  return changed;
}