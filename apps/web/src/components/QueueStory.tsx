import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import benchUrl from '../assets/story/painted_wooden_bench.glb?url';
import chairUrl from '../assets/story/plastic_monobloc_chair_01.glb?url';
import clockUrl from '../assets/story/wall_clock.glb?url';
import deskUrl from '../assets/story/metal_office_desk.glb?url';
import fanUrl from '../assets/story/ceiling_fan.glb?url';
import boxUrl from '../assets/story/medical_box.glb?url';
import plantUrl from '../assets/story/potted_plant_02.glb?url';
import wheelchairUrl from '../assets/story/wheelchair_01.glb?url';

/**
 * "Before / Now", driven by scroll through the section (progress 0 → 1). A small Srinagar clinic waiting room
 * built from CC0 Poly Haven models (see src/assets/story/README.md). Paper tokens stand in for waiting patients.
 *   0.00–0.42  Before: a token on every seat, the clock runs, the fan turns, the counter is stuck on 18
 *   0.42–0.56  The tokens lift off the seats and fold into the QR poster; the light warms
 *   0.56–0.74  A phone scans the poster and shows token 27
 *   0.74–0.90  The room is calm, the counter moves 24 → 26, the alert arrives on the phone
 *   0.90–1.00  The counter flips to 27 and the Room 2 door opens
 * Units are metres.
 */

const PAPER = '#f6efe1';
const INK = '#2a241c';
const MUTED = '#7a6f60';
const EMBER = '#c2410c';
const TV_BG = '#0b0a09';
const TV_FG = '#f6d58a';
const PLASTER = '#e9e4d8';
const DADO = '#c3cbb9';
const FLOOR = '#cbc3b4';
const DOOR = '#5e4632';

// ---------- keyframes
type Keys<V extends readonly number[]> = readonly (readonly [number, V])[];
type V3 = readonly [number, number, number];
type V6 = readonly [number, number, number, number, number, number];
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ramp = (a: number, b: number, p: number) => smooth(clamp01((p - a) / (b - a)));

function track<V extends readonly number[]>(keys: Keys<V>, p: number): V {
  const first = keys[0]!;
  if (p <= first[0]) return first[1];
  for (let i = 1; i < keys.length; i++) {
    const [p1, v1] = keys[i]!;
    if (p <= p1) {
      const [p0, v0] = keys[i - 1]!;
      const t = smooth((p - p0) / (p1 - p0));
      return v0.map((v, j) => v + (v1[j]! - v) * t) as unknown as V;
    }
  }
  return keys[keys.length - 1]![1];
}

/** Camera position and look-at target. */
const CAMERA: Keys<V6> = [
  [0.0, [1.4, 1.75, 4.6, -0.7, 1.15, -2.0]],
  [0.4, [-0.3, 1.45, 2.0, -1.4, 0.6, -2.0]],
  [0.52, [0.7, 1.6, 2.6, 1.6, 1.3, -2.3]],
  [0.62, [2.35, 1.5, -0.55, 2.55, 1.45, -2.45]],
  [0.74, [2.35, 1.5, -0.55, 2.55, 1.45, -2.45]],
  [0.86, [0.7, 1.7, 3.8, -0.4, 1.35, -2.2]],
  [1.0, [0.9, 1.6, 2.5, 1.55, 1.15, -2.45]],
];
const PHONE: Keys<V3> = [
  [0.58, [2.4, 1.05, -1.1]],
  [0.65, [2.5, 1.43, -1.85]],
  [0.74, [2.5, 1.43, -1.85]],
  [0.86, [1.05, 1.36, 2.85]],
];
const COUNTER: readonly [number, number][] = [
  [0.56, 18],
  [0.78, 24],
  [0.84, 25],
  [0.92, 26],
  [Infinity, 27],
];

// ---------- layout
const BACK = -2.5;
const LEFT = -3;
const POSTER: V3 = [2.6, 1.45, BACK + 0.02];
const CHAIRS: V3[] = [-2.55, -1.93, -1.31, -0.69, -0.07].map((x) => [x, 0, BACK + 0.38] as const);
const BENCH: V3 = [LEFT + 0.32, 0, -0.4];
/** Where each waiting token lies: five chair seats and two places on the bench. */
const SEATS: V3[] = [
  ...CHAIRS.map(([x, , z]) => [x, 0.455, z + 0.04] as const),
  [BENCH[0] + 0.02, 0.46, BENCH[2] - 0.25],
  [BENCH[0] + 0.02, 0.46, BENCH[2] + 0.25],
];

