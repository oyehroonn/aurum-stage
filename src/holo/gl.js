// Shared helpers for the transparent WebGL holo pieces.
import * as THREE from 'three';

export const ADD = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  premultipliedAlpha: true,
};

export function makeRenderer(root, { pr = 2, antialias = true } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'holo-canvas';
  root.appendChild(cv);
  const r = new THREE.WebGLRenderer({
    canvas: cv,
    alpha: true,
    antialias,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  r.setClearColor(0x000000, 0);
  r.setPixelRatio(Math.min(pr, window.devicePixelRatio || 1));
  return { cv, r, maxPixelRatio: pr };
}

// keep a canvas' drawing buffer in step with its CSS size; returns true if it changed
export function fit(self, cam) {
  const w = self.cv.clientWidth || 1,
    h = self.cv.clientHeight || 1;
  const quality = self.c.S._eco ? 'eco' : self.c.S.quality;
  const limit = quality === 'eco' ? 1 : quality === 'ultra' ? 2 : self.maxPixelRatio;
  const ratio = Math.min(window.devicePixelRatio || 1, limit);
  if (self._w === w && self._h === h && self.r.getPixelRatio() === ratio) return false;
  if (self.r.getPixelRatio() !== ratio) self.r.setPixelRatio(ratio);
  if (self.pixelRatio) self.pixelRatio.value = ratio;
  self._w = w;
  self._h = h;
  self.r.setSize(w, h, false);
  if (cam && cam.isPerspectiveCamera) {
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  return true;
}

// Keep just the current cover on the GPU. Loads can finish out of order.
export function updateCover(piece, uniforms, src) {
  if (src === piece.artSrc) return;
  piece.artSrc = src;
  uniforms.tArt.value?.dispose();
  uniforms.tArt.value = null;
  uniforms.uHas.value = 0;
  if (!src) return;

  new THREE.TextureLoader().load(src, (texture) => {
    if (piece.artSrc !== src || !piece.cv.isConnected) {
      texture.dispose();
      return;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    uniforms.tArt.value?.dispose();
    uniforms.tArt.value = texture;
    uniforms.uHas.value = 1;
  });
}

export function disposeScene(piece) {
  if (!piece.r) return;
  piece.scene.traverse((object) => {
    object.geometry?.dispose();
    object.material?.uniforms?.tArt?.value?.dispose();
    object.material?.dispose();
    if (object.isInstancedMesh) object.dispose();
  });
  piece.r.dispose();
  piece.r.forceContextLoss();
}

// Screen-space glowing line segments ("light tubes"): real pixel widths on every GPU (WebGL lines are 1px on macOS).
export class Ribbons {
  constructor(n, { fog = 0 } = {}) {
    this.n = n;
    const A = new Float32Array(n * 12),
      B = new Float32Array(n * 12),
      side = new Float32Array(n * 4),
      end = new Float32Array(n * 4),
      col = new Float32Array(n * 16),
      wid = new Float32Array(n * 4);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        side[i * 4 + k] = k % 2 ? 1 : -1;
        end[i * 4 + k] = k < 2 ? 0 : 1;
      }
      const o = i * 4;
      idx.set([o, o + 1, o + 2, o + 2, o + 1, o + 3], i * 6);
    }
    const g = (this.geo = new THREE.BufferGeometry());
    this.aA = new THREE.BufferAttribute(A, 3);
    this.aB = new THREE.BufferAttribute(B, 3);
    this.aC = new THREE.BufferAttribute(col, 4);
    this.aW = new THREE.BufferAttribute(wid, 1);
    for (const at of [this.aA, this.aB, this.aC, this.aW]) at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    g.setAttribute('aA', this.aA);
    g.setAttribute('aB', this.aB);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    g.setAttribute('aCol', this.aC);
    g.setAttribute('aW', this.aW);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.u = { uRes: { value: new THREE.Vector2(500, 500) }, uFog: { value: fog }, uCore: { value: 0.55 } };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        ...ADD,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
        attribute vec3 aA, aB; attribute float aSide, aEnd, aW; attribute vec4 aCol; uniform vec2 uRes;
        varying vec4 vC; varying float vS; varying float vZ;
        void main(){
          vec4 a = projectionMatrix * modelViewMatrix * vec4(aA, 1.0), b = projectionMatrix * modelViewMatrix * vec4(aB, 1.0);
          a.w = max(a.w, 1e-3); b.w = max(b.w, 1e-3);
          vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes, d = sb - sa;
          d = length(d) < 1e-4 ? vec2(1.0, 0.0) : normalize(d);
          vec2 nrm = vec2(-d.y, d.x);
          vec4 p = aEnd < 0.5 ? a : b;
          p.xy += (nrm * aSide * aW + d * (aEnd < 0.5 ? -1.0 : 1.0) * aW * 0.5) / uRes * p.w;
          gl_Position = p; vC = aCol; vS = aSide;
          vZ = (modelMatrix * vec4(aEnd < 0.5 ? aA : aB, 1.0)).z;
        }`,
        fragmentShader: /* glsl */ `
        uniform float uFog, uCore; varying vec4 vC; varying float vS; varying float vZ;
        void main(){
          float f = 1.0 - abs(vS); float a = f * f * (0.55 + uCore * 0.6) + smoothstep(0.55, 1.0, f) * uCore;
          a *= vC.a * (uFog > 0.0 ? exp(min(vZ, 0.0) * uFog) : 1.0);
          gl_FragColor = vec4(vC.rgb * a, a);
        }`,
      })
    );
    this.mesh.frustumCulled = false;
    this.count = 0;
  }
  begin() {
    this.count = 0;
  }
  // add one glowing segment; w = half-width in device pixels
  add(ax, ay, az, bx, by, bz, c, alpha = 1, w = 1.5) {
    if (this.count >= this.n) return;
    const i = this.count++;
    const A = this.aA.array,
      B = this.aB.array,
      C = this.aC.array,
      W = this.aW.array;
    for (let k = 0; k < 4; k++) {
      const j = i * 4 + k;
      A[j * 3] = ax;
      A[j * 3 + 1] = ay;
      A[j * 3 + 2] = az;
      B[j * 3] = bx;
      B[j * 3 + 1] = by;
      B[j * 3 + 2] = bz;
      C[j * 4] = c.r;
      C[j * 4 + 1] = c.g;
      C[j * 4 + 2] = c.b;
      C[j * 4 + 3] = alpha;
      W[j] = w;
    }
  }
  end(r) {
    this.geo.setDrawRange(0, this.count * 6);
    for (const at of [this.aA, this.aB, this.aC, this.aW]) {
      at.needsUpdate = true;
      at.clearUpdateRanges?.();
    }
    r.getDrawingBufferSize(this.u.uRes.value).multiplyScalar(0.5);
  }
}
