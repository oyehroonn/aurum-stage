// Hypercube — a real 4-dimensional cube (tesseract) projected into 3D, then onto your screen.
// It rotates through the 4th dimension (planes XW, YW, ZW): the inner cube swallows the outer one and turns inside out.
// The kick pushes the 4D spin, every bar "folds" it 90° through hyperspace, highs make the edges shimmer.
// Nested hypercubes, glowing light-tube edges, faint glass cells and vertex nodes. Transparent: it floats on your wallpaper.
import * as THREE from 'three';
import { ADD, makeRenderer, fit, Ribbons } from './gl.js';

const V4 = [];
for (let i = 0; i < 16; i++) V4.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, i & 8 ? 1 : -1]);
const EDGES = [];
for (let i = 0; i < 16; i++)
  for (let b = 0; b < 4; b++) {
    const j = i ^ (1 << b);
    if (j > i) EDGES.push([i, j]);
  }
const FACES = []; // 24 squares: pick two axes to vary, fix the other two
for (let a = 0; a < 4; a++)
  for (let b = a + 1; b < 4; b++)
    for (let f = 0; f < 4; f++) {
      const fixed = [0, 1, 2, 3].filter((x) => x !== a && x !== b),
        base = ((f & 1 ? 1 : 0) << fixed[0]) | ((f & 2 ? 1 : 0) << fixed[1]);
      FACES.push([base, base | (1 << a), base | (1 << a) | (1 << b), base | (1 << b)]);
    }
const rot = (v, i, j, th) => {
  const c = Math.cos(th),
    s = Math.sin(th),
    a = v[i],
    b = v[j];
  v[i] = a * c - b * s;
  v[j] = a * s + b * c;
};
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

