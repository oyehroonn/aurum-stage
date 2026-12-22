// Holo Chamber — turns your screen into a deep glass box. Uses an off-axis ("window") projection: the screen is
// the front pane of a room that goes back *into* your Mac, and the viewpoint drifts so the depth reads as real 3D
// (the trick used for head-tracked holographic displays). Inside: a light-grid room, a spectrum skyline on the
// floor, a projector beam and your album cover rebuilt as a hologram of 9,000 light points with depth.
// Best placed full-screen on the wallpaper (the "Holo Chamber" layout does that).
import * as THREE from 'three';
import { ADD, makeRenderer, fit, updateCover, Ribbons } from './gl.js';

const GN = 96; // hologram point grid (GN × GN)

export class HoloChamber {
  constructor(root, client) {
    this.c = client;
    Object.assign(this, makeRenderer(root, { pr: 1.5 }));
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
    this.D = 5.2; // room depth
    // walls (dark glass), drawn first
    this.wallU = {
      uBg: { value: new THREE.Color() },
      uTint: { value: new THREE.Color() },
      uA: { value: 0.9 },
      uPulse: { value: 0 },
    };
    this.walls = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: this.wallU,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uBg,uTint; uniform float uA,uPulse; varying vec3 vP;
        void main(){ float d=clamp(-vP.z/5.2,0.0,1.0); vec3 c=mix(uBg*1.6+uTint*0.05, uBg*0.5, d) + uTint*uPulse*0.04*(1.0-d);
          gl_FragColor=vec4(c*uA, uA); }`,
      })
    );
    this.walls.renderOrder = -2;
    this.scene.add(this.walls);
    this.grid = new Ribbons(520, { fog: 0.32 });
    this.grid.mesh.renderOrder = 1;
    this.scene.add(this.grid.mesh);
    // spectrum skyline (instanced light columns)
    this.barU = { uC0: { value: new THREE.Color() }, uC1: { value: new THREE.Color() } };
    const bg = new THREE.BoxGeometry(1, 1, 1);
    bg.translate(0, 0.5, 0);
    this.bars = new THREE.InstancedMesh(
      bg,
      new THREE.ShaderMaterial({
        uniforms: this.barU,
        ...ADD,
        vertexShader: `varying vec3 vP; varying float vH; void main(){ vP=position; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.0); vH=instanceMatrix[1][1]; gl_Position=projectionMatrix*viewMatrix*w; }`,
        fragmentShader: `uniform vec3 uC0,uC1; varying vec3 vP; varying float vH;
        void main(){ float e=max(abs(vP.x-0.0)*2.0, abs(vP.z)*2.0); float edge=smoothstep(0.82,1.0,e); float top=smoothstep(0.9,1.0,vP.y);
          vec3 c=mix(uC1,uC0,vP.y); float a=(0.08+edge*0.5+top*0.9)*(0.4+vH*1.4); gl_FragColor=vec4(c*a,a); }`,
      }),
      64
    );
    this.bars.frustumCulled = false;
    this.scene.add(this.bars);
    // hologram point cloud
    const pos = new Float32Array(GN * GN * 3),
      uv = new Float32Array(GN * GN * 2);
    for (let y = 0; y < GN; y++)
      for (let x = 0; x < GN; x++) {
        const i = y * GN + x;
        pos[i * 3] = x / (GN - 1) - 0.5;
        pos[i * 3 + 1] = y / (GN - 1) - 0.5;
        uv[i * 2] = x / (GN - 1);
        uv[i * 2 + 1] = y / (GN - 1);
      }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    hg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.holoU = {
      tArt: { value: null },
      uHas: { value: 0 },
      uTime: { value: 0 },
      uBass: { value: 0 },
      uHigh: { value: 0 },
      uPulse: { value: 0 },
      uScan: { value: 0 },
      uC0: { value: new THREE.Color() },
      uC1: { value: new THREE.Color() },
      uPR: { value: this.r.getPixelRatio() },
      uGlitch: { value: 0 },
    };
    this.pixelRatio = this.holoU.uPR;
    this.holo = new THREE.Points(
      hg,
      new THREE.ShaderMaterial({
        uniforms: this.holoU,
        ...ADD,
        vertexShader: /* glsl */ `
        uniform sampler2D tArt; uniform float uHas,uTime,uBass,uPulse,uScan,uPR,uGlitch; varying vec3 vC; varying float vA;
        uniform vec3 uC0,uC1;
        float h(float n){ return fract(sin(n)*43758.5453); }
        void main(){
          vec3 col = uHas > 0.5 ? texture2D(tArt, uv).rgb : mix(uC1, uC0, 0.5 + 0.5*sin(uv.x*9.0 + uTime) * sin(uv.y*7.0 - uTime*0.7));
          float l = dot(col, vec3(0.3, 0.55, 0.15));
          vec3 p = position;
          p.z = (l - 0.45) * (0.35 + uBass * 0.5);                          // relief: brighter = closer
          float row = floor(uv.y * 48.0);
          p.x += (h(row + floor(uTime * 14.0)) - 0.5) * uGlitch * 0.12;      // horizontal tear on hard hits
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float scan = exp(-pow((uv.y - uScan) * 18.0, 2.0));
          gl_PointSize = (2.0 + l * 2.6 + scan * 3.0 + uPulse * 1.2) * uPR * (3.2 / -mv.z);
          vC = mix(col, uC0, 0.25) * (0.75 + scan * 1.8) + uC0 * scan * 0.5;
          vA = (0.8 + l * 0.8) * (0.8 + 0.2 * sin(uTime * 40.0 + uv.y * 300.0));
        }`,
        fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.1,d)*vA; gl_FragColor=vec4(vC*a,a); }`,
      })
    );
    this.holo.frustumCulled = false;
    this.scene.add(this.holo);
    // floating dust
    const N = 900,
      dp = new Float32Array(N * 3);
    for (let i = 0; i < N; i++)
      dp.set([(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, -Math.random()], i * 3);
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dustU = {
      uTime: { value: 0 },
      uBox: { value: new THREE.Vector3(1, 1, 1) },
      uCol: { value: new THREE.Color() },
      uPR: this.holoU.uPR,
      uHigh: { value: 0 },
    };
    this.dust = new THREE.Points(
      dg,
      new THREE.ShaderMaterial({
        uniforms: this.dustU,
        ...ADD,
        vertexShader: `uniform float uTime,uPR,uHigh; uniform vec3 uBox; varying float vA;
        void main(){ vec3 p=position; p.y=fract(p.y*0.5+0.5+uTime*0.01*(0.5+fract(p.x*13.0)))*2.0-1.0; p*=uBox; vec4 mv=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mv;
          gl_PointSize=(1.0+fract(p.z*7.0)*1.5)*uPR*(3.0/-mv.z); vA=0.25+uHigh*0.6; }`,
        fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d)*vA; gl_FragColor=vec4(uCol*a,a); }`,
      })
    );
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.m4 = new THREE.Matrix4();
    this.travel = 0;
    this.artSrc = null;
    this.glitch = 0;
    this.cA = new THREE.Color();
    this.cB = new THREE.Color();
    this.cC = new THREE.Color();
    this.tmp = new THREE.Color();
  }
  _room(asp) {
    if (this._asp === asp) return;
    this._asp = asp;
    const X = asp,
      Y = 1,
      Z = -this.D,
      q = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
    const v = new Float32Array([
      ...q([-X, -Y, 0], [X, -Y, 0], [X, -Y, Z], [-X, -Y, Z]),
      ...q([-X, Y, 0], [-X, Y, Z], [X, Y, Z], [X, Y, 0]),
      ...q([-X, -Y, 0], [-X, -Y, Z], [-X, Y, Z], [-X, Y, 0]),
      ...q([X, -Y, 0], [X, Y, 0], [X, Y, Z], [X, -Y, Z]),
      ...q([-X, -Y, Z], [X, -Y, Z], [X, Y, Z], [-X, Y, Z]),
    ]);
    this.walls.geometry.dispose();
    this.walls.geometry = new THREE.BufferGeometry();
    this.walls.geometry.setAttribute('position', new THREE.BufferAttribute(v, 3));
    this.dustU.uBox.value.set(X * 0.95, 0.95, this.D * 0.95);
  }
  frame(dt, t) {
    fit(this);
    const a = this.c.a,
      S = this.c.S,
      M = S.motion,
      P = this.c.palette,
      style = S.holoStyles?.chamber || 'room';
    const w = this._w,
      h = this._h,
      asp = w / h;
    this._room(asp);
    const sp = M.speed ?? 1,
      depthAmt = 0.4 + (M.depth ?? 0.6);
    // the viewpoint: drifts, and leans in on the kick
    const E = 2.9 - a.pulse * 0.12 * depthAmt;
    const ex = Math.sin(t * 0.11 * sp) * 0.55 * depthAmt * asp * 0.5,
      ey = 0.12 + Math.cos(t * 0.083 * sp) * 0.25 * depthAmt;
    const n = 0.05,
      f = 80,
      cam = this.cam;
    cam.position.set(ex, ey, E);
    cam.quaternion.identity();
    cam.updateMatrixWorld();
    cam.projectionMatrix.makePerspective(
      ((-asp - ex) * n) / E,
      ((asp - ex) * n) / E,
      ((1 - ey) * n) / E,
      ((-1 - ey) * n) / E,
      n,
      f
    );
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.cA.set(P.c[0]);
    this.cB.set(P.c[1]);
    this.cC.set(P.c[2]);
    // walls
    this.walls.visible = style === 'room';
    this.wallU.uBg.value.set(P.bg);
    this.wallU.uTint.value.set(P.c[1]);
    this.wallU.uPulse.value = a.pulse;
    this.wallU.uA.value = 0.93;
    // grid
    this.travel += dt * sp * (0.25 + a.bass * 1.4 + a.energy * 0.3);
    const g = this.grid,
      X = asp,
      D = this.D,
      gc = this.tmp.copy(this.cC).lerp(this.cA, a.pulse * 0.4),
      ga = 0.5 + a.level * 0.3,
      gw = 1.0;
    g.begin();
    const NZ = 14,
      NX = Math.round(10 * asp),
      NY = 10,
      off = this.travel % (D / NZ);
    if (style !== 'void') {
      for (let k = 0; k <= NZ; k++) {
        // depth rings (they flow toward you with the music)
        const z = -((k * D) / NZ) + off;
        if (z > 0 || z < -D) continue;
        g.add(-X, -1, z, X, -1, z, gc, ga, gw);
        g.add(-X, 1, z, X, 1, z, gc, ga * 0.6, gw);
        g.add(-X, -1, z, -X, 1, z, gc, ga * 0.7, gw);
        g.add(X, -1, z, X, 1, z, gc, ga * 0.7, gw);
      }
      for (let i = 0; i <= NX; i++) {
        const x = -X + (i * 2 * X) / NX;
        g.add(x, -1, 0, x, -1, -D, gc, ga, gw);
        g.add(x, 1, 0, x, 1, -D, gc, ga * 0.5, gw);
        g.add(x, -1, -D, x, 1, -D, gc, ga * 0.45, gw);
      }
      for (let i = 0; i <= NY; i++) {
        const y = -1 + (i * 2) / NY;
        g.add(-X, y, 0, -X, y, -D, gc, ga * 0.6, gw);
        g.add(X, y, 0, X, y, -D, gc, ga * 0.6, gw);
        g.add(-X, y, -D, X, y, -D, gc, ga * 0.45, gw);
      }
    } else {
      for (let k = 0; k <= NZ; k++) {
        const z = -((k * D) / NZ) + off;
        if (z > 0 || z < -D) continue;
        g.add(-X, -1, z, X, -1, z, gc, ga, gw);
      }
      for (let i = 0; i <= NX; i++) {
        const x = -X + (i * 2 * X) / NX;
        g.add(x, -1, 0, x, -1, -D, gc, ga, gw);
      }
    }
    // the waveform written across the back wall
    const wv = a.wave,
      zb = -D + 0.02;
    for (let i = 0; i < 96; i++) {
      const x0 = -X * 0.8 + (i / 96) * 1.6 * X,
        x1 = -X * 0.8 + ((i + 1) / 96) * 1.6 * X,
        y0 = 0.55 + (wv[i] || 0) * 0.35,
        y1 = 0.55 + (wv[i + 1] || 0) * 0.35;
      g.add(x0, y0, zb, x1, y1, zb, this.cA, 0.8, 1.6 + a.pulse * 1.5);
    }
    // projector beam from the floor to the hologram
    const hz = -D * 0.36,
      hs = 1.15,
      hy = 0.05;
    for (const [cx, cy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      g.add(0, -1, hz + 0.25, (cx * hs) / 2, hy + (cy * hs) / 2, hz, this.cA, 0.18 + a.bass * 0.3, 1.2);
    g.end(this.r);
    // spectrum skyline: two arcs of light columns around the hologram
    for (let i = 0; i < 64; i++) {
      const side = i < 32 ? -1 : 1,
        k = i % 32,
        s = a.spectrum[k * 2] || 0,
        th = (k / 31) * Math.PI * 0.9;
      const r = 1.25 + (k % 2) * 0.1,
        x = side * (0.35 + Math.sin(th) * r * 0.9) * Math.min(1, asp * 0.75),
        z = hz - 0.2 - Math.cos(th) * r * 0.9;
      const hgt = 0.02 + s * (0.9 + a.bass * 0.4);
      this.m4.makeScale(0.07, hgt, 0.07).setPosition(x, -1, z);
      this.bars.setMatrixAt(i, this.m4);
    }
    this.bars.instanceMatrix.needsUpdate = true;
    this.barU.uC0.value.copy(this.cA);
    this.barU.uC1.value.copy(this.cC);
    // hologram
    updateCover(this, this.holoU, this.c.track?.art);
    if (a.beat && a.bass > 0.55 && a.beatCount % 8 === 0) this.glitch = 1;
    this.glitch *= Math.exp(-dt * 7);
    const hu = this.holoU;
    hu.uTime.value = t;
    hu.uBass.value = a.bass;
    hu.uHigh.value = a.high;
    hu.uPulse.value = a.pulse;
    hu.uGlitch.value = this.glitch * (M.holo ?? 0.6) * 1.5;
    hu.uScan.value = ((t * 0.35 * sp) % 1.4) - 0.2;
    hu.uC0.value.copy(this.cA);
    hu.uC1.value.copy(this.cC);
    this.holo.position.set(0, hy + Math.sin(t * 0.6) * 0.03, hz);
    this.holo.scale.setScalar(hs * (1 + a.pulse * 0.04));
    this.holo.rotation.y = Math.sin(t * 0.21 * sp) * 0.45;
    this.holo.rotation.x = Math.sin(t * 0.13) * 0.08;
    this.dustU.uTime.value = t;
    this.dustU.uCol.value.set(P.c[3]);
    this.dustU.uHigh.value = a.high;
    this.r.render(this.scene, cam);
  }
}
