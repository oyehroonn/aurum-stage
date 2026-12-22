// Holo Orb — a transparent light sculpture: fresnel-lit, scanlined, audio-displaced sphere inside a wire
// cage, a spectrum particle ring and the album art floating at its core. No background, so it sits on
// your wallpaper like a projection.
import * as THREE from 'three';
import { ADD, fit, makeRenderer, updateCover } from './gl.js';
import { NOISE } from '../visual/glsl.js';

export class HoloOrb {
  constructor(root, client) {
    this.c = client;
    Object.assign(this, makeRenderer(root));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
    this.cam.position.set(0, 0, 6.2);
    this.u = {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uPulse: { value: 0 },
      uHolo: { value: 0.6 },
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uC: { value: new THREE.Color() },
      uMode: { value: 0 },
    };
    this.sphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.25, 24),
      new THREE.ShaderMaterial({
        uniforms: this.u,
        ...ADD,
        side: THREE.FrontSide,
        vertexShader: `uniform float uTime,uBass,uMid,uPulse; varying vec3 vN; varying vec3 vV; varying vec3 vW; ${NOISE}
        void main(){ vec3 p=position; float d=snoise(p*0.9+uTime*0.25)*(0.06+uBass*0.22)+snoise(p*2.4-uTime*0.5)*(0.02+uMid*0.06)+uPulse*0.05;
          p+=normal*d; vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz);
          gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `uniform float uTime,uHigh,uPulse,uHolo; uniform vec3 uA,uB,uC; uniform int uMode; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){ float f=pow(1.0-abs(dot(normalize(vN),normalize(vV))),2.2);
          float scan=0.5+0.5*sin(vW.y*70.0-uTime*6.0); float band=smoothstep(0.92,1.0,sin(vW.y*3.0-uTime*1.7));
          vec3 col = uMode==1 ? mix(uA, uB, 0.5+0.5*sin(vW.y*4.0+uTime+f*6.0)) : uMode==2 ? vec3(1.0) : mix(uB, uA, f);
          float a = f*0.9 + scan*0.05*uHolo*f + band*0.22*uHolo + uPulse*0.06;
          col = col*a + uC*pow(f,6.0)*0.8;
          gl_FragColor=vec4(col, a); }`,
      })
    );
    this.scene.add(this.sphere);
    this.cage = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.75, 1)),
      new THREE.LineBasicMaterial({ color: 0xffffff, ...ADD, opacity: 0.35 })
    );
    this.scene.add(this.cage);
    // spectrum particle ring
    const N = 512,
      pos = new Float32Array(N * 3),
      seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      seed[i] = i / N;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.ringU = {
      uTime: this.u.uTime,
      uSpec: { value: new Float32Array(64) },
      uCol: { value: new THREE.Color() },
      uPR: { value: this.r.getPixelRatio() },
    };
    this.pixelRatio = this.ringU.uPR;
    this.ring = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.ringU,
        ...ADD,
        vertexShader: `attribute float seed; uniform float uTime,uPR; uniform float uSpec[64]; varying float vA;
        void main(){ float k=seed; float m=k<0.5?k*2.0:(1.0-k)*2.0; float s=uSpec[int(m*56.0)];
          float th=k*6.2831+uTime*0.1; float r=2.05+s*0.75+sin(k*80.0+uTime*2.0)*0.02;
          vec3 p=vec3(cos(th)*r, sin(th)*r*0.32, sin(th)*r); vec4 mv=modelViewMatrix*vec4(p,1.0);
          gl_Position=projectionMatrix*mv; gl_PointSize=(2.0+s*5.0)*uPR*(6.0/-mv.z); vA=0.35+s*1.2; }`,
        fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d)*vA; gl_FragColor=vec4(uCol*a, a); }`,
      })
    );
    this.ring.rotation.x = 0.35;
    this.scene.add(this.ring);
    // album art core
    this.artU = {
      tArt: { value: null },
      uHas: { value: 0 },
      uTime: this.u.uTime,
      uPulse: this.u.uPulse,
      uTint: { value: new THREE.Color() },
    };
    this.core = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 1.25),
      new THREE.ShaderMaterial({
        uniforms: this.artU,
        ...ADD,
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); mv.xy+=position.xy; gl_Position=projectionMatrix*mv; }`,
        fragmentShader: `uniform sampler2D tArt; uniform float uHas,uTime,uPulse; uniform vec3 uTint; varying vec2 vUv;
        void main(){ vec2 c=vUv-0.5; float r=length(c); float m=smoothstep(0.5,0.47,r);
          vec3 art = uHas>0.5 ? texture2D(tArt, vUv).rgb : uTint;
          float scan=0.75+0.25*sin(vUv.y*220.0-uTime*8.0);
          vec3 col = mix(art, art*uTint*1.6, 0.25)*scan*(0.85+uPulse*0.5);
          float a = m*0.92; gl_FragColor=vec4(col*a, a); }`,
      })
    );
    this.scene.add(this.core);
    this.artSrc = null;
  }
  frame(dt, t) {
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette;
    fit(this, this.cam);
    updateCover(this, this.artU, this.c.track?.art);
    const u = this.u,
      mode = { hologram: 0, prism: 1, mono: 2 }[S.holoStyles?.orb || 'hologram'] ?? 0;
    u.uTime.value = t * M.speed;
    u.uBass.value = a.bass;
    u.uMid.value = a.mid;
    u.uHigh.value = a.high;
    u.uPulse.value = a.pulse;
    u.uHolo.value = M.holo;
    u.uMode.value = mode;
    u.uA.value.set(P.c[0]);
    u.uB.value.set(P.c[2]);
    u.uC.value.set(P.c[3]);
    this.cage.material.color.set(mode === 2 ? '#ffffff' : P.c[1]);
    this.cage.material.opacity = 0.18 + a.high * 0.4 * M.glow;
    this.ringU.uCol.value.set(P.c[3]);
    for (let i = 0; i < 64; i++) this.ringU.uSpec.value[i] = a.spectrum[i];
    this.artU.uTint.value.set(P.c[0]);
    this.sphere.rotation.y += dt * 0.25 * M.speed;
    this.cage.rotation.y -= dt * 0.12 * M.speed;
    this.cage.rotation.x += dt * 0.05 * M.speed;
    this.cage.scale.setScalar(1 + a.pulse * 0.06);
    this.r.render(this.scene, this.cam);
  }
}
