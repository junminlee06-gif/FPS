import * as THREE from 'three';

/**
 * Custom GLSL Procedural FBM Victorian Midnight Storm Sky with:
 * - Rolling multi-octave storm clouds
 * - Silver Mie-scattering cloud rim glow around the full moon
 * - Realistic moon crater silhouette & atmospheric corona
 * - Twinkling starfield in cloud gaps & dynamic Phase II Eclipse tint
 */
export function createVictorianStormSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uEclipse: { value: 0 },
      uLightning: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(-0.14, 0.44, -0.887).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uEclipse;
      uniform float uLightning;
      uniform vec3 uMoonDir;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm3(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p = rot * p * 2.04 + vec2(11.3, 7.7);
          a *= 0.5;
        }
        return v;
      }

      float fbm2(vec2 p) {
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        return 0.6 * noise(p) + 0.4 * noise(rot * p * 2.04 + vec2(7.1, 3.9));
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Deep linear midnight indigo zenith -> storm navy mid -> subtle Victorian amber-slate horizon
        vec3 zenith = mix(vec3(0.004, 0.008, 0.022), vec3(0.022, 0.005, 0.016), uEclipse);
        vec3 midSky = mix(vec3(0.012, 0.024, 0.056), vec3(0.048, 0.012, 0.026), uEclipse);
        vec3 horizon = mix(vec3(0.026, 0.024, 0.042), vec3(0.075, 0.02, 0.032), uEclipse);

        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.24, h));
        col = mix(col, zenith, smoothstep(0.2, 0.78, h));

        // Pinpoint twinkling stars in high zenith clearings (circular dot inside each cell!)
        vec2 starUV = dir.xz / (dir.y + 0.35) * 68.0;
        vec2 starId = floor(starUV);
        vec2 starLocal = fract(starUV) - 0.5;
        float starCell = hash(starId);
        float starDot = smoothstep(0.16, 0.02, length(starLocal));
        float star = smoothstep(0.984, 0.998, starCell) * starDot * smoothstep(0.18, 0.52, h);
        col += vec3(0.75, 0.9, 1.15) * star * (0.65 + 0.35 * sin(uTime * 2.5 + starCell * 60.0));

        // Full Silver Moon with procedural maria craters (guarded so FBM only runs on moon pixels!)
        float moonDot = dot(dir, normalize(uMoonDir));
        float moonDisc = smoothstep(0.9945, 0.9958, moonDot);
        if (moonDisc > 0.001) {
          vec2 moonLocal = (dir.xy - uMoonDir.xy) * 14.0;
          float crater = fbm3(moonLocal * 2.6 + vec2(3.1, 1.9));
          vec3 moonCol = mix(vec3(0.62, 0.74, 0.92), vec3(1.25, 1.32, 1.45), smoothstep(0.32, 0.72, crater));
          moonCol = mix(moonCol, vec3(1.35, 0.48, 0.58), uEclipse * 0.78);
          col = mix(col, moonCol, moonDisc);
        }

        // Focused atmospheric moon corona (doesn't wash out distant buildings!)
        vec3 coronaCol = mix(vec3(0.28, 0.52, 0.88), vec3(0.75, 0.22, 0.34), uEclipse);
        col += coronaCol * pow(max(moonDot, 0.0), 64.0) * 0.85;
        col += coronaCol * pow(max(moonDot, 0.0), 12.0) * 0.14;

        // Rolling layered Victorian storm clouds with silver-lined Mie scattering edges!
        if (dir.y > 0.01) {
          vec2 cloudUV = dir.xz / (dir.y + 0.22) * 1.15;
          float c1 = fbm3(cloudUV + vec2(uTime * 0.018, uTime * 0.009));
          float c2 = fbm2(cloudUV * 2.1 - vec2(uTime * 0.025, -uTime * 0.012));
          float density = smoothstep(0.42, 0.82, c1 * 0.68 + c2 * 0.32) * smoothstep(0.02, 0.22, dir.y);

          // Silver-lining around cloud edges facing the moon
          float silverLining = pow(max(moonDot, 0.0), 6.0) * smoothstep(0.35, 0.65, c1) * (1.0 - smoothstep(0.65, 0.88, c1));
          vec3 cloudDark = mix(vec3(0.007, 0.011, 0.024), vec3(0.022, 0.006, 0.014), uEclipse);
          vec3 cloudLit = mix(vec3(0.16, 0.25, 0.42), vec3(0.42, 0.14, 0.2), uEclipse);
          vec3 cloudFinal = mix(cloudDark, cloudLit, silverLining * 2.6 + pow(max(moonDot, 0.0), 14.0) * 0.42);

          // Distant storm lightning illuminating cloud bellies!
          cloudFinal += vec3(0.65, 0.82, 1.15) * uLightning * (0.45 + c2 * 0.8);

          col = mix(col, cloudFinal, density * 0.86);
        }

        // Subtle warm Victorian gaslamp horizon haze
        float horizonGlow = pow(1.0 - h, 7.0);
        col += mix(vec3(0.08, 0.042, 0.018), vec3(0.11, 0.022, 0.032), uEclipse) * horizonGlow * 0.55;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Animated Molten Liquid-Silverium Fountain Water Shader:
 * Swirling luminous mercury-cyan caustics, concentric ripples from the central orb, and crisp metallic Fresnel.
 */