export class Hypercube {
  constructor(root, client) {
    this.c = client;
    Object.assign(this, makeRenderer(root));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.1, 60); // Leave space for the nearest vertices during a 4D fold.
    this.cam.position.set(0, 0.54, 10.1);
    this.cam.lookAt(0, 0, 0);
    this.rib = new Ribbons(EDGES.length * 3 + 96);
    this.scene.add(this.rib.mesh);
    // glass cells
    const fpos = new Float32Array(FACES.length * 3 * 6 * 3),
      fcol = new Float32Array(FACES.length * 3 * 6 * 4);
    this.faceGeo = new THREE.BufferGeometry();
    this.faceGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(fpos, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.faceGeo.setAttribute('color', new THREE.BufferAttribute(fcol, 4).setUsage(THREE.DynamicDrawUsage));
    this.faces = new THREE.Mesh(
      this.faceGeo,
      new THREE.ShaderMaterial({
        ...ADD,
        side: THREE.DoubleSide,
        vertexShader: `attribute vec4 color; varying vec4 vC; void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `varying vec4 vC; void main(){ gl_FragColor=vec4(vC.rgb*vC.a, vC.a); }`,
      })
    );
    this.faces.frustumCulled = false;
    this.scene.add(this.faces);
    // vertex nodes
    const npos = new Float32Array(16 * 3 * 3),
      nsz = new Float32Array(16 * 3);
    this.nodeGeo = new THREE.BufferGeometry();
    this.nodeGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(npos, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.nodeGeo.setAttribute('sz', new THREE.BufferAttribute(nsz, 1).setUsage(THREE.DynamicDrawUsage));
    this.nodeU = { uCol: { value: new THREE.Color() }, uPR: { value: this.r.getPixelRatio() } };
    this.pixelRatio = this.nodeU.uPR;
    this.nodes = new THREE.Points(
      this.nodeGeo,
      new THREE.ShaderMaterial({
        uniforms: this.nodeU,
        ...ADD,
        vertexShader: `attribute float sz; uniform float uPR; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=sz*uPR*(9.0/-mv.z); }`,
        fragmentShader: `uniform vec3 uCol; void main(){ float d=length(gl_PointCoord-0.5); float a=exp(-d*d*28.0)+exp(-d*d*220.0); gl_FragColor=vec4(uCol*a, a); }`,
      })
    );
    this.nodes.frustumCulled = false;
    this.scene.add(this.nodes);
    // spectrum orbit (a thin halo of light dashes that circles the hypercube)
    this.ang = [0, 0, 0, 0, 0, 0];
    this.vel = [0.05, 0.11, 0.08, 0.17, 0.13, 0.07];
    this.fold = null;
    this.projected = V4.map(() => [0, 0, 0]);
    this.depth = new Float32Array(16);
    this.cA = new THREE.Color();
    this.cB = new THREE.Color();
    this.cC = new THREE.Color();
    this.tmp = new THREE.Color();
  }
  frame(dt, t) {
    fit(this, this.cam);
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette,
      style = S.holoStyles?.tesseract || 'neon';
    const sp = M.speed ?? 1;
    // 4D spin: XY XZ XW YZ YW ZW
    const push = a.beat ? 0.55 + a.bass * 0.8 : 0;
    for (let k = 0; k < 6; k++) {
      const base = this.vel[k] * (0.6 + a.energy * 0.8);
      this.ang[k] +=
        dt * sp * (base + (k === 2 || k === 4 || k === 5 ? push * 2.2 + a.bass * 0.35 : a.mid * 0.1));
    }
    // every 4th beat: a 90° fold through hyperspace
    if (a.beat && a.beatCount % 4 === 0 && !this.fold)
      this.fold = { plane: [2, 4, 5][((a.beatCount / 4) % 3) | 0], t: 0, from: 0 };
    let foldTh = 0,
      foldPlane = -1;
    if (this.fold) {
      this.fold.t += (dt / (60 / Math.max(70, a.bpm || 120))) * 0.9;
      const k = Math.min(1, this.fold.t);
      foldTh = (ease(k) * Math.PI) / 2;
      foldPlane = this.fold.plane;
      if (k >= 1) {
        this.ang[this.fold.plane] += Math.PI / 2;
        this.fold = null;
        foldTh = 0;
        foldPlane = -1;
      }
    }
    const PL = [
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 2],
      [1, 3],
      [2, 3],
    ];
    const shells = style === 'mono' ? [1] : [1, 0.58, 0.3],
      D = 2.7;
    this.cA.set(P.c[0]);
    this.cB.set(P.c[2]);
    this.cC.set(P.c[3]);
    const rib = this.rib;
    rib.begin();
    const fp = this.faceGeo.attributes.position.array,
      fc = this.faceGeo.attributes.color.array;
    let fi = 0;
    const np = this.nodeGeo.attributes.position.array,
      ns = this.nodeGeo.attributes.sz.array;
    let ni = 0;
    const scale = 1.05 * (1 + a.pulse * 0.07 * (M.glow ?? 1));
    shells.forEach((sh, si) => {
      const P3 = this.projected,
        W = this.depth;
      const v = [0, 0, 0, 0];
      for (let index = 0; index < V4.length; index++) {
        for (let axis = 0; axis < 4; axis++) v[axis] = V4[index][axis];
        for (let k = 0; k < 6; k++)
          rot(
            v,
            PL[k][0],
            PL[k][1],
            this.ang[k] * (si % 2 ? -1 : 1) * (1 + si * 0.35) + (k === foldPlane ? foldTh : 0)
          );
        const q = D / (D - v[3] * 0.85); // 4D → 3D perspective
        for (let axis = 0; axis < 3; axis++) P3[index][axis] = v[axis] * q * scale * sh;
        W[index] = v[3];
      }
      // edges: colour by depth in the 4th dimension, thicker when nearer in w
      for (const [i, j] of EDGES) {
        const w = (W[i] + W[j]) / 2,
          tw = 0.5 + w * 0.5;
        const col = this.tmp.copy(this.cB).lerp(this.cA, tw);
        if (style === 'mono') col.setRGB(1, 1, 1).lerp(this.cA, 0.15);
        const shimmer = 0.75 + 0.25 * Math.sin(t * 9 + i * 1.7 + j) * a.high * 2;
        const al = (0.35 + tw * 0.65) * (si ? 0.62 : 1) * shimmer * (0.75 + 0.35 * (M.glow ?? 1));
        rib.add(...P3[i], ...P3[j], col, al, (si ? 1.1 : 1.6) + tw * 1.6 + a.pulse * 1.2);
      }
      for (let i = 0; i < 16; i++) {
        np[ni * 3] = P3[i][0];
        np[ni * 3 + 1] = P3[i][1];
        np[ni * 3 + 2] = P3[i][2];
        ns[ni] = (si ? 5 : 8) * (0.6 + (W[i] * 0.5 + 0.5)) * (1 + a.pulse * 0.8);
        ni++;
      }
      if (style === 'glass' || style === 'neon')
        for (const f of FACES) {
          const w = (W[f[0]] + W[f[1]] + W[f[2]] + W[f[3]]) / 4,
            al =
              (style === 'glass' ? 0.05 : 0.01) *
              (0.4 + (w * 0.5 + 0.5)) *
              (si ? 0.6 : 1) *
              (1 + a.bass * 0.8);
          const col = this.tmp.copy(this.cB).lerp(this.cC, w * 0.5 + 0.5);
          for (const vi of [0, 1, 2, 0, 2, 3]) {
            const p = P3[f[vi]];
            fp[fi * 3] = p[0];
            fp[fi * 3 + 1] = p[1];
            fp[fi * 3 + 2] = p[2];
            fc[fi * 4] = col.r;
            fc[fi * 4 + 1] = col.g;
            fc[fi * 4 + 2] = col.b;
            fc[fi * 4 + 3] = al;
            fi++;
          }
        }
    });
    // spectrum orbit: 64 light dashes around the shape
    const R = 3.0;
    for (let i = 0; i < 64; i++) {
      const s = a.spectrum[i < 32 ? i * 2 : (63 - i) * 2] || 0,
        th = (i / 64) * Math.PI * 2 + t * 0.15 * sp,
        r0 = R,
        r1 = R + 0.06 + s * 0.9;
      const c = Math.cos(th),
        sn = Math.sin(th),
        tilt = 0.38;
      rib.add(
        c * r0,
        sn * r0 * tilt,
        sn * r0,
        c * r1,
        sn * r1 * tilt,
        sn * r1,
        this.tmp.copy(this.cA).lerp(this.cC, s),
        0.25 + s * 0.9,
        1.2 + s * 2
      );
    }
    rib.end(this.r);
    this.faceGeo.setDrawRange(0, fi);
    this.faceGeo.attributes.position.needsUpdate = this.faceGeo.attributes.color.needsUpdate = true;
    this.nodeGeo.setDrawRange(0, ni);
    this.nodeGeo.attributes.position.needsUpdate = this.nodeGeo.attributes.sz.needsUpdate = true;
    this.nodeU.uCol.value.set(P.c[3]);
    this.scene.rotation.y = Math.sin(t * 0.07) * 0.4;
    this.scene.rotation.x = Math.sin(t * 0.05) * 0.15;
    this.r.render(this.scene, this.cam);
  }
}
