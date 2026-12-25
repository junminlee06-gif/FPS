import * as THREE from 'three';

export interface AnimePbrOptions {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  rimColor?: number;
  rimIntensity?: number;
  hairHalo?: boolean;
  clothWave?: boolean;
  side?: THREE.Side;
}

const animatedShaderUniforms: { uTime: { value: number } }[] = [];

export function updateStylizedShaderTime(elapsed: number): void {
  for (const u of animatedShaderUniforms) {
    u.uTime.value = elapsed;
  }
}

/**
 * Next-Gen Silver Palace Anime-PBR Hybrid Material:
 * - Preserves full Three.js HDR PMREM IBL reflections, shadows, and normal mapping
 * - Adds dual-band Fresnel moonlight/gaslamp rim illumination
 * - Optional Kajiya-Kay style anisotropic anime hair specular halo band
 * - Optional GPU vertex-shader wind wave for billowing Victorian coats, capes, and gothic ballgowns!
 */
export function createAnimePbrMaterial(opts: AnimePbrOptions): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.5,
    metalness: opts.metalness ?? 0.16,
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    map: opts.map ?? null,
    normalMap: opts.normalMap ?? null,
    side: opts.side ?? THREE.FrontSide,
    envMapIntensity: 1.15,
  });

  const rimColor = new THREE.Color(opts.rimColor ?? 0xa8d8ff);
  const rimIntensity = opts.rimIntensity ?? 0.62;
  const hairHalo = opts.hairHalo ?? false;
  const clothWave = opts.clothWave ?? false;
  const timeUniform = { value: 0 };
  if (clothWave) {
    animatedShaderUniforms.push({ uTime: timeUniform });
  }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimIntensity = { value: rimIntensity };
    shader.uniforms.uTime = timeUniform;

    if (clothWave) {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hemMask = clamp(0.65 - position.y, 0.0, 1.0);
          transformed.x += sin(uTime * 3.8 + position.z * 5.0 + position.y * 4.0) * 0.045 * hemMask;
          transformed.z += cos(uTime * 3.1 + position.x * 5.0) * 0.04 * hemMask;`,
        );
    }

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimIntensity;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 viewDirFrag = normalize(vViewPosition);
        vec3 nFrag = normalize(normal);
        float ndotv = clamp(dot(nFrag, viewDirFrag), 0.0, 1.0);
        // Crisp Silver Palace dual-stage Fresnel rim + subtle warm bottom bounce
        float rimHard = smoothstep(0.46, 0.82, 1.0 - ndotv);
        float rimSoft = pow(1.0 - ndotv, 2.4) * 0.45;
        gl_FragColor.rgb += uRimColor * (rimHard * 0.72 + rimSoft) * uRimIntensity;
        ${
          hairHalo
            ? `
        // Anisotropic anime hair angelic highlight ring
        vec3 halfVec = normalize(viewDirFrag + vec3(-0.2, 0.85, 0.45));
        float haloBand = pow(clamp(1.0 - abs(dot(nFrag, halfVec) - 0.55) * 4.5, 0.0, 1.0), 3.0);
        gl_FragColor.rgb += vec3(0.85, 0.94, 1.0) * haloBand * 0.34;
        `
            : ''
        }
        #include <dithering_fragment>
        `,
      );
  };

  mat.customProgramCacheKey = () =>
    `anime-pbr-v2-${rimColor.getHexString()}-${rimIntensity.toFixed(2)}-${hairHalo ? 'h' : 'n'}-${clothWave ? 'c' : 's'}`;
  return mat;
}

export function addAnimeOutline(
  mesh: THREE.Mesh,
  thickness = 1.032,
  color = 0x090c14,
): THREE.Mesh {
  const outlineMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.setScalar(thickness);
  outline.renderOrder = -1;
  outline.raycast = () => {};
  mesh.add(outline);
  return outline;
}
