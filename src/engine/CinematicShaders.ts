import * as THREE from 'three';

const wetShaderUniforms: { uTime: { value: number } }[] = [];

export function updateWetSurfaceTime(elapsed: number): void {
  for (const u of wetShaderUniforms) {
    u.uTime.value = elapsed;
  }
}

/**
 * Patches a PBR MeshStandardMaterial with a world-space organic rainwater puddle layer:
 * - Zero visible tiling across 135m streets (puddle mask computed in continuous world XZ space)
 * - Puddles darken wet granite stone, smooth roughness down to mirror-gloss (0.06),
 *   and animate subtle concentric raindrop ripples across the water surface!
 */
export function enhanceWetStreetMaterial(
  mat: THREE.MeshStandardMaterial,
  wetnessStrength = 0.78,
): THREE.MeshStandardMaterial {
  const timeUniform = { value: 0 };
  wetShaderUniforms.push({ uTime: timeUniform });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWetTime = timeUniform;
    shader.uniforms.uWetStrength = { value: wetnessStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWetTime;
        uniform float uWetStrength;
        varying vec3 vWetWorldPos;

        float wetHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float wetNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), u.x),
            mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float wetPuddleMask(vec2 wp) {
          float n1 = wetNoise(wp * 0.14);
          float n2 = wetNoise(wp * 0.36 + vec2(17.3, 9.1));
          float n3 = wetNoise(wp * 0.85 - vec2(4.2, 21.7));
          float macro = n1 * 0.56 + n2 * 0.30 + n3 * 0.14;
          // Slightly wetter near the street gutters (|x| ~ 4.5..7.2) and rain depressions
          float gutterBoost = smoothstep(3.2, 6.2, abs(wp.x)) * (1.0 - smoothstep(6.8, 8.2, abs(wp.x))) * 0.18;
          return smoothstep(0.49, 0.72, macro + gutterBoost) * uWetStrength;
        }
        float rainRipple(vec2 wp, float t) {
          vec2 cell = floor(wp * 1.45);
          vec2 local = fract(wp * 1.45) - 0.5;
          float h = wetHash(cell);
          float phase = fract(t * (0.75 + h * 0.55) + h * 6.283);
          float d = length(local);
          float ring = sin((d - phase * 0.48) * 46.0) * exp(-d * 9.0) * (1.0 - phase);
          return ring * smoothstep(0.02, 0.12, phase) * step(0.42, h);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wPuddle = wetPuddleMask(vWetWorldPos.xz);
        // Wet granite looks darker & more saturated; subtle macro grime breaks repetition
        float grime = 0.84 + 0.28 * wetNoise(vWetWorldPos.xz * 0.09 + vec2(3.7, 1.2));
        diffuseColor.rgb *= grime * mix(1.0, 0.54, wPuddle);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rPuddle = wetPuddleMask(vWetWorldPos.xz);
        // Smooth water surface inside puddles reflects moon & warm gaslamps crisply!
        roughnessFactor = mix(roughnessFactor, 0.075, rPuddle);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float nPuddle = wetPuddleMask(vWetWorldPos.xz);
        if (nPuddle > 0.02) {
          float rip = rainRipple(vWetWorldPos.xz, uWetTime);
          vec3 flatWaterN = normalize(vec3(rip * 0.085, rip * 0.085, 1.0));
          normal = normalize(mix(normal, flatWaterN, nPuddle * 0.82));
        }`,
      );
  };

  mat.customProgramCacheKey = () => `wet-victorian-street-v3-${wetnessStrength.toFixed(2)}`;
  return mat;
}

/**
 * Silky-smooth Fresnel-attenuated Volumetric Gaslamp Light Cone (zero geometric edges!).
 */
export function createVolumetricGodrayMaterial(colorHex: number, opacity = 0.16): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 3.8);
        float vertFade = smoothstep(0.0, 0.56, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float dust = 0.88 + 0.12 * sin(vUv.y * 12.0 - uTime * 1.1 + vUv.x * 8.0);
        gl_FragColor = vec4(uColor, edgeFade * vertFade * uOpacity * dust);
      }
    `,
  });
}

/**
 * Subtle Drifting Victorian Street Steam / Ground Mist Shader.
 */
export function createDriftingMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x223042) },
      uOpacity: { value: 0.11 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 uv = vUv;
        float radial = smoothstep(0.5, 0.06, length(uv - 0.5));
        float n1 = noise(uv * 3.8 + vec2(uTime * 0.055, -uTime * 0.03));
        float n2 = noise(uv * 7.6 - vec2(uTime * 0.04, uTime * 0.06));
        float wisps = smoothstep(0.32, 0.85, n1 * 0.65 + n2 * 0.35);
        gl_FragColor = vec4(uColor, radial * wisps * uOpacity);
      }
    `,
  });
}

/**
 * Film-Grade Call of Duty / The Order 1886 Post-Processing Shader:
 * - Subtle optical chromatic aberration on heavy impacts / near-death
 * - Realistic 35mm filmic S-curve contrast & cold-shadow / warm-gaslamp split toning
 * - Natural vignette & organic micro-grain
 * - Blood-pulse & adrenaline desaturation when critically injured
 */
export const CinematicPostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uChromatic: { value: 0.0005 },
    uDamage: { value: 0 },
    uLowHealth: { value: 0 },
    uParry: { value: 0 },
    uBulletTime: { value: 0 },
    uAds: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uChromatic;
    uniform float uDamage;
    uniform float uLowHealth;
    uniform float uParry;
    uniform float uBulletTime;
    uniform float uAds;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      float ca = uChromatic + uDamage * 0.0045 + uParry * 0.0025;
      vec2 offset = dir * ca * dist;

      float r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
      vec3 col = vec3(r, g, b);

      // Subtle 35mm cinematic Victorian split-toning: cool steel-navy shadows, warm gaslamp gold highlights
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.93, 0.97, 1.04);
      vec3 highTint = vec3(1.03, 0.99, 0.94);
      col *= mix(shadowTint, highTint, smoothstep(0.12, 0.78, lum));

      // Gentle S-curve contrast punch (deep cinema blacks, crisp midtone separation)
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.16);

      // Subtle tactical focus cooling in slow-mo
      if (uBulletTime > 0.01) {
        vec3 desat = vec3(lum);
        col = mix(col, desat * vec3(0.84, 0.95, 1.12), uBulletTime * 0.36);
      }

      // Call of Duty critical-health blood-drained peripheral tunnel + heartbeat pulse
      float hurtMask = max(uDamage, uLowHealth * (0.65 + 0.35 * sin(uTime * 6.5)));
      if (hurtMask > 0.01) {
        vec3 gray = vec3(lum);
        float edge = smoothstep(0.22, 0.74, dist);
        col = mix(col, gray * 0.85, uLowHealth * 0.42 * edge);
        col = mix(col, vec3(0.52, 0.03, 0.04), hurtMask * edge * 0.62);
      }

      // Steel parry impact gold flash
      if (uParry > 0.01) {
        col += vec3(0.32, 0.28, 0.16) * uParry * smoothstep(0.28, 0.76, dist);
      }

      // Optical lens vignette (slightly tighter during 3D ADS for crisp gun focus)
      float vigStrength = 0.42 + uAds * 0.24;
      float vig = 1.0 - smoothstep(0.38, 0.96, dist) * vigStrength;
      col *= vig;

      // Fine subtle 35mm film grain
      float grain = (rand(vUv * 540.0 + fract(uTime * 11.0)) - 0.5) * 0.016;
      col += grain;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
