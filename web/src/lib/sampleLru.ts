/**
 * 纯 LRU 缓存（Phase 8）：按条数或加权字节预算淘汰最久未用条目。
 * 与音频/Tone 无关，可独立单测；sampleBank 用其约束已解码采样的内存占用。
 */

export interface SampleLruOptions<K, V> {
  /** 总权重预算（条数模式下每条 weight=1；字节模式下为解码字节数）。必须为正整数。 */
  capacity: number;
  /** 条目被淘汰/删除/清空时回调（用于 dispose buffer 等资源释放）。 */
  onEvict?: (key: K, value: V) => void;
  /** 返回 false 的条目跳过淘汰（如正在发声的采样）；全部受保护时允许临时超预算。 */
  canEvict?: (key: K, value: V) => boolean;
}

interface Entry<V> {
  value: V;
  weight: number;
}

export class SampleLru<K, V> {
  private readonly entries = new Map<K, Entry<V>>(); // Map 迭代序 = 插入序；touch 时 delete+set 移到末尾（MRU）
  private totalWeight = 0;
  readonly capacity: number;
  private readonly onEvict?: (key: K, value: V) => void;
  private readonly canEvict?: (key: K, value: V) => boolean;

  constructor(options: SampleLruOptions<K, V>) {
    const { capacity, onEvict, canEvict } = options;
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError(`SampleLru capacity must be a positive integer; received ${capacity}`);
    }
    this.capacity = capacity;
    this.onEvict = onEvict;
    this.canEvict = canEvict;
  }

  get size(): number {
    return this.entries.size;
  }

  get weight(): number {
    return this.totalWeight;
  }

  has(key: K): boolean {
    return this.entries.has(key);
  }

  /** 命中则刷新最近使用并返回值；未命中返回 undefined。 */
  get(key: K): V | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.touch(key);
    return entry.value;
  }

  /** 刷新最近使用；返回是否存在该条目。 */
  touch(key: K): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return true;
  }

  /** 插入/更新条目（weight 缺省 1），随后按预算从最久未用开始淘汰。 */
  set(key: K, value: V, weight = 1): void {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new RangeError(`SampleLru weight must be a non-negative finite number; received ${weight}`);
    }
    const previous = this.entries.get(key);
    if (previous) {
      this.totalWeight -= previous.weight;
      this.entries.delete(key);
    }
    this.entries.set(key, { value, weight });
    this.totalWeight += weight;
    this.evictOverBudget();
  }

  /** 删除条目并触发 onEvict；返回是否删除成功。 */
  delete(key: K): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    this.entries.delete(key);
    this.totalWeight -= entry.weight;
    this.onEvict?.(key, entry.value);
    return true;
  }

  /** 清空全部条目，逐条触发 onEvict。 */
  clear(): void {
    for (const key of [...this.entries.keys()]) this.delete(key);
  }

  /** 当前条目键，按 LRU → MRU 顺序。 */
  keys(): K[] {
    return [...this.entries.keys()];
  }

  private evictOverBudget(): void {
    if (this.totalWeight <= this.capacity) return;
    for (const key of [...this.entries.keys()]) {
      if (this.totalWeight <= this.capacity) return;
      const entry = this.entries.get(key)!;
      if (this.canEvict && !this.canEvict(key, entry.value)) continue;
      this.delete(key);
    }
  }
}