// ---------- textures
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.textBaseline = 'top';
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const ui = (size: number, weight = 400) => `${weight} ${size}px "Instrument Sans", sans-serif`;
const mono = (size: number) => `500 ${size}px "Geist Mono", ui-monospace, monospace`;

function drawQr(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const n = 21;
  const cell = size / n;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = INK;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const finder = (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
      if (!finder && rand() > 0.52) g.fillRect(x + c * cell, y + r * cell, cell, cell);
    }
  }
  const finders: [number, number][] = [[0, 0], [0, n - 7], [n - 7, 0]];
  for (const [fr, fc] of finders) {
    const fx = x + fc * cell;
    const fy = y + fr * cell;
    g.fillRect(fx, fy, cell * 7, cell * 7);
    g.clearRect(fx + cell, fy + cell, cell * 5, cell * 5);
    g.fillRect(fx + cell * 2, fy + cell * 2, cell * 3, cell * 3);
  }
}

function makeTextures() {
  const counter = (no: number) =>
    canvasTexture(512, 288, (g) => {
      g.fillStyle = TV_BG;
      g.fillRect(0, 0, 512, 288);
      g.fillStyle = 'rgba(246, 213, 138, 0.6)';
      g.font = ui(30);
      g.fillText('Now serving', 36, 32);
      g.fillStyle = TV_FG;
      g.font = mono(168);
      g.fillText(String(no), 30, 84);
    });

  const poster = canvasTexture(512, 704, (g) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, 512, 704);
    g.fillStyle = INK;
    g.font = ui(46, 500);
    g.fillText('Book your token', 40, 40);
    g.fillStyle = MUTED;
    g.font = ui(26);
    g.fillText('Wait at home, not on the bench', 40, 104);
    g.fillStyle = '#ffffff';
    g.fillRect(56, 168, 400, 400);
    drawQr(g, 76, 188, 360);
    g.fillStyle = MUTED;
    g.font = ui(26);
    g.fillText('Scan with your phone camera', 40, 612);
  });

  const sign = canvasTexture(256, 96, (g) => {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, 256, 96);
    g.fillStyle = INK;
    g.font = ui(44, 500);
    g.fillText('Room 2', 40, 22);
  });

  const slip = (no: number) =>
    canvasTexture(256, 360, (g) => {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, 256, 360);
      g.fillStyle = MUTED;
      g.font = ui(22);
      g.fillText('Token', 24, 24);
      g.fillStyle = INK;
      g.font = mono(150);
      g.fillText(String(no), 16, 60);
      g.strokeStyle = 'rgba(42, 36, 28, 0.3)';
      g.setLineDash([10, 10]);
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 250);
      g.lineTo(256, 250);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = MUTED;
      g.font = ui(20);
      g.fillText('Morning session', 24, 280);
    });

  const screen = (kind: 'scan' | 'token' | 'alert') =>
    canvasTexture(256, 512, (g) => {
      if (kind === 'scan') {
        g.fillStyle = '#1c1a18';
        g.fillRect(0, 0, 256, 512);
        g.fillStyle = PAPER;
        g.fillRect(48, 136, 160, 160);
        drawQr(g, 56, 144, 144);
        g.strokeStyle = PAPER;
        g.lineWidth = 6;
        const corners: [number, number, number, number][] = [[28, 116, 1, 1], [228, 116, -1, 1], [28, 316, 1, -1], [228, 316, -1, -1]];
        for (const [x, y, dx, dy] of corners) {
          g.beginPath();
          g.moveTo(x, y + dy * 32);
          g.lineTo(x, y);
          g.lineTo(x + dx * 32, y);
          g.stroke();
        }
        g.fillStyle = 'rgba(246, 239, 225, 0.8)';
        g.font = ui(22);
        g.fillText('Point at the QR poster', 26, 360);
        return;
      }
      g.fillStyle = PAPER;
      g.fillRect(0, 0, 256, 512);
      let y = 40;
      if (kind === 'alert') {
        g.fillStyle = INK;
        g.beginPath();
        g.roundRect(14, 14, 228, 76, 14);
        g.fill();
        g.fillStyle = EMBER;
        g.beginPath();
        g.arc(38, 52, 7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = PAPER;
        g.font = ui(22, 500);
        g.fillText('Time to leave', 56, 28);
        g.fillStyle = 'rgba(246, 239, 225, 0.7)';
        g.font = ui(19);
        g.fillText('3 patients ahead of 27', 56, 56);
        y = 120;
      }
      g.fillStyle = MUTED;
      g.font = ui(22);
      g.fillText('Your token', 24, y);
      g.fillStyle = INK;
      g.font = mono(150);
      g.fillText('27', 16, y + 30);
      g.fillStyle = MUTED;
      g.font = ui(21);
      g.fillText(kind === 'alert' ? '3 ahead · leave now' : '8 ahead', 24, y + 200);
      g.fillText(kind === 'alert' ? 'Expected 11:40' : 'Leave home by 11:25', 24, y + 230);
      g.fillStyle = 'rgba(42, 36, 28, 0.14)';
      g.beginPath();
      g.roundRect(24, y + 280, 208, 8, 4);
      g.fill();
      g.fillStyle = EMBER;
      g.beginPath();
      g.roundRect(24, y + 280, 208 * (kind === 'alert' ? 0.86 : 0.58), 8, 4);
      g.fill();
    });

  return {
    counters: new Map(COUNTER.map(([, n]) => [n, counter(n)])),
    poster,
    sign,
    slips: SEATS.map((_, i) => slip(19 + i)),
    screens: { scan: screen('scan'), token: screen('token'), alert: screen('alert') },
  };
}
type Textures = ReturnType<typeof makeTextures>;

