import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, X } from 'lucide-react';
import type { MotionPreviewData, MotionPreviewFrame } from '../types';

// Bone segments with radius weights (in meters-like world units) for humanoid mannequin shading
const HUMANOID_LIMBS: Array<{ a: number; b: number; r: number; tint: number }> = [
  { a: 23, b: 25, r: 0.085, tint: 0.85 }, // L thigh
  { a: 25, b: 27, r: 0.068, tint: 0.78 }, // L shin
  { a: 27, b: 31, r: 0.052, tint: 0.70 }, // L foot
  { a: 24, b: 26, r: 0.085, tint: 0.92 }, // R thigh
  { a: 26, b: 28, r: 0.068, tint: 0.84 }, // R shin
  { a: 28, b: 32, r: 0.052, tint: 0.75 }, // R foot
  { a: 11, b: 13, r: 0.065, tint: 0.88 }, // L upper arm
  { a: 13, b: 15, r: 0.052, tint: 0.80 }, // L forearm
  { a: 12, b: 14, r: 0.065, tint: 0.95 }, // R upper arm
  { a: 14, b: 16, r: 0.052, tint: 0.86 }, // R forearm
];

const POSE_EDGES: Array<[number, number]> = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
  [0, 11], [0, 12]
];

export function generateSampleHumanoidWalk(): MotionPreviewData {
  const frames: MotionPreviewFrame[] = [];
  const total = 60;
  for (let i = 0; i < total; i++) {
    const t = (i / total) * Math.PI * 2;
    const pts: number[][] = Array.from({ length: 33 }, () => [0, 0, 0, 1]);
    const legSw = Math.sin(t) * 0.36;
    const armSw = -legSw * 0.85;
    const bob = Math.abs(Math.cos(t)) * 0.05;

    // Head (0)
    pts[0] = [0, 1.62 + bob, 0.04, 1];
    // Shoulders (11=L, 12=R)
    pts[11] = [-0.21, 1.38 + bob, 0, 1];
    pts[12] = [0.21, 1.38 + bob, 0, 1];
    // Elbows (13, 14) & Wrists (15, 16)
    pts[13] = [-0.26, 1.08 + bob, armSw * 0.55, 1];
    pts[14] = [0.26, 1.08 + bob, -armSw * 0.55, 1];
    pts[15] = [-0.25, 0.82 + bob + Math.max(0, armSw * 0.15), armSw * 1.1, 1];
    pts[16] = [0.25, 0.82 + bob + Math.max(0, -armSw * 0.15), -armSw * 1.1, 1];
    // Hips (23=L, 24=R)
    pts[23] = [-0.12, 0.90 + bob * 0.7, 0, 1];
    pts[24] = [0.12, 0.90 + bob * 0.7, 0, 1];
    // Knees (25, 26)
    pts[25] = [-0.13, 0.48 + bob * 0.3, legSw * 0.65, 1];
    pts[26] = [0.13, 0.48 + bob * 0.3, -legSw * 0.65, 1];
    // Ankles (27, 28) & Heels (29, 30) & Toes (31, 32)
    pts[27] = [-0.13, 0.09 + Math.max(0, Math.sin(t) * 0.08), legSw * 0.95, 1];
    pts[28] = [0.13, 0.09 + Math.max(0, -Math.sin(t) * 0.08), -legSw * 0.95, 1];
    pts[29] = [-0.13, 0.04, pts[27][2] - 0.05, 1];
    pts[30] = [0.13, 0.04, pts[28][2] - 0.05, 1];
    pts[31] = [-0.13, 0.04, pts[27][2] + 0.12, 1];
    pts[32] = [0.13, 0.04, pts[28][2] + 0.12, 1];

    frames.push({ time: i / 30, points: pts });
  }
  return {
    motionName: 'Sample_Humanoid_Walk (Preview Rig)',
    fps: 30,
    frameCount: frames.length,
    hasFwMotion: false,
    frames,
  };
}

