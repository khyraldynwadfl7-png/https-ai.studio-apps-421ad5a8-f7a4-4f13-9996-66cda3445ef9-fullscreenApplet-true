import * as THREE from 'three';

/**
 * AAA Classic late-PS2 / early-PS3 post-process shader.
 * Combines:
 * - Fast 5-tap bright-pass bloom/glow (fire barrels, explosions, streetlights, tracers, muzzle flashes)
 * - Optional PS2 4x4 Bayer dithering, 15-bit quantization, subtle CRT jitter & scanlines
 * - Crisp dark telescopic sniper scope vignette
 * - Slow-motion bullet-cam warm amber cinematic grade & impact flash
 */
export function createPs2BlitMaterial(
  renderTargetTexture: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: renderTargetTexture },
      resolution: { value: new THREE.Vector2(640, 360) },
      time: { value: 0.0 },
      uAspect: { value: 16 / 9 },
      uFlash: { value: 0.0 },
      uScopeDim: { value: 0.0 },
      uSlowMo: { value: 0.0 },
      uBlastBlur: { value: 0.0 },
      uDamageSplatter: { value: 0.0 },
      uBloodOverlay: { value: 0.0 },
      uLowHpPulse: { value: 0.0 },
      uStimGlow: { value: 0.0 },
      uPs2Effect: { value: 1.0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      uniform sampler2D tDiffuse;
      uniform vec2 resolution;
      uniform float time;
      uniform float uAspect;
      uniform float uFlash;
      uniform float uScopeDim;
      uniform float uSlowMo;
      uniform float uBlastBlur;
      uniform float uDamageSplatter;
      uniform float uBloodOverlay;
      uniform float uLowHpPulse;
      uniform float uStimGlow;
      uniform float uPs2Effect;
      varying vec2 vUv;

      float bayer4(vec2 p) {
        int x = int(mod(floor(p.x), 4.0));
        int y = int(mod(floor(p.y), 4.0));
        int idx = x + y * 4;
        if (idx == 0) return 0.0 / 16.0;
        if (idx == 1) return 8.0 / 16.0;
        if (idx == 2) return 2.0 / 16.0;
        if (idx == 3) return 10.0 / 16.0;
        if (idx == 4) return 12.0 / 16.0;
        if (idx == 5) return 4.0 / 16.0;
        if (idx == 6) return 14.0 / 16.0;
        if (idx == 7) return 6.0 / 16.0;
        if (idx == 8) return 3.0 / 16.0;
        if (idx == 9) return 11.0 / 16.0;
        if (idx == 10) return 1.0 / 16.0;
        if (idx == 11) return 9.0 / 16.0;
        if (idx == 12) return 15.0 / 16.0;
        if (idx == 13) return 7.0 / 16.0;
        if (idx == 14) return 13.0 / 16.0;
        return 5.0 / 16.0;
      }

      vec3 brightPass(vec3 c) {
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        return c * smoothstep(0.66, 1.02, lum);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 uv = vUv;
        uv.x += sin(uv.y * 300.0 + time * 2.0) * 0.00028 * uPs2Effect;
        uv.x = clamp(uv.x, 0.0, 1.0);

        // Directional radial motion-blur + slight chromatic aberration punch during nearby blasts
        vec2 fromCenter = uv - 0.5;
        vec3 col;
        if (uBlastBlur > 0.01) {
          vec2 dir = fromCenter * uBlastBlur * 0.032;
          float r = texture2D(tDiffuse, clamp(uv - dir * 1.15, 0.0, 1.0)).r;
          float g = texture2D(tDiffuse, uv).g;
          float b = texture2D(tDiffuse, clamp(uv + dir * 1.15, 0.0, 1.0)).b;
          vec3 blurAcc = texture2D(tDiffuse, clamp(uv - dir * 0.55, 0.0, 1.0)).rgb;
          col = mix(vec3(r, g, b), blurAcc, 0.42);
        } else {
          col = texture2D(tDiffuse, uv).rgb;
        }

        // Modern Warfare / Battlefield bloom glow halo on wet puddles, flames, lamps & tracers
        vec2 px = vec2(2.4) / max(resolution, vec2(1.0));
        vec3 bloom = vec3(0.0);
        bloom += brightPass(texture2D(tDiffuse, clamp(uv + vec2(px.x, 0.0), 0.0, 1.0)).rgb);
        bloom += brightPass(texture2D(tDiffuse, clamp(uv - vec2(px.x, 0.0), 0.0, 1.0)).rgb);
        bloom += brightPass(texture2D(tDiffuse, clamp(uv + vec2(0.0, px.y), 0.0, 1.0)).rgb);
        bloom += brightPass(texture2D(tDiffuse, clamp(uv - vec2(0.0, px.y), 0.0, 1.0)).rgb);
        bloom += brightPass(texture2D(tDiffuse, clamp(uv + vec2(px.x * 1.7, px.y * 1.7), 0.0, 1.0)).rgb) * 0.65;
        bloom += brightPass(texture2D(tDiffuse, clamp(uv - vec2(px.x * 1.7, px.y * 1.7), 0.0, 1.0)).rgb) * 0.65;
        col += bloom * 0.18;

        // Warm-amber cinematic grade during slow-motion headshot bullet-cam
        vec3 slowTint = col * vec3(1.12, 0.99, 0.88);
        col = mix(col, slowTint, uSlowMo * 0.55);

        // ACES Filmic Tone Mapping (matches renderer.toneMappingExposure on HDR linear renderTarget)
        vec3 x = max(col * 1.18, vec3(0.0));
        col = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);

        // Linear -> sRGB gamma encoding (required because WebGLRenderTarget stores linear values)
        col = pow(col, vec3(1.0 / 2.2));

        // Sharp smooth crimson blood vignette flash on damage + persistent smooth blood overlay
        vec2 aspectFromCenter = fromCenter * vec2(uAspect * 0.68, 1.0);
        float edgeDist = length(aspectFromCenter);
        float ang = atan(fromCenter.y, fromCenter.x);
        float organic =
          0.5 +
          0.26 * sin(ang * 5.0 + 0.6) +
          0.14 * cos(ang * 9.0 - 1.2) +
          0.10 * sin(ang * 13.0 + edgeDist * 6.0);
        if (uDamageSplatter > 0.01) {
          float mask = smoothstep(0.24, 0.72, edgeDist + (organic - 0.5) * 0.18);
          vec3 bloodCol = mix(vec3(0.72, 0.03, 0.03), vec3(0.28, 0.01, 0.02), smoothstep(0.45, 0.85, edgeDist));
          col = mix(col, bloodCol, mask * clamp(uDamageSplatter * 0.85, 0.0, 0.88));
        }
        // Persistent smooth blood overlay driven by missing health (alpha = (1 - hp/maxHp) * 0.7)
        if (uBloodOverlay > 0.005) {
          float bloodEdge = smoothstep(0.26, 0.78, edgeDist + (organic - 0.5) * 0.14);
          vec3 persistentBlood = mix(vec3(0.60, 0.02, 0.03), vec3(0.24, 0.01, 0.02), smoothstep(0.45, 0.88, edgeDist));
          col = mix(col, persistentBlood, bloodEdge * clamp(uBloodOverlay, 0.0, 0.72));
        }
        if (uLowHpPulse > 0.01) {
          float lowVig = smoothstep(0.28, 0.78, edgeDist);
          col = mix(col, vec3(0.55, 0.02, 0.02), lowVig * clamp(uLowHpPulse, 0.0, 0.62));
        }
        // Adrenaline cyan-emerald edge rush during Stim Shot injection
        if (uStimGlow > 0.01) {
          float stimEdge = smoothstep(0.28, 0.82, edgeDist);
          col = mix(col, vec3(0.14, 0.90, 0.78), stimEdge * clamp(uStimGlow * 0.45, 0.0, 0.48));
        }

        // Optional PS2 15-bit quantization + 4x4 Bayer dithering + CRT scanlines
        if (uPs2Effect > 0.01) {
          float d = bayer4(gl_FragCoord.xy * 0.5) - 0.5;
          vec3 ps2Col = floor((clamp(col, 0.0, 1.0) + d * 0.042) * 32.0) / 32.0;

          float crtVig = smoothstep(1.25, 0.38, length(vUv - 0.5));
          ps2Col *= mix(0.84, 1.0, crtVig);
          ps2Col *= 0.96 + 0.04 * sin(vUv.y * resolution.y * 1.5);

          col = mix(col, ps2Col, uPs2Effect);
        }

        // Crisp dark telescopic vignette when aiming down the sniper scope
        float dist = length(fromCenter * vec2(uAspect, 1.0));
        float scopeVig = smoothstep(0.28, 0.49, dist);
        col *= mix(1.0, 1.0 - scopeVig * 0.94, uScopeDim);

        // Explosion/recoil vignette pulse + flash burst
        col *= 1.0 - smoothstep(0.25, 0.82, length(fromCenter)) * uBlastBlur * 0.35;
        col = mix(col, vec3(1.0, 0.94, 0.82), clamp(uFlash, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