function useTextures() {
  const [tex, setTex] = useState<Textures | null>(null);
  useEffect(() => {
    let alive = true;
    let made: Textures | null = null;
    void Promise.all([document.fonts.load('500 150px "Geist Mono"'), document.fonts.load('400 24px "Instrument Sans"'), document.fonts.load('500 24px "Instrument Sans"')])
      .catch(() => {})
      .then(() => {
        if (!alive) return;
        made = makeTextures();
        setTex(made);
      });
    return () => {
      alive = false;
      if (made) {
        made.counters.forEach((t) => t.dispose());
        [made.poster, made.sign, ...made.slips, ...Object.values(made.screens)].forEach((t) => t.dispose());
      }
    };
  }, []);
  return tex;
}

// ---------- materials and geometry for the room shell
const mat = (color: string, roughness = 0.92) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
const M = { plaster: mat(PLASTER), dado: mat(DADO), floor: mat(FLOOR, 0.55), door: mat(DOOR, 0.7), frame: mat('#d9d1c2', 0.8), bezel: mat('#1a1918', 0.5), phone: mat('#1c1a18', 0.4) };
const G = { box: new THREE.BoxGeometry(1, 1, 1), plane: new THREE.PlaneGeometry(1, 1), slip: new THREE.PlaneGeometry(0.16, 0.225), ring: new THREE.RingGeometry(0.05, 0.062, 40) };

function useModels() {
  const gltfs = useLoader(GLTFLoader, [chairUrl, benchUrl, deskUrl, clockUrl, fanUrl, boxUrl, plantUrl, wheelchairUrl], (loader) => {
    loader.setMeshoptDecoder(MeshoptDecoder);
  });
  return useMemo(() => {
    for (const g of gltfs) {
      g.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
    }
    const [chair, bench, desk, clock, fan, box, plant, wheelchair] = gltfs.map((g) => g.scene);
    return { chair: chair!, bench: bench!, desk: desk!, clock: clock!, fan: fan!, box: box!, plant: plant!, wheelchair: wheelchair! };
  }, [gltfs]);
}

