// Ferrofluid — a raymarched drop of magnetic liquid metal. 48 spikes grow out of it, each one listening to its
// own frequency band, so the whole mix becomes a sculpture: sub-bass swells the body, hats needle the tips.
// Studio-lit chrome (or obsidian / gold), with a soft aura; the background is transparent.
import * as THREE from 'three';
import { makeRenderer, fit } from './gl.js';

const N = 48;
const DIRS = [];
for (let i = 0; i < N; i++) {
  const y = 1 - ((i + 0.5) / N) * 2,
    r = Math.sqrt(1 - y * y),
    th = i * 2.399963;
  DIRS.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r));
}

export class Ferrofluid {
  constructor(root, client) {
    this.c = client;
    Object.assign(this, makeRenderer(root, { pr: 1.25, antialias: false }));
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.u = {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uBass: { value: 0 },
      uPulse: { value: 0 },
      uHigh: { value: 0 },
      uDir: { value: DIRS },
      uH: { value: new Float32Array(N) },
      uRot: { value: new THREE.Matrix3() },
      uMode: { value: 0 },
      uC0: { value: new THREE.Color() },
      uC1: { value: new THREE.Color() },
      uC2: { value: new THREE.Color() },
      uC3: { value: new THREE.Color() },
      uGlow: { value: 1 },
    };
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        premultipliedAlpha: true,
        vertexShader: `varying vec2 vP; void main(){ vP=position.xy; gl_Position=vec4(position.xy,0.0,1.0); }`,
        fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime,uBass,uPulse,uHigh,uGlow; uniform vec2 uRes; uniform vec3 uDir[${N}]; uniform float uH[${N}]; uniform mat3 uRot; uniform int uMode;
        uniform vec3 uC0,uC1,uC2,uC3; varying vec2 vP;
        float smin(float a,float b,float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }
        float map(vec3 p){
          p = uRot * p;
          float r = length(p); vec3 n = p / max(r, 1e-4);
          float body = 0.62 + uBass*0.12 + uPulse*0.05 + 0.025*sin(p.x*5.0+uTime*1.3)*sin(p.y*4.0-uTime);
          float sp = 0.0;
          for (int i=0;i<${N};i++){ float d = max(dot(n, uDir[i]), 0.0); sp = max(sp, pow(d, 90.0) * uH[i]); }
          return (r - body - sp*0.62) * 0.55;
        }
        vec3 nor(vec3 p){ vec2 e=vec2(0.0025,0.0); return normalize(vec3(map(p+e.xyy)-map(p-e.xyy), map(p+e.yxy)-map(p-e.yxy), map(p+e.yyx)-map(p-e.yyx))); }
        vec3 env(vec3 d){
          // a little photo studio: dark floor, a big softbox above, two coloured strip lights
          float top = smoothstep(0.55, 0.95, d.y);
          float s1 = smoothstep(0.985, 1.0, dot(d, normalize(vec3(-0.9, 0.25, 0.3)))) + exp(-pow((d.x+0.75)*9.0,2.0))*smoothstep(-0.3,0.4,d.y)*0.6;
          float s2 = smoothstep(0.985, 1.0, dot(d, normalize(vec3(0.95, 0.1, 0.2)))) + exp(-pow((d.x-0.8)*9.0,2.0))*smoothstep(-0.3,0.4,d.y)*0.6;
          vec3 c = mix(vec3(0.015), vec3(0.06), smoothstep(-0.2, 0.6, d.y));
          return c + top*vec3(1.0)*1.3 + s1*uC0*2.2 + s2*uC2*2.2;
        }
        void main(){
          vec2 uv = vP * vec2(uRes.x/uRes.y, 1.0);
          vec3 ro = vec3(0.0, 0.0, 3.2), rd = normalize(vec3(uv*0.62, -1.6));
          float t = 0.0, dmin = 9.0; bool hit = false;
          for (int i=0;i<90;i++){ vec3 p = ro + rd*t; float d = map(p); dmin = min(dmin, d); if (d < 0.0012){ hit = true; break; } t += d; if (t > 6.0) break; }
          vec3 col = vec3(0.0); float alpha = 0.0;
          if (hit){
            vec3 p = ro + rd*t, n = nor(p), r = reflect(rd, n);
            float fr = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
            vec3 base = uMode==1 ? vec3(0.02) : uMode==2 ? uC0*0.35 : vec3(0.05);
            vec3 refl = env(r) * (uMode==1 ? 0.35 : uMode==2 ? 0.95 : 1.0);
            if (uMode==2) refl *= mix(vec3(1.0), uC0*1.4, 0.65);
            col = base + refl*(0.55 + fr*0.9);
            col += uC3 * pow(max(dot(r, normalize(vec3(0.3,0.9,0.5))),0.0), 60.0) * 1.5;
            alpha = 1.0;
          }
          // aura: light bleeding around the silhouette
          float aura = exp(-max(dmin,0.0)*18.0) * (0.25 + uPulse*0.5 + uBass*0.25) * uGlow * (hit ? 0.0 : 1.0);
          col += mix(uC1, uC2, 0.5+0.5*sin(uTime*0.5+atan(uv.y,uv.x)*2.0)) * aura;
          alpha = max(alpha, aura);
          gl_FragColor = vec4(col, alpha);
        }`,
      })
    );
    m.frustumCulled = false;
    this.scene.add(m);
    this.e = new THREE.Euler();
    this.q = new THREE.Matrix4();
    this.h = new Float32Array(N);
  }
  frame(dt, t) {
    fit(this);
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette,
      u = this.u,
      sp = M.speed ?? 1;
    const style = S.holoStyles?.ferro || 'chrome';
    u.uRes.value.set(this._w, this._h);
    u.uTime.value = t;
    u.uBass.value = a.bass;
    u.uPulse.value = a.pulse;
    u.uHigh.value = a.high;
    u.uMode.value = { chrome: 0, obsidian: 1, gold: 2 }[style] ?? 0;
    u.uGlow.value = M.glow ?? 1;
    // each spike follows its band, with fast attack / slow release so it feels liquid
    for (let i = 0; i < N; i++) {
      const s = a.spectrum[Math.min(63, Math.round((i / N) * 52) + 2)] || 0,
        tgt = Math.pow(s, 1.3) * (0.8 + a.energy * 0.5);
      this.h[i] += (tgt - this.h[i]) * (tgt > this.h[i] ? 0.5 : 0.08);
      u.uH.value[i] = this.h[i];
    }
    this.e.set(Math.sin(t * 0.17 * sp) * 0.5, t * 0.22 * sp, Math.sin(t * 0.11) * 0.2);
    this.q.makeRotationFromEuler(this.e);
    u.uRot.value.setFromMatrix4(this.q);
    u.uC0.value.set(P.c[0]);
    u.uC1.value.set(P.c[1]);
    u.uC2.value.set(P.c[2]);
    u.uC3.value.set(P.c[3]);
    this.r.render(this.scene, this.cam);
  }
}