export function createLiquidSilveriumMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEclipse: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uEclipse;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float angle = atan(p.y, p.x);

        // Swirling concentric mercury-silver caustics
        float ripple = sin(r * 22.0 - uTime * 3.8 + sin(angle * 6.0 + uTime * 1.4) * 1.1);
        float caustic = sin(p.x * 14.0 + uTime * 2.2) * cos(p.y * 14.0 - uTime * 1.9);
        float wave = smoothstep(-0.2, 0.95, ripple * 0.55 + caustic * 0.45);

        vec3 baseDeep = mix(vec3(0.06, 0.24, 0.44), vec3(0.32, 0.06, 0.16), uEclipse);
        vec3 silverBright = mix(vec3(0.62, 0.94, 1.38), vec3(1.25, 0.48, 0.68), uEclipse);
        vec3 col = mix(baseDeep, silverBright, wave * 0.75 + smoothstep(0.55, 0.0, r) * 0.45);

        // Rim highlight along stone basin edge
        float edgeGlow = smoothstep(0.75, 0.98, r);
        col += vec3(0.75, 0.92, 1.15) * edgeGlow * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Silky-smooth Fresnel-attenuated Volumetric Light Shaft Material (zero hard geometric edges!).
 */
export function createVolumetricGodrayMaterial(colorHex: number, opacity = 0.24): THREE.ShaderMaterial {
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
        // Soft edge fade using view-normal alignment so cone silhouettes completely dissolve!
        float edgeFade = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.2);
        // Smooth vertical gradient: luminous near lantern top, dissolves into wet mist near ground
        float vertFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float dustShimmer = 0.86 + 0.14 * sin(vUv.y * 16.0 - uTime * 1.4 + vUv.x * 10.0);
        float alpha = edgeFade * vertFade * uOpacity * dustShimmer;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Animated Drifting Ground Mist Sheet Shader (FBM rolling Victorian midnight fog wisps).
 */
export function createDriftingMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x1b2d47) },
      uOpacity: { value: 0.15 },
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
        vec2 centered = vUv * 2.0 - 1.0;
        float radialMask = smoothstep(1.0, 0.18, length(centered));
        float n1 = noise(vUv * 4.5 + vec2(uTime * 0.08, uTime * 0.04));
        float n2 = noise(vUv * 8.5 - vec2(uTime * 0.11, -uTime * 0.06));
        float mist = smoothstep(0.28, 0.78, n1 * 0.62 + n2 * 0.38) * radialMask;
        gl_FragColor = vec4(uColor, mist * uOpacity);
      }
    `,
  });
}

/**
 * Final AAA Cinematic Post-Processing ShaderPass:
 * - Silver Palace color grading (deep cool cobalt-slate shadows + warm antique gold highlights)
 * - Radial lens chromatic aberration (ramps cleanly during Parry/Execution/Damage!)
 * - Subtle organic cinema grain & atmospheric lens vignette
 * - Smooth Bullet-Time silver-noir desaturation + Monocle golden-clarity tint
 */
export const CinematicPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uChromatic: { value: 0.0009 },
    uBulletTime: { value: 0 },
    uMonocle: { value: 0 },
    uVignette: { value: 0.36 },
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
    uniform float uBulletTime;
    uniform float uMonocle;
    uniform float uVignette;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 offset = vUv - 0.5;
      float dist = length(offset);

      // Radial micro chromatic aberration (strongest at lens corners & combat impact surges)
      vec2 caShift = offset * dist * uChromatic * 2.2;
      float r = texture2D(tDiffuse, vUv + caShift).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - caShift).b;
      vec3 col = vec3(r, g, b);

      // Silver Palace split-tone cinematic grading: cool midnight indigo shadows, warm antique gold highlights
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.92, 0.97, 1.08);
      vec3 highTint = vec3(1.06, 1.01, 0.94);
      col *= mix(shadowTint, highTint, smoothstep(0.18, 0.78, luma));

      // Gentle filmic S-curve contrast lift (safely clamped for sRGB display space)
      vec3 clamped = clamp(col, 0.0, 1.0);
      vec3 sCurve = clamped * clamped * (3.0 - 2.0 * clamped);
      col = mix(col, sCurve, 0.16);

      // Bullet-Time Silverium Noir tint (cool desaturated high-contrast silver glow)
      if (uBulletTime > 0.001) {
        vec3 noir = vec3(luma) * vec3(0.76, 0.95, 1.18);
        col = mix(col, noir, uBulletTime * 0.46);
      }

      // Detective Monocle Scan warm gilded clarity accent
      if (uMonocle > 0.001) {
        col = mix(col, col * vec3(1.09, 1.03, 0.9), uMonocle * 0.35);
      }

      // Ultra-fine cinema film grain
      float grain = (rand(vUv * 850.0 + fract(uTime * 19.7)) - 0.5) * 0.018;
      col += grain;

      // Soft optical lens vignette
      float vig = smoothstep(0.95, 0.32, dist * (1.0 + uVignette));
      col *= mix(0.74, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};
