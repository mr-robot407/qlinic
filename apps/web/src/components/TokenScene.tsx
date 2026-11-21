import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

/** Hero moment: a small stack of paper token slips (27 on top, 28 and 29 behind) that tilts toward the pointer. */

const W = 2.4;
const H = 3.4;
const PX = 1024; // texture width; height follows the slip's aspect
const PAPER = '#f6efe1';
const INK = '#2a241c';
const MUTED = '#7a6f60';
const EMBER = '#c2410c';

async function fontsReady() {
  await Promise.all([
    document.fonts.load('500 300px "Geist Mono"'),
    document.fonts.load('400 40px "Instrument Sans"'),
  ]).catch(() => {});
}

function drawSlip(no: number, top: boolean): HTMLCanvasElement {
  const w = PX;
  const h = Math.round((PX * H) / W);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const pad = 72;
  const ui = (size: number, weight = 400) => `${weight} ${size}px "Instrument Sans", sans-serif`;
  const mono = (size: number) => `500 ${size}px "Geist Mono", ui-monospace, monospace`;

  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);

  g.fillStyle = MUTED;
  g.font = ui(40);
  g.textBaseline = 'top';
  g.fillText('Morning session', pad, pad);
  g.textAlign = 'right';
  g.fillText('Room 2', w - pad, pad);
  g.textAlign = 'left';

  g.fillText('Your token', pad, pad + 120);
  g.fillStyle = INK;
  g.font = mono(380);
  g.fillText(String(no), pad - 16, pad + 170);

  // Perforation with punched notches
  const perfY = Math.round(h * 0.56);
  g.strokeStyle = 'rgba(42, 36, 28, 0.28)';
  g.lineWidth = 4;
  g.setLineDash([16, 16]);
  g.beginPath();
  g.moveTo(0, perfY);
  g.lineTo(w, perfY);
  g.stroke();
  g.setLineDash([]);
  g.globalCompositeOperation = 'destination-out';
  for (const x of [0, w]) {
    g.beginPath();
    g.arc(x, perfY, 36, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  if (top) {
    const rows: [string, string][] = [
      ['Now serving', '18'],
      ['Ahead of you', '8'],
      ['Expected around', '11:40'],
      ['Leave home by', '11:25'],
    ];
    rows.forEach(([label, value], i) => {
      const x = pad + (i % 2) * ((w - pad * 2) / 2 + 24);
      const y = perfY + 72 + Math.floor(i / 2) * 176;
      g.fillStyle = MUTED;
      g.font = ui(40);
      g.fillText(label, x, y);
      g.fillStyle = INK;
      g.font = mono(64);
      g.fillText(value, x, y + 56);
    });
    const barY = h - pad - 12;
    g.fillStyle = 'rgba(42, 36, 28, 0.14)';
    g.beginPath();
    g.roundRect(pad, barY, w - pad * 2, 12, 6);
    g.fill();
    g.fillStyle = EMBER;
    g.beginPath();
    g.roundRect(pad, barY, (w - pad * 2) * 0.58, 12, 6);
    g.fill();
  }
  return c;
}

/** A plane with a gentle paper curl along its height. */
function useCurledPlane() {
  return useMemo(() => {
    const geo = new THREE.PlaneGeometry(W, H, 1, 24);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / (H / 2); // -1..1
      pos.setZ(i, 0.08 * y * y - 0.04 * y);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
}

function Slip({ no, top, position, rotation }: { no: number; top: boolean; position: [number, number, number]; rotation: number }) {
  const geo = useCurledPlane();
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(null);
  const { gl, invalidate } = useThree();

  useEffect(() => {
    let alive = true;
    void fontsReady().then(() => {
      if (!alive) return;
      const t = new THREE.CanvasTexture(drawSlip(no, top));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = gl.capabilities.getMaxAnisotropy();
      setTex(t);
      invalidate();
    });
    return () => {
      alive = false;
    };
  }, [no, top, gl, invalidate]);
  useEffect(() => () => tex?.dispose(), [tex]);

  if (!tex) return null;
  return (
    <mesh geometry={geo} position={position} rotation={[0, 0, rotation]} castShadow>
      <meshStandardMaterial map={tex} roughness={0.92} metalness={0} alphaTest={0.5} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Stack() {
  const group = useRef<THREE.Group>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const entered = useRef(0);
  const { invalidate } = useThree();

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
      invalidate();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [invalidate]);

  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    entered.current = THREE.MathUtils.damp(entered.current, 1, 4, delta);
    const tx = 0.18 * pointer.current.y - 0.08;
    const ty = 0.28 * pointer.current.x - 0.18;
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, tx, 5, delta);
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, ty, 5, delta);
    g.position.y = (1 - entered.current) * -0.4;
    const settled = Math.abs(g.rotation.x - tx) < 1e-4 && Math.abs(g.rotation.y - ty) < 1e-4 && entered.current > 0.999;
    if (!settled) state.invalidate();
  });

  return (
    <group ref={group}>
      <Slip no={29} top={false} position={[0.22, -0.18, -0.16]} rotation={-0.07} />
      <Slip no={28} top={false} position={[0.11, -0.09, -0.08]} rotation={-0.045} />
      <Slip no={27} top position={[0, 0, 0]} rotation={-0.02} />
    </group>
  );
}

export default function TokenScene() {
  return (
    <Canvas
      className="token-scene"
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 0, 8], fov: 30 }}
      gl={{ antialias: true, alpha: true }}
      aria-hidden
    >
      <ambientLight intensity={1.6} />
      <directionalLight
        position={[2.5, 3.5, 5]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-3}
        shadow-camera-right={3}
        shadow-camera-top={3}
        shadow-camera-bottom={-3}
      />
      <Stack />
      <mesh position={[0, 0, -0.45]} receiveShadow>
        <planeGeometry args={[12, 12]} />
        <shadowMaterial transparent opacity={0.22} />
      </mesh>
    </Canvas>
  );
}
