import * as THREE from 'three';

export interface PbrMaterialMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  emissiveMap?: THREE.Texture;
}

export interface PbrAssetBundle {
  cobblestone: PbrMaterialMaps;
  stone: PbrMaterialMaps;
  facade: PbrMaterialMaps;
  gunmetal: PbrMaterialMaps;
  walnut: PbrMaterialMaps;
  leather: PbrMaterialMaps;
  timber: PbrMaterialMaps;
  slate: PbrMaterialMaps;
  stainedGlassMap: THREE.Texture;
  stainedGlassEmissive: THREE.Texture;
  skyEquirect: THREE.Texture;
}

const loader = new THREE.TextureLoader();

function loadTex(
  path: string,
  opts: { srgb?: boolean; repeatX?: number; repeatY?: number; anisotropy?: number; wrap?: boolean } = {},
  onReady?: (t: THREE.Texture) => void,
): THREE.Texture {
  const tex = loader.load(path, (loaded) => {
    if (onReady) onReady(loaded);
  });
  if (opts.wrap !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  if (opts.repeatX !== undefined || opts.repeatY !== undefined) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.anisotropy = opts.anisotropy ?? 16;
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function loadPbrSet(
  base: string,
  rx = 1,
  ry = 1,
  hasEmissive = false,
): PbrMaterialMaps {
  const out: PbrMaterialMaps = {
    map: loadTex(`./textures/${base}_albedo.jpg`, { srgb: true, repeatX: rx, repeatY: ry }),
    normalMap: loadTex(`./textures/${base}_normal.jpg`, { srgb: false, repeatX: rx, repeatY: ry }),
    roughnessMap: loadTex(`./textures/${base}_roughness.jpg`, { srgb: false, repeatX: rx, repeatY: ry }),
  };
  if (hasEmissive) {
    out.emissiveMap = loadTex(`./textures/${base}_emissive.jpg`, { srgb: true, repeatX: rx, repeatY: ry });
  }
  return out;
}

/**
 * Clones texture coordinate repeats for a material set sharing the same GPU image buffers.
 */
export function clonePbrRepeat(src: PbrMaterialMaps, rx: number, ry: number): PbrMaterialMaps {
  const cloneOne = (t: THREE.Texture, srgb: boolean): THREE.Texture => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.wrapS = THREE.RepeatWrapping;
    c.wrapT = THREE.RepeatWrapping;
    c.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    c.anisotropy = 16;
    c.needsUpdate = true;
    return c;
  };
  const out: PbrMaterialMaps = {
    map: cloneOne(src.map, true),
    normalMap: cloneOne(src.normalMap, false),
    roughnessMap: cloneOne(src.roughnessMap, false),
  };
  if (src.emissiveMap) {
    out.emissiveMap = cloneOne(src.emissiveMap, true);
  }
  return out;
}

/**
 * Loads all photorealistic Victorian PBR maps and upgrades the scene's PMREM environment
 * and night-sky background as soon as the 2048x1024 equirectangular panorama finishes decoding.
 */
export function createPbrAssetBundle(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
): PbrAssetBundle {
  const skyEquirect = loadTex(
    './textures/sky_night_equirect.jpg',
    { srgb: true, wrap: false, anisotropy: 4 },
    (loaded) => {
      loaded.mapping = THREE.EquirectangularReflectionMapping;
      loaded.colorSpace = THREE.SRGBColorSpace;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(loaded);
      scene.environment = envRT.texture;
      scene.background = loaded;
      scene.backgroundIntensity = 1.08;
      scene.backgroundBlurriness = 0.012;
      pmrem.dispose();
    },
  );
  skyEquirect.mapping = THREE.EquirectangularReflectionMapping;

  return {
    cobblestone: loadPbrSet('cobblestone', 1, 1, false),
    stone: loadPbrSet('stone', 1, 1, false),
    facade: loadPbrSet('facade', 1, 1, true),
    gunmetal: loadPbrSet('gunmetal', 1, 1, false),
    walnut: loadPbrSet('walnut', 1.6, 1.6, false),
    leather: loadPbrSet('leather', 2.2, 2.2, false),
    timber: loadPbrSet('timber', 1, 1, false),
    slate: loadPbrSet('slate', 1, 1, false),
    stainedGlassMap: loadTex('./textures/stained_glass_albedo.jpg', { srgb: true, wrap: false }),
    stainedGlassEmissive: loadTex('./textures/stained_glass_emissive.jpg', { srgb: true, wrap: false }),
    skyEquirect,
  };
}
