import * as THREE from 'three';

/**
 * Generates a high-dynamic-range procedural Victorian Midnight Environment Map
 * via PMREMGenerator so every metallic/wet PBR surface (silver filigree revolvers,
 * obsidian-gold barrels, wrought iron arches, wet cobblestones, and anime rim armor)
 * receives rich moonlight, warm amber gaslamp horizon bounce, and crisp Silverium specular peaks.
 */
export function createVictorianNightEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  // Gradient dome with HDR (>1.0) moonlight and gaslamp street horizon bounce
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // Deep Victorian midnight sky zenith -> storm cloud deck -> subtle warm gaslamp horizon -> dark wet street bounce
        vec3 zenith = vec3(0.012, 0.022, 0.055);
        vec3 midSky = vec3(0.032, 0.058, 0.118);
        vec3 horizon = vec3(0.14, 0.088, 0.048);
        vec3 ground = vec3(0.012, 0.018, 0.03);

        vec3 col = y >= 0.0
          ? mix(horizon, mix(midSky, zenith, smoothstep(0.14, 0.72, y)), smoothstep(0.0, 0.26, y))
          : mix(horizon * 0.45, ground, smoothstep(0.0, -0.35, y));

        // Crisp HDR Silver Moon specular highlight peak (northwest sky)
        vec3 moonDir = normalize(vec3(-0.22, 0.48, -0.85));
        float moonDot = max(dot(d, moonDir), 0.0);
        col += vec3(2.4, 3.0, 4.1) * pow(moonDot, 56.0);
        col += vec3(0.18, 0.3, 0.5) * pow(moonDot, 8.0);

        // Warm HDR Amber Gaslamp Street Bounce Pools around horizon (gives metallic gold/silver/obsidian guns gorgeous rim sheen)
        for (int i = 0; i < 6; i++) {
          float ang = float(i) * 1.0471975 + 0.35;
          vec3 lampDir = normalize(vec3(cos(ang), 0.06, sin(ang)));
          float ld = max(dot(d, lampDir), 0.0);
          col += vec3(2.2, 1.25, 0.46) * pow(ld, 32.0);
        }

        // Cool Liquid-Silverium Fountain Glow Peak from below-north
        vec3 fountainDir = normalize(vec3(0.0, -0.18, -0.98));
        float fd = max(dot(d, fountainDir), 0.0);
        col += vec3(0.55, 1.45, 2.05) * pow(fd, 22.0);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 20), domeMat);
  envScene.add(dome);

  const rt = pmrem.fromScene(envScene, 0.035);
  dome.geometry.dispose();
  domeMat.dispose();
  pmrem.dispose();

  return rt.texture;
}