export const MotionPreview3D: React.FC<{
  data: MotionPreviewData;
  onClose: () => void;
}> = ({ data, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 1.5>(1);
  const [renderStyle, setRenderStyle] = useState<'both' | 'character' | 'bones'>('character');
  const [yaw, setYaw] = useState(0.55);
  const [pitch, setPitch] = useState(0.18);
  const [zoom, setZoom] = useState(1.0);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setFrameIdx(0);
    setPlaying(true);
  }, [data]);

  useEffect(() => {
    if (!playing || data.frames.length <= 1) return;
    const ms = Math.max(16, Math.round(1000 / Math.max(10, (data.fps || 30) * speed)));
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % data.frames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [playing, speed, data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.frames.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#090b0e';
    ctx.fillRect(0, 0, w, h);

    const project = (px: number, py: number, pz: number): { x: number; y: number; z: number; s: number } => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const rx = px * cy - pz * sy;
      const rz = px * sy + pz * cy;
      const centeredY = py - 0.88;
      const ry = centeredY * cp - rz * sp;
      const camZ = centeredY * sp + rz * cp + 3.1 / zoom;
      const scale = (265 * zoom) / Math.max(0.5, camZ);
      return { x: w * 0.5 + rx * scale, y: h * 0.52 - ry * scale, z: camZ, s: scale };
    };

    // Floor grid + shadow plane
    ctx.strokeStyle = '#1b1f27';
    ctx.lineWidth = 1;
    for (let g = -2; g <= 2; g += 0.4) {
      const p1 = project(g, 0, -2);
      const p2 = project(g, 0, 2);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      const p3 = project(-2, 0, g);
      const p4 = project(2, 0, g);
      ctx.beginPath(); ctx.moveTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y); ctx.stroke();
    }

    const frame = data.frames[Math.min(frameIdx, data.frames.length - 1)];
    const pts = frame.points;
    if (!pts || pts.length < 29) return;

    // Ground contact shadow ellipse below pelvis center
    const hipMidX = ((pts[23]?.[0] ?? 0) + (pts[24]?.[0] ?? 0)) * 0.5;
    const hipMidZ = ((pts[23]?.[2] ?? 0) + (pts[24]?.[2] ?? 0)) * 0.5;
    const sh = project(hipMidX, 0.01, hipMidZ);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, 0.28 * sh.s, 0.12 * sh.s, 0, 0, Math.PI * 2);
    ctx.fill();

    if (renderStyle !== 'bones') {
      type DrawPrimitive = { depth: number; draw: () => void };
      const drawList: DrawPrimitive[] = [];

      // 1. Torso 3D shaded quad (shoulders 11,12 -> hips 24,23)
      const sL = project(pts[11][0], pts[11][1], pts[11][2]);
      const sR = project(pts[12][0], pts[12][1], pts[12][2]);
      const hR = project(pts[24][0], pts[24][1], pts[24][2]);
      const hL = project(pts[23][0], pts[23][1], pts[23][2]);
      drawList.push({
        depth: (sL.z + sR.z + hR.z + hL.z) * 0.25,
        draw: () => {
          const grad = ctx.createLinearGradient(sL.x, sL.y, sR.x, hR.y);
          grad.addColorStop(0, '#c8cdd6');
          grad.addColorStop(1, '#6f7785');
          ctx.fillStyle = grad;
          ctx.strokeStyle = '#e5e7eb';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sL.x, sL.y);
          ctx.lineTo(sR.x, sR.y);
          ctx.lineTo(hR.x, hR.y);
          ctx.lineTo(hL.x, hL.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        },
      });

      // 2. Shaded 3D Limb Capsules
      for (const limb of HUMANOID_LIMBS) {
        const pa = pts[limb.a], pb = pts[limb.b];
        if (!pa || !pb) continue;
        const pA = project(pa[0], pa[1], pa[2]);
        const pB = project(pb[0], pb[1], pb[2]);
        const depth = (pA.z + pB.z) * 0.5;
        const widthPx = Math.max(4, limb.r * ((pA.s + pB.s) * 0.5));
        const shade = Math.round(145 + limb.tint * 85 - Math.min(45, depth * 8));
        drawList.push({
          depth,
          draw: () => {
            ctx.lineCap = 'round';
            ctx.strokeStyle = '#1b1f26';
            ctx.lineWidth = widthPx + 3;
            ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();

            ctx.strokeStyle = `rgb(${shade}, ${shade + 2}, ${shade + 7})`;
            ctx.lineWidth = widthPx;
            ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
          },
        });
      }

      // 3. Head sphere + directional visor
      const head = pts[0];
      const pH = project(head[0], head[1], head[2]);
      const headR = Math.max(9, 0.115 * pH.s);
      const visor = project(head[0], head[1] - 0.01, head[2] + 0.08);
      drawList.push({
        depth: pH.z,
        draw: () => {
          const g = ctx.createRadialGradient(pH.x - headR * 0.3, pH.y - headR * 0.3, headR * 0.15, pH.x, pH.y, headR);
          g.addColorStop(0, '#f3f4f6');
          g.addColorStop(1, '#68707d');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pH.x, pH.y, headR, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#20242c';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Dark visor bar on front of helmet
          ctx.fillStyle = '#12151b';
          ctx.beginPath();
          ctx.arc(visor.x, visor.y, headR * 0.36, 0, Math.PI * 2);
          ctx.fill();
        },
      });

      // Painter's algorithm: farthest back -> closest front
      drawList.sort((a, b) => b.depth - a.depth);
      for (const item of drawList) item.draw();
    }

    if (renderStyle !== 'character') {
      ctx.strokeStyle = renderStyle === 'bones' ? '#e2e4e8' : 'rgba(52, 168, 83, 0.85)';
      ctx.lineWidth = 2;
      for (const [a, b] of POSE_EDGES) {
        const pa = pts[a], pb = pts[b];
        if (!pa || !pb) continue;
        const pA = project(pa[0], pa[1], pa[2]);
        const pB = project(pb[0], pb[1], pb[2]);
        ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
      }
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const pj = project(p[0], p[1], p[2]);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(pj.x, pj.y, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }, [data, frameIdx, yaw, pitch, zoom, renderStyle]);

  return (
    <div className="card" style={{ borderColor: 'var(--border-strong)' }}>
      <div className="card-title">
        <span>3D Character Preview • {data.motionName}</span>
        <button className="btn btn-sm" onClick={onClose} type="button">
          <X size={14} /> Close
        </button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
        Drag to orbit 3D character • {data.hasFwMotion ? 'Retargeted .fwmotion ready in PC Studio' : 'Real MediaPipe 3D pose on Humanoid preview rig'}
      </div>
      <canvas
        ref={canvasRef}
        width={520}
        height={340}
        style={{ width: '100%', height: 270, borderRadius: 8, border: '1px solid var(--border-subtle)', touchAction: 'none', cursor: 'grab' }}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          setYaw((v) => v + dx * 0.012);
          setPitch((v) => Math.max(-0.9, Math.min(1.0, v + dy * 0.01)));
        }}
        onPointerUp={() => { dragRef.current = null; }}
        onPointerLeave={() => { dragRef.current = null; }}
      />

      <div className="row" style={{ marginTop: 8 }}>
        <select className="select" style={{ width: 'auto', flex: 1 }} value={renderStyle} onChange={(e) => setRenderStyle(e.target.value as 'both' | 'character' | 'bones')}>
          <option value="character">3D Character Mesh</option>
          <option value="both">Character + Skeleton</option>
          <option value="bones">Skeleton Only</option>
        </select>
        <select className="select" style={{ width: 'auto' }} value={speed} onChange={(e) => setSpeed(Number(e.target.value) as 0.5 | 1 | 1.5)}>
          <option value={0.5}>0.5x Speed</option>
          <option value={1}>1x Speed</option>
          <option value={1.5}>1.5x Speed</option>
        </select>
        <button className="btn btn-sm" onClick={() => setZoom((z) => (z >= 1.4 ? 0.85 : Number((z + 0.25).toFixed(2))))} type="button">
          Zoom {zoom}x
        </button>
      </div>

      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn btn-sm btn-primary" onClick={() => setPlaying((p) => !p)} type="button">
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play'}
        </button>
        <button className="btn btn-sm" onClick={() => { setYaw(0.55); setPitch(0.18); setZoom(1.0); setFrameIdx(0); }} type="button">
          <RotateCcw size={14} /> Reset
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, data.frames.length - 1)}
          value={frameIdx}
          onChange={(e) => { setPlaying(false); setFrameIdx(Number(e.target.value)); }}
          style={{ flex: 1 }}
        />
        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
          {frameIdx + 1}/{data.frames.length}
        </span>
      </div>
    </div>
  );
};
