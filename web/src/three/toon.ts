import * as THREE from "three";
import { useMemo } from "react";

// 3 阶色阶 gradientMap（二次元平涂）
export function useToonGradient() {
  return useMemo(() => {
    const colors = new Uint8Array([90, 170, 255]);
    const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
    tex.needsUpdate = true;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    return tex;
  }, []);
}

export function makeToon(color: string, gradient: THREE.Texture) {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradient });
}