/** Pivots the clock hands around the face centre so they turn correctly whatever the model's own origins are. */
function useClockHands(clock: THREE.Object3D) {
  return useMemo(() => {
    const hands: { hour?: THREE.Group; minute?: THREE.Group } = {};
    const found: [THREE.Object3D, 'hour' | 'minute'][] = [];
    clock.traverse((o) => {
      const n = o.name.toLowerCase();
      if (!(o as THREE.Mesh).isMesh) return;
      if (n.includes('hour')) found.push([o, 'hour']);
      else if (n.includes('minute')) found.push([o, 'minute']);
    });
    for (const [mesh, kind] of found) {
      const pivot = new THREE.Group();
      clock.add(pivot);
      pivot.attach(mesh);
      hands[kind] = pivot;
    }
    return hands;
  }, [clock]);
}

function Room({ tex, progress }: { tex: Textures; progress: MutableRefObject<number> }) {
  const models = useModels();
  const hands = useClockHands(models.clock);
  const { camera, gl, scene } = useThree();
  const shown = useRef(progress.current);
  const look = useMemo(() => new THREE.Vector3(), []);
  const chairs = useMemo(() => CHAIRS.map(() => models.chair.clone()), [models.chair]);
  const colors = useMemo(() => ({ cool: new THREE.Color('#dfe6ea'), warm: new THREE.Color('#ffe2bd') }), []);
  const from = useMemo(() => new THREE.Vector3(), []);
  const to = useMemo(() => new THREE.Vector3(POSTER[0], POSTER[1] + 0.05, POSTER[2] + 0.02), []);
  const r = {
    sun: useRef<THREE.DirectionalLight>(null),
    fill: useRef<THREE.HemisphereLight>(null),
    counter: useRef<THREE.MeshBasicMaterial>(null),
    door: useRef<THREE.Group>(null),
    phone: useRef<THREE.Group>(null),
    screen: useRef<THREE.MeshBasicMaterial>(null),
    ring: useRef<THREE.Mesh>(null),
    ringMat: useRef<THREE.MeshBasicMaterial>(null),
  };
  const slips = useRef<(THREE.Mesh | null)[]>([]);

  // Soft studio reflections without downloading an HDRI.
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.45;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  useFrame((state, delta) => {
    shown.current = THREE.MathUtils.damp(shown.current, progress.current, 7, delta);
    if (Math.abs(shown.current - progress.current) > 1e-4) state.invalidate();
    const p = shown.current;

    const [cx, cy, cz, lx, ly, lz] = track(CAMERA, p);
    camera.position.set(cx, cy, cz);
    camera.lookAt(look.set(lx, ly, lz));

    const warm = ramp(0.4, 0.56, p);
    if (r.sun.current) {
      r.sun.current.color.lerpColors(colors.cool, colors.warm, warm);
      r.sun.current.intensity = 1.6 + 1.2 * warm;
    }
    if (r.fill.current) r.fill.current.intensity = 0.55 + 0.15 * warm;

    const no = (COUNTER.find(([until]) => p < until) ?? [0, 27])[1];
    const counterMap = tex.counters.get(no)!;
    if (r.counter.current && r.counter.current.map !== counterMap) {
      r.counter.current.map = counterMap;
      r.counter.current.needsUpdate = true;
    }

    const hours = 9 + 3 * ramp(0, 0.42, p);
    hands.hour?.rotation.set(0, 0, (-hours / 12) * Math.PI * 2);
    hands.minute?.rotation.set(0, 0, -hours * Math.PI * 2);
    models.fan.rotation.y = p * 36;
    r.door.current?.rotation.set(0, -1.2 * ramp(0.93, 0.99, p), 0);

    // Tokens leave the seats in a short stagger, arc up and fold into the QR poster.
    slips.current.forEach((m, i) => {
      if (!m) return;
      const seat = SEATS[i]!;
      const t = ramp(0.42 + i * 0.012, 0.52 + i * 0.012, p);
      from.set(seat[0], seat[1], seat[2]);
      m.position.lerpVectors(from, to, t);
      m.position.y += Math.sin(t * Math.PI) * 0.6;
      m.rotation.set(-Math.PI / 2 + (Math.PI / 2) * t, 0, (1 - t) * (0.3 - i * 0.09));
      m.scale.setScalar(1 - 0.85 * t);
      m.visible = t < 0.98;
    });

    if (r.phone.current) {
      r.phone.current.visible = p > 0.58;
      const [px, py, pz] = track(PHONE, p);
      r.phone.current.position.set(px, py, pz);
      r.phone.current.lookAt(camera.position);
    }
    if (r.screen.current) {
      const s = p < 0.68 ? tex.screens.scan : p < 0.8 ? tex.screens.token : tex.screens.alert;
      if (r.screen.current.map !== s) {
        r.screen.current.map = s;
        r.screen.current.needsUpdate = true;
      }
    }
    if (r.ring.current && r.ringMat.current) {
      const on = p > 0.8 && p < 0.87;
      const t = ((p - 0.8) / 0.035) % 1;
      r.ring.current.visible = on;
      r.ring.current.scale.setScalar(1 + 1.6 * t);
      r.ringMat.current.opacity = 1 - t;
    }
  });

  return (
    <>
      <hemisphereLight ref={r.fill} args={['#fff8ee', '#b9ae9c', 0.55]} />
      <directionalLight
        ref={r.sun}
        position={[3.5, 5.5, 4]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={16}
      />

      {/* Shell: floor, back and left walls with a painted dado band and rail, ceiling */}
      <mesh geometry={G.box} material={M.floor} position={[0, -0.05, 0]} scale={[6.2, 0.1, 5.2]} receiveShadow />
      <mesh geometry={G.box} material={M.plaster} position={[0, 1.5, BACK - 0.05]} scale={[6.2, 3, 0.1]} receiveShadow />
      <mesh geometry={G.box} material={M.dado} position={[0, 0.55, BACK + 0.001]} scale={[6.2, 1.1, 0.002]} receiveShadow />
      <mesh geometry={G.box} material={M.plaster} position={[LEFT - 0.05, 1.5, 0]} scale={[0.1, 3, 5.2]} receiveShadow />
      <mesh geometry={G.box} material={M.dado} position={[LEFT + 0.001, 0.55, 0]} scale={[0.002, 1.1, 5.2]} receiveShadow />
      <mesh geometry={G.box} material={M.frame} position={[0, 1.105, BACK + 0.01]} scale={[6.2, 0.02, 0.02]} />
      <mesh geometry={G.box} material={M.plaster} position={[0, 3.05, 0]} scale={[6.2, 0.1, 5.2]} />

      {/* Seating */}
      {chairs.map((c, i) => <primitive key={i} object={c} position={CHAIRS[i]} />)}
      <primitive object={models.bench} position={BENCH} rotation={[0, Math.PI / 2, 0]} />

      {/* Reception desk facing the room, first-aid box on it, and the rest of the room */}
      <primitive object={models.desk} position={[1.9, 0, 1.0]} rotation={[0, -Math.PI / 2, 0]} />
      <primitive object={models.box} position={[1.85, 0.79, 1.3]} rotation={[0, 0.3, 0]} />
      <primitive object={models.plant} position={[LEFT + 0.45, 0, 1.75]} />
      <primitive object={models.wheelchair} position={[0.85, 0, BACK + 0.55]} rotation={[0, -0.5, 0]} />
      <primitive object={models.fan} position={[-1, 3.0, -0.6]} />
      <primitive object={models.clock} position={[-1.3, 2.35, BACK]} />

      {/* Now-serving display */}
      <group position={[-1.3, 1.62, BACK + 0.03]}>
        <mesh geometry={G.box} material={M.bezel} scale={[0.78, 0.46, 0.04]} castShadow />
        <mesh geometry={G.plane} position={[0, 0, 0.021]} scale={[0.72, 0.405, 1]}>
          <meshBasicMaterial ref={r.counter} map={tex.counters.get(18)} toneMapped={false} />
        </mesh>
      </group>

      {/* Door to Room 2 with its frame and sign */}
      <mesh geometry={G.box} material={M.frame} position={[1.05, 1.06, BACK + 0.03]} scale={[0.06, 2.12, 0.06]} />
      <mesh geometry={G.box} material={M.frame} position={[2.01, 1.06, BACK + 0.03]} scale={[0.06, 2.12, 0.06]} />
      <mesh geometry={G.box} material={M.frame} position={[1.53, 2.15, BACK + 0.03]} scale={[1.02, 0.06, 0.06]} />
      <group ref={r.door} position={[1.08, 0, BACK + 0.03]}>
        <mesh geometry={G.box} material={M.door} position={[0.45, 1.04, 0]} scale={[0.9, 2.08, 0.04]} castShadow />
      </group>
      <mesh geometry={G.plane} position={[1.53, 2.36, BACK + 0.012]} scale={[0.42, 0.16, 1]}>
        <meshStandardMaterial map={tex.sign} roughness={0.9} />
      </mesh>

      {/* QR poster in a thin frame */}
      <mesh geometry={G.box} material={M.frame} position={[POSTER[0], POSTER[1], BACK + 0.012]} scale={[0.66, 0.88, 0.02]} castShadow />
      <mesh geometry={G.plane} position={[POSTER[0], POSTER[1], BACK + 0.023]} scale={[0.6, 0.825, 1]}>
        <meshStandardMaterial map={tex.poster} roughness={0.9} />
      </mesh>

      {/* Paper tokens on the seats */}
      {SEATS.map((s, i) => (
        <mesh
          key={i}
          ref={(m) => {
            slips.current[i] = m;
          }}
          geometry={G.slip}
          position={s}
          rotation={[-Math.PI / 2, 0, 0.3 - i * 0.09]}
          castShadow
        >
          <meshStandardMaterial map={tex.slips[i]} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      ))}

      {/* Phone: faces the camera; scans the poster, shows the token, then the alert */}
      <group ref={r.phone} visible={false}>
        <mesh geometry={G.box} material={M.phone} scale={[0.075, 0.155, 0.009]} castShadow />
        <mesh geometry={G.plane} position={[0, 0, 0.0048]} scale={[0.068, 0.142, 1]}>
          <meshBasicMaterial ref={r.screen} map={tex.screens.scan} toneMapped={false} />
        </mesh>
        <mesh ref={r.ring} geometry={G.ring} position={[0, 0.1, 0.006]} visible={false}>
          <meshBasicMaterial ref={r.ringMat} color={EMBER} transparent toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

/** Hands R3F's invalidate to the scroll handler outside the canvas. */
function Bridge({ onReady }: { onReady: (invalidate: () => void) => void }) {
  const { invalidate } = useThree();
  useEffect(() => onReady(() => invalidate()), [invalidate, onReady]);
  return null;
}

const CAPTIONS = [
  { tag: 'Before', text: 'Every seat taken, the counter barely moves' },
  { tag: 'Now', text: 'Book from the QR, arrive when it’s your turn' },
];

export default function QueueStory() {
  const trackEl = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const invalidate = useRef<() => void>(() => {});
  const [beat, setBeat] = useState(0);
  const [near, setNear] = useState(false);
  const tex = useTextures();
  const onReady = useMemo(() => (fn: () => void) => { invalidate.current = fn; }, []);

  useEffect(() => {
    const el = trackEl.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const span = rect.height - window.innerHeight;
      progress.current = clamp01(span > 0 ? -rect.top / span : 0);
      setBeat(progress.current < 0.5 ? 0 : 1);
      invalidate.current();
    };
    // Models download only once the section is close; scroll is tracked only while it's on screen.
    const preload = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) setNear(true);
    }, { rootMargin: '600px 0px' });
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        update();
      } else {
        window.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
      }
    });
    preload.observe(el);
    io.observe(el);
    return () => {
      preload.disconnect();
      io.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div className="story-track" ref={trackEl}>
      <div className="story-stage">
        {near && (
          <Canvas className="story-canvas" frameloop="demand" shadows="soft" dpr={[1, 1.75]} camera={{ position: [1.4, 1.75, 4.6], fov: 42, near: 0.05, far: 40 }} gl={{ antialias: true }} aria-hidden>
            <color attach="background" args={[PLASTER]} />
            <Bridge onReady={onReady} />
            <Suspense fallback={null}>{tex && <Room tex={tex} progress={progress} />}</Suspense>
          </Canvas>
        )}
        <ol className="story-captions">
          {CAPTIONS.map((c, i) => (
            <li key={c.tag} className={beat === i ? 'on' : ''} aria-current={beat === i ? 'step' : undefined}>
              <b>{c.tag}</b>
              <p>{c.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
