import { describe, expect, it, vi } from "vitest";
import { SampleLru } from "./sampleLru";

describe("SampleLru 容量与淘汰顺序", () => {
  it("拒绝非法容量", () => {
    expect(() => new SampleLru({ capacity: 0 })).toThrow();
    expect(() => new SampleLru({ capacity: -1 })).toThrow();
    expect(() => new SampleLru({ capacity: Number.NaN })).toThrow();
    expect(() => new SampleLru({ capacity: 1.5 })).toThrow();
  });

  it("按条数容量淘汰最久未用条目（weight 缺省 1）", () => {
    const evicted: string[] = [];
    const lru = new SampleLru<string, number>({ capacity: 2, onEvict: (key) => evicted.push(key) });
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("c", 3);
    expect(lru.size).toBe(2);
    expect(lru.has("a")).toBe(false);
    expect(evicted).toEqual(["a"]);
    expect(lru.keys()).toEqual(["b", "c"]); // LRU → MRU
  });

  it("get 命中会 touch，改变淘汰顺序", () => {
    const lru = new SampleLru<string, number>({ capacity: 2 });
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.get("a")).toBe(1); // a 变为最近使用
    lru.set("c", 3);
    expect(lru.has("b")).toBe(false);
    expect(lru.has("a")).toBe(true);
    expect(lru.keys()).toEqual(["a", "c"]);
  });

  it("touch 未命中返回 false 且不改变顺序", () => {
    const lru = new SampleLru<string, number>({ capacity: 2 });
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.touch("missing")).toBe(false);
    expect(lru.keys()).toEqual(["a", "b"]);
    expect(lru.touch("a")).toBe(true);
    expect(lru.keys()).toEqual(["b", "a"]);
  });

  it("重复 set 同一 key 释放旧值并刷新最近使用，不淘汰新值", () => {
    const evicted: Array<[string, number]> = [];
    const lru = new SampleLru<string, number>({ capacity: 2, onEvict: (key, value) => evicted.push([key, value]) });
    lru.set("a", 1);
    lru.set("b", 2);
    lru.set("a", 9);
    expect(lru.size).toBe(2);
    expect(lru.get("a")).toBe(9);
    expect(evicted).toEqual([["a", 1]]);
    lru.set("c", 3);
    expect(evicted).toEqual([["a", 1], ["b", 2]]);
    expect(lru.keys()).toEqual(["a", "c"]);
  });

  it("get 未命中返回 undefined", () => {
    const lru = new SampleLru<string, number>({ capacity: 2 });
    expect(lru.get("nope")).toBeUndefined();
  });
});

describe("SampleLru 字节预算（加权）", () => {
  it("按权重总和淘汰，直到不超预算", () => {
    const evicted: Array<[string, number]> = [];
    const lru = new SampleLru<string, number>({
      capacity: 35,
      onEvict: (key, value) => evicted.push([key, value]),
    });
    lru.set("a", 1, 10);
    lru.set("b", 2, 20);
    expect(lru.weight).toBe(30);
    lru.set("c", 3, 30); // 60 > 35 → 淘汰 a(10) → 50 > 35 → 淘汰 b(20) → 30
    expect(evicted).toEqual([["a", 1], ["b", 2]]);
    expect(lru.weight).toBe(30);
    expect(lru.keys()).toEqual(["c"]);
  });

  it("更新权重后按新权重淘汰", () => {
    const lru = new SampleLru<string, number>({ capacity: 30 });
    lru.set("a", 1, 10);
    lru.set("b", 2, 10);
    lru.set("a", 1, 25); // a 刷新为 MRU，总权重 35 > 30 → 淘汰 b
    expect(lru.has("b")).toBe(false);
    expect(lru.weight).toBe(25);
  });

  it("单条超预算时淘汰其它条目后也淘汰自身（无保护）", () => {
    const evicted: string[] = [];
    const lru = new SampleLru<string, number>({ capacity: 10, onEvict: (key) => evicted.push(key) });
    lru.set("a", 1, 5);
    lru.set("big", 2, 50);
    expect(lru.size).toBe(0);
    expect(evicted).toEqual(["a", "big"]);
  });
});

describe("SampleLru dispose 与保护", () => {
  it("onEvict 收到 key 与 value，可用于 dispose", () => {
    const disposeA = vi.fn();
    const disposeB = vi.fn();
    const lru = new SampleLru<string, { dispose: () => void }>({
      capacity: 1,
      onEvict: (_key, value) => value.dispose(),
    });
    lru.set("a", { dispose: disposeA });
    lru.set("b", { dispose: disposeB });
    expect(disposeA).toHaveBeenCalledOnce();
    expect(disposeB).not.toHaveBeenCalled();
  });

  it("delete 触发 onEvict；clear 逐条触发", () => {
    const evicted: string[] = [];
    const lru = new SampleLru<string, number>({ capacity: 10, onEvict: (key) => evicted.push(key) });
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.delete("a")).toBe(true);
    expect(lru.delete("a")).toBe(false);
    lru.clear();
    expect(evicted).toEqual(["a", "b"]);
    expect(lru.size).toBe(0);
    expect(lru.weight).toBe(0);
  });

  it("canEvict=false 的条目被跳过，淘汰次久未用", () => {
    const evicted: string[] = [];
    const lru = new SampleLru<string, number>({
      capacity: 2,
      onEvict: (key) => evicted.push(key),
      canEvict: (key) => key !== "pinned",
    });
    lru.set("pinned", 1);
    lru.set("b", 2);
    lru.set("c", 3); // pinned 受保护 → 淘汰 b
    expect(evicted).toEqual(["b"]);
    expect(lru.has("pinned")).toBe(true);
    expect(lru.size).toBe(2);
  });

  it("全部受保护时允许临时超预算，不强制淘汰", () => {
    const lru = new SampleLru<string, number>({ capacity: 1, canEvict: () => false });
    lru.set("a", 1);
    lru.set("b", 2);
    expect(lru.size).toBe(2);
    expect(lru.weight).toBe(2);
  });
});