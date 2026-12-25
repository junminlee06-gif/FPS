import * as THREE from 'three';

export interface AnimePbrOptions {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  rimColor?: number;
  rimIntensity?: number;
  celSoftness?: number;
  side?: THREE.Side;
}

/**
 * Silver Palace inspired Anime-PBR Hybrid Material:
 * Preserves Three.js PBR lighting, shadows, and reflections while adding
 * a crisp stylized Fresnel rim highlight (cool silver / warm gaslamp gold)
 * and slightly tightened shadow roll-off for vivid anime-character readability
 * against a dark rain-drenched Victorian backdrop.
 */
export function createAnimePbrMaterial(opts: AnimePbrOptions): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.55,
    metalness: opts.metalness ?? 0.15,
    emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    map: opts.map ?? null,
    side: opts.side ?? THREE.FrontSide,
  });

  const rimColor = new THREE.Color(opts.rimColor ?? 0xa8d8ff);
  const rimIntensity = opts.rimIntensity ?? 0.55;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimIntensity = { value: rimIntensity };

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
        float ndotv = clamp(dot(normalize(normal), viewDirFrag), 0.0, 1.0);
        float rimBand = smoothstep(0.38, 0.86, 1.0 - ndotv);
        gl_FragColor.rgb += uRimColor * rimBand * uRimIntensity;
        #include <dithering_fragment>
        `,
      );
  };

  mat.customProgramCacheKey = () => `anime-pbr-${rimColor.getHexString()}-${rimIntensity.toFixed(2)}`;
  return mat;
}

/**
 * Adds a crisp inverted-hull anime ink outline shell around stylized character meshes.
 */
export function addAnimeOutline(
  mesh: THREE.Mesh,
  thickness = 1.035,
  color = 0x0b0e17,
): THREE.Mesh {
  const outlineMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.setScalar(thickness);
  outline.renderOrder = -1;
  outline.raycast = () => {}; // Never intercept bullet raycasts
  mesh.add(outline);
  return outline;
}
