// AURUM Light Rigs — production-style edge lighting rendered in one shader.
// The frame is a virtual full screen; on desktop it's drawn as four thin strip windows, each a slice of it.
// Rigs layer additively: Neon Tube · Laser Fan · Moving Heads · Spectrum Frame · Aurora Curtain · Kick Strobe.
import { PALETTES } from './palettes.js';

const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }`;
const FS = `precision highp float;
uniform vec2 uRes, uOff; uniform float uTime, uDpr, uD, uI, uSpeed;
uniform float uBass, uMid, uHigh, uLevel, uPulse, uEnergy, uPhase, uBar, uBeat, uStrobe, uCue;
uniform float uNeon, uLaser, uHeads, uSpec, uAurora, uKick;
uniform vec4 uSides; // top, bottom, left, right
uniform sampler2D uSpecTex; uniform vec3 uC0,uC1,uC2,uC3;
const float PI = 3.14159265;
vec3 pal(float t){ t=fract(t); return t<0.25? mix(uC0,uC1,t*4.0) : t<0.5? mix(uC1,uC2,(t-0.25)*4.0) : t<0.75? mix(uC2,uC3,(t-0.5)*4.0) : mix(uC3,uC0,(t-0.75)*4.0); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
float spec(float x){ return texture2D(uSpecTex, vec2(clamp(x,0.0,1.0)*(63.0/64.0) + 0.5/64.0, 0.5)).r; }

// one beam from origin o along direction dir: thin hot core + soft glow, fading with distance
vec3 beam(vec2 px, vec2 o, vec2 dir, float len, vec3 col, float w){
  vec2 v = px - o; float along = dot(v, dir); if(along < 0.0) return vec3(0.0);
  float perp = abs(v.x*dir.y - v.y*dir.x);
  float core = exp(-perp/(0.9*uDpr*w)), glow = exp(-perp/(7.0*uDpr*w));
  float fade = exp(-along/len);
  return (col*glow*0.55 + mix(col, vec3(1.0), 0.6)*core) * fade;
}

void main(){
  vec2 px = gl_FragCoord.xy + uOff; float W = uRes.x, H = uRes.y, P = 2.0*(W+H), D = uD;
  float t = uTime * uSpeed;
  float db = px.y, dt = H-px.y, dl = px.x, dr = W-px.x;
  // per-side distances (huge if the side is switched off)
  vec4 dd = vec4(dt, db, dl, dr) + (1.0 - uSides) * 1e6;
  float dmin = min(min(dd.x, dd.y), min(dd.z, dd.w));
  if (dmin > D) { gl_FragColor = vec4(0.0); return; }
  // perimeter coordinate per side (0 = bottom-centre, increasing counter-clockwise)
  float sB = fract((px.x - W*0.5)/P), sR = fract((W*0.5 + px.y)/P), sT = fract((W*0.5 + H + (W-px.x))/P), sL = fract((W*1.5 + H + (H-px.y))/P);
  vec3 col = vec3(0.0);
  float haze = 0.55 + 0.45*fbm(px/(uDpr*180.0) + vec2(t*0.05, -t*0.03));

  // ---------- NEON TUBE: crisp LED tube with bloom, colour flowing round the frame, ripples on the kick
  if (uNeon > 0.0) {
    vec4 ss = vec4(sT, sB, sL, sR);
    for (int k = 0; k < 4; k++) {
      float d = k==0?dd.x:k==1?dd.y:k==2?dd.z:dd.w; float s = k==0?ss.x:k==1?ss.y:k==2?ss.z:ss.w;
      if (d > D) continue;
      float sd = min(s, 1.0-s);                               // 0 at bottom-centre … 0.5 top-centre
      float ripple = exp(-pow((sd - fract(uPhase*0.5))*14.0, 2.0)) * uPulse;
      float shimmer = 0.5 + 0.5*sin(s*90.0 - t*5.0);
      float b = 0.45 + uLevel*0.55 + uPulse*0.45 + ripple*1.4 + shimmer*uHigh*0.25;
      vec3 c = pal(s*2.0 + t*0.04);
      float core = exp(-d/(1.3*uDpr)), tube = exp(-d/(5.0*uDpr)), halo = exp(-d/(D*0.28));
      col += (mix(c, vec3(1.0), 0.65)*core*1.2 + c*tube*0.8 + c*halo*0.55*haze) * b * uNeon;
    }
  }

  // ---------- LASER FAN: emitters hidden under the screen edges, beams fanning in, patterns change every bar
  if (uLaser > 0.0) {
    float pat = mod(uBar, 4.0);
    float bpmT = (uBar*4.0 + uPhase);
    vec3 lc = vec3(0.0);
    for (int i = 0; i < 9; i++) {
      float fi = float(i), u = (fi + 0.5)/9.0;
      vec3 c = pal(u*0.6 + t*0.03 + pat*0.25);
      float sweep = pat < 1.0 ? sin(t*1.3 + fi*0.7)*0.55
                  : pat < 2.0 ? (u-0.5)*1.6*(0.6+0.4*sin(t*0.9))
                  : pat < 3.0 ? sin(bpmT*PI*0.5 + fi)*0.7
                  : (mod(fi + floor(bpmT), 2.0) < 1.0 ? 0.45 : -0.45);
      float on = pat > 2.5 ? step(0.5, fract((fi + floor(bpmT*2.0))*0.5)) : 1.0;
      float pw = (0.35 + uBass*0.8 + uPulse*0.7) * on;
      if (uSides.y > 0.5 && db < D) { vec2 o = vec2(W*u, -6.0*uDpr); float a = PI*0.5 + sweep; lc += beam(px, o, vec2(cos(a), sin(a)), D*0.75, c, 1.0)*pw; lc += beam(px, o, vec2(cos(a+0.18), sin(a+0.18)), D*0.6, c, 0.8)*pw*0.6; }
      if (uSides.x > 0.5 && dt < D) { vec2 o = vec2(W*(1.0-u), H + 6.0*uDpr); float a = -PI*0.5 - sweep; lc += beam(px, o, vec2(cos(a), sin(a)), D*0.75, pal(u*0.6+0.5+t*0.03), 1.0)*pw; }
    }
    for (int i = 0; i < 6; i++) {
      float fi = float(i), u = (fi + 0.5)/6.0;
      float sweep = sin(t*1.1 + fi*1.3 + uBar)*0.6;
      float pw = 0.3 + uMid*0.7 + uPulse*0.5;
      if (uSides.z > 0.5 && dl < D) { vec2 o = vec2(-6.0*uDpr, H*u); float a = sweep; lc += beam(px, o, vec2(cos(a), sin(a)), D*0.7, pal(u+0.25+t*0.03), 1.0)*pw; }
      if (uSides.w > 0.5 && dr < D) { vec2 o = vec2(W + 6.0*uDpr, H*(1.0-u)); float a = PI - sweep; lc += beam(px, o, vec2(cos(a), sin(a)), D*0.7, pal(u+0.75+t*0.03), 1.0)*pw; }
    }
    col += lc * (0.6 + 0.6*haze) * uLaser;
  }

  // ---------- MOVING HEADS: soft volumetric spot cones from the corners and top truss, gobo texture
  if (uHeads > 0.0) {
    vec3 hc = vec3(0.0);
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      vec2 o; float base;
      if (i == 0) { o = vec2(0.0, 0.0); base = PI*0.25; }
      else if (i == 1) { o = vec2(W, 0.0); base = PI*0.75; }
      else if (i == 2) { o = vec2(W, H); base = -PI*0.75; }
      else if (i == 3) { o = vec2(0.0, H); base = -PI*0.25; }
      else { o = vec2(W*(fi-3.5)/4.0 + W*0.125, H); base = -PI*0.5; }
      float aim = base + 0.42*sin(t*0.45 + fi*1.9) + 0.22*sin(uBar*1.37 + fi*2.3);
      vec2 v = px - o; float L = length(v); float ang = atan(v.y, v.x);
      float da = abs(mod(ang - aim + PI, 2.0*PI) - PI);
      float width = 0.13 + uMid*0.06;
      float cone = smoothstep(width, width*0.15, da);
      float gobo = 0.75 + 0.25*sin(da*70.0 - t*2.0) * sin(L/(uDpr*14.0));
      float fall = exp(-L/(D*1.35)) * smoothstep(0.0, D*0.15, L);
      float pw = 0.25 + uBass*0.5 + uPulse*0.35;
      hc += pal(fi*0.17 + t*0.02) * cone * gobo * fall * pw * haze * 2.3;
      hc += mix(pal(fi*0.17), vec3(1.0), 0.7) * exp(-L/(10.0*uDpr)) * (0.6 + uPulse);   // lamp
    }
    col += hc * uHeads;
  }

  // ---------- SPECTRUM FRAME: analyser bars growing inward from every edge, with peak caps
  if (uSpec > 0.0) {
    vec4 ss = vec4(sT, sB, sL, sR);
    for (int k = 0; k < 4; k++) {
      float d = k==0?dd.x:k==1?dd.y:k==2?dd.z:dd.w; float s = k==0?ss.x:k==1?ss.y:k==2?ss.z:ss.w;
      if (d > D) continue;
      float n = 220.0, cell = fract(s*n), id = floor(s*n)/n;
      float sd = min(id, 1.0-id)*2.0;                    // bass at bottom-centre, highs at top
      float v = spec(sd*0.9);
      float len = D*(0.04 + v*0.92);
      float slot = smoothstep(0.0, 0.08, cell) * smoothstep(0.78, 0.7, cell);
      float lit = step(d, len) * slot;
      float cap = exp(-abs(d - len - 3.0*uDpr)/(1.2*uDpr)) * slot;
      vec3 c = mix(pal(sd*0.5 + 0.1), pal(sd*0.5 + 0.5), d/max(len, 1.0));
      col += (c*lit*(0.55 + 0.6*(1.0 - d/max(len,1.0))) + vec3(1.0)*cap*0.9 + c*exp(-d/(D*0.2))*0.15) * uSpec;
    }
  }

  // ---------- AURORA CURTAIN: slow light curtains rising from the bottom and hanging from the top
  if (uAurora > 0.0) {
    for (int k = 0; k < 2; k++) {
      float d = k==0 ? dd.y : dd.x; if (d > D) continue;
      float x = px.x/(uDpr*W/uDpr) ;
      float n = fbm(vec2(x*5.0 + float(k)*7.0, t*0.12));
      float h = D*(0.25 + 0.75*n)*(0.45 + uLevel*0.75 + uPulse*0.2);
      float streak = 0.55 + 0.45*sin(x*220.0 + n*12.0 + t*0.8);
      float curtain = smoothstep(h, 0.0, d) * streak;
      col += pal(n*0.8 + x*0.6 + t*0.02 + float(k)*0.5) * curtain * 0.9 * uAurora;
    }
  }

  // ---------- KICK STROBE: the whole frame breathes on the kick; white hits on big drops
  if (uKick > 0.0) {
    float g = exp(-dmin/(D*(0.18 + uPulse*0.35))) * (uPulse*uBass*1.3);
    col += mix(pal(t*0.05), vec3(1.0), 0.3) * g * uKick;
  }

  // lyric cue: a bright band sweeps round the frame when the lyric line changes
  if (uCue > 0.0 && uCue < 1.0) {
    float s = dmin == dd.y ? sB : dmin == dd.w ? sR : dmin == dd.x ? sT : sL;
    float sd = min(s, 1.0-s)*2.0;
    float band = exp(-pow((sd - uCue)*18.0, 2.0)) * exp(-dmin/(D*0.3)) * (1.0 - uCue);
    col += pal(sd + 0.3) * band * 1.4;
  }

  col += vec3(uStrobe) * exp(-dmin/(D*0.4));
  // fade out before the strip's inner border so no hard edge ever shows
  col *= smoothstep(D, D*0.72, dmin) * uI;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  col = min(col, vec3(a));
  gl_FragColor = vec4(col, a);
}`;

export const RIGS = [
  { key: 'neon', name: 'Neon Tube', desc: 'Studio LED frame, colour flows, kick ripples' },
  { key: 'laser', name: 'Laser Fan', desc: 'Beams from under the edges, new pattern each bar' },
  { key: 'heads', name: 'Moving Heads', desc: 'Theatre spot cones from corners & truss' },
  { key: 'spectrum', name: 'Spectrum Frame', desc: 'Analyser bars growing in from every edge' },
  { key: 'aurora', name: 'Aurora Curtain', desc: 'Slow light curtains, gallery calm' },
  { key: 'kick', name: 'Kick Strobe', desc: 'Frame breathes on the kick, hits on drops' },
];
export const RIG_PRESETS = [
  { key: 'club', name: 'Club', rigs: { neon: 1, laser: 1, kick: 0.6 }, reach: 0.16, intensity: 1 },
  { key: 'concert', name: 'Concert', rigs: { laser: 1, heads: 0.8, kick: 0.5 }, reach: 0.24, intensity: 1 },
  { key: 'studio', name: 'Studio', rigs: { neon: 0.8, spectrum: 0.9 }, reach: 0.12, intensity: 0.85 },
  { key: 'gallery', name: 'Gallery', rigs: { aurora: 1, neon: 0.35 }, reach: 0.18, intensity: 0.75 },
];

export class EdgeLights {
  constructor(canvas) {
    this.c = canvas;
    const gl = (this.gl = canvas.getContext('webgl', {
      premultipliedAlpha: true,
      alpha: true,
      antialias: false,
    }));
    const sh = (t, s) => {
      const o = gl.createShader(t);
      gl.shaderSource(o, s);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
      return o;
    };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    gl.useProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(pr));
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.U = {};
    [
      'uRes',
      'uOff',
      'uTime',
      'uDpr',
      'uD',
      'uI',
      'uSpeed',
      'uBass',
      'uMid',
      'uHigh',
      'uLevel',
      'uPulse',
      'uEnergy',
      'uPhase',
      'uBar',
      'uBeat',
      'uStrobe',
      'uCue',
      'uNeon',
      'uLaser',
      'uHeads',
      'uSpec',
      'uAurora',
      'uKick',
      'uSides',
      'uSpecTex',
      'uC0',
      'uC1',
      'uC2',
      'uC3',
    ].forEach((n) => (this.U[n] = gl.getUniformLocation(pr, n)));
    // spectrum lives in a 64×1 texture — one cheap lookup per pixel instead of a loop
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.specBytes = new Uint8Array(64);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 64, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.specBytes);
    gl.uniform1i(this.U.uSpecTex, 0);
    this.scale = 0.8;
    this.ft = 16; // render scale adapts to keep frames fast
    this.t = 0;
    this.pulse = 0;
    this.lastBeat = -1;
    this.beats = 0;
    this.strobe = 0;
    this.cue = 0;
    this.f = null;
    this.frames = 0;
    this.lv = { bass: 0, mid: 0, high: 0, level: 0 };
    this.s = {
      rigs: { neon: 1 },
      intensity: 0.9,
      reach: 0.14,
      speed: 1,
      sides: { top: true, bottom: true, left: true, right: true },
      strobe: false,
      cue: true,
    };
    this.setPaletteObj(PALETTES.aurum);
  }
  setPaletteObj(p) {
    const gl = this.gl,
      rgb = (h) => {
        const n = parseInt(h.slice(1), 16);
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      };
    ['uC0', 'uC1', 'uC2', 'uC3'].forEach((u, i) => gl.uniform3fv(this.U[u], rgb(p.c[i])));
  }
  setOptions(o, quality) {
    this.maxScale = quality === 'eco' ? 0.5 : quality === 'ultra' ? 1 : 0.8;
    this.scale = Math.min(this.scale, this.maxScale);
    this.s = {
      ...this.s,
      ...o,
      rigs: { ...(o.rigs || this.s.rigs) },
      sides: { ...this.s.sides, ...(o.sides || {}) },
    };
  }
  setStrip(st) {
    this.strip = st;
  } // { W, H, x, y } in CSS px of the virtual frame; y measured from the bottom
  setFeatures(f) {
    this.f = f;
  }
  triggerCue() {
    if (this.s.cue !== false) this.cue = 0.001;
  }
  frame(dt) {
    // adaptive resolution: if frames get slow, render fewer pixels (glow is soft, so it stays beautiful)
    this.ft += (dt * 1000 - this.ft) * 0.05;
    if (this.ft > 34 && this.scale > 0.4) this.scale = Math.max(0.4, this.scale - 0.05);
    else if (this.ft < 18 && this.scale < this.maxScale)
      this.scale = Math.min(this.maxScale, this.scale + 0.01);
    const gl = this.gl,
      c = this.c,
      dpr = Math.min(window.devicePixelRatio || 1, 2) * this.scale;
    const w = Math.max(1, Math.floor(c.clientWidth * dpr)),
      h = Math.max(1, Math.floor(c.clientHeight * dpr));
    if (Math.abs(c.width - w) > 2 || Math.abs(c.height - h) > 2) {
      c.width = w;
      c.height = h;
    }
    gl.viewport(0, 0, w, h);
    const st = this.strip;
    const RW = st ? st.W * dpr : w,
      RH = st ? st.H * dpr : h,
      OX = st ? st.x * dpr : 0,
      OY = st ? st.y * dpr : 0;
    const S = this.s;
    this.t += dt;
    const f = this.f || {
      bass: 0,
      mid: 0,
      high: 0,
      level: 0,
      beatCount: 0,
      bpm: 120,
      beatPhase: 0,
      energy: 0.5,
      spectrum: null,
    };
    if (f.beatCount !== this.lastBeat) {
      if (this.lastBeat >= 0) {
        this.pulse = 1;
        this.beats++;
        if (S.strobe && f.energy > 0.8 && f.bass > 0.75) this.strobe = 0.45;
      }
      this.lastBeat = f.beatCount;
    }
    this.pulse *= Math.exp(-dt * 5.5);
    this.strobe *= Math.exp(-dt * 16);
    if (this.cue > 0) {
      this.cue += dt * 0.9;
      if (this.cue >= 1) this.cue = 0;
    }
    const k = 1 - Math.exp(-dt * 20);
    for (const key of ['bass', 'mid', 'high', 'level']) this.lv[key] += ((f[key] || 0) - this.lv[key]) * k;
    const U = this.U,
      minDim = Math.min(RW, RH);
    gl.uniform2f(U.uRes, RW, RH);
    gl.uniform2f(U.uOff, OX, OY);
    gl.uniform1f(U.uTime, this.t);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform1f(U.uD, Math.max(30 * dpr, minDim * Math.min(0.34, S.reach || 0.14)));
    gl.uniform1f(U.uI, S.intensity ?? 0.9);
    gl.uniform1f(U.uSpeed, S.speed ?? 1);
    gl.uniform1f(U.uBass, this.lv.bass);
    gl.uniform1f(U.uMid, this.lv.mid);
    gl.uniform1f(U.uHigh, this.lv.high);
    gl.uniform1f(U.uLevel, this.lv.level);
    gl.uniform1f(U.uPulse, this.pulse);
    gl.uniform1f(U.uEnergy, f.energy ?? 0.5);
    gl.uniform1f(U.uPhase, f.beatPhase || 0);
    gl.uniform1f(U.uBar, Math.floor(this.beats / 4));
    gl.uniform1f(U.uBeat, this.beats);
    gl.uniform1f(U.uStrobe, this.strobe);
    gl.uniform1f(U.uCue, this.cue);
    const R = S.rigs || {};
    gl.uniform1f(U.uNeon, +R.neon || 0);
    gl.uniform1f(U.uLaser, +R.laser || 0);
    gl.uniform1f(U.uHeads, +R.heads || 0);
    gl.uniform1f(U.uSpec, +R.spectrum || 0);
    gl.uniform1f(U.uAurora, +R.aurora || 0);
    gl.uniform1f(U.uKick, +R.kick || 0);
    const sd = S.sides || {};
    gl.uniform4f(
      U.uSides,
      sd.top !== false ? 1 : 0,
      sd.bottom !== false ? 1 : 0,
      sd.left !== false ? 1 : 0,
      sd.right !== false ? 1 : 0
    );
    for (let i = 0; i < 64; i++) this.specBytes[i] = Math.min(255, (f.spectrum?.[i] || 0) * 255);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.LUMINANCE, gl.UNSIGNED_BYTE, this.specBytes);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.frames++;
  }
}
