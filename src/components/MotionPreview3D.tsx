import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, X } from 'lucide-react';
import type { MotionPreviewData } from '../types';

// MediaPipe 33-landmark humanoid bone pairs
const POSE_EDGES: Array<[number, number]> = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
  [0, 11], [0, 12]
];

export const MotionPreview3D: React.FC<{
  data: MotionPreviewData;
  onClose: () => void;
}> = ({ data, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [yaw, setYaw] = useState(0.45);
  const [pitch, setPitch] = useState(0.2);
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!playing || data.frames.length <= 1) return;
    const ms = Math.max(20, Math.round(1000 / Math.max(10, data.fps || 30)));
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % data.frames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [playing, data]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || data.frames.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#090a0c';
    ctx.fillRect(0, 0, w, h);

    // Draw subtle ground grid
    ctx.strokeStyle = '#20242d';
    ctx.lineWidth = 1;
    const project = (px: number, py: number, pz: number): [number, number] => {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const rx = px * cy - pz * sy;
      const rz = px * sy + pz * cy;
      const ry = py * cp - rz * sp;
      const rz2 = py * sp + rz * cp + 3.2;
      const scale = 210 / Math.max(0.6, rz2);
      return [w / 2 + rx * scale, h * 0.78 - ry * scale];
    };

    for (let g = -2; g <= 2; g += 0.5) {
      const [x1, y1] = project(g, 0, -2);
      const [x2, y2] = project(g, 0, 2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const [x3, y3] = project(-2, 0, g);
      const [x4, y4] = project(2, 0, g);
      ctx.beginPath();
      ctx.moveTo(x3, y3);
      ctx.lineTo(x4, y4);
      ctx.stroke();
    }

    const frame = data.frames[Math.min(frameIdx, data.frames.length - 1)];
    const pts = frame.points;
    ctx.strokeStyle = '#e2e4e8';
    ctx.lineWidth = 2.4;
    for (const [a, b] of POSE_EDGES) {
      const pa = pts[a];
      const pb = pts[b];
      if (!pa || !pb) continue;
      const [sx, sy] = project(pa[0], pa[1], pa[2]);
      const [ex, ey] = project(pb[0], pb[1], pb[2]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const [sx, sy] = project(p[0], p[1], p[2]);
      ctx.fillStyle = (p[3] ?? 1) > 0.5 ? '#ffffff' : '#717887';
      ctx.beginPath();
      ctx.arc(sx, sy, i === 0 ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [data, frameIdx, yaw, pitch]);

  return (
    <div className="card" style={{ borderColor: 'var(--border-strong)' }}>
      <div className="card-title">
        <span>3D Motion Preview • {data.motionName}</span>
        <button className="btn btn-sm" onClick={onClose} type="button">
          <X size={14} /> Close
        </button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
        Drag canvas to orbit skeleton • {data.hasFwMotion ? '.fwmotion ready in PC Studio' : 'Pose preview (bind rigged actor on PC for .fwmotion)'}
      </div>
      <canvas
        ref={canvasRef}
        width={480}
        height={300}
        style={{ width: '100%', height: 240, borderRadius: 8, border: '1px solid var(--border-subtle)', touchAction: 'none', cursor: 'grab' }}
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          setYaw((v) => v + dx * 0.012);
          setPitch((v) => Math.max(-1.1, Math.min(1.1, v + dy * 0.012)));
        }}
        onPointerUp={() => { dragRef.current = null; }}
        onPointerLeave={() => { dragRef.current = null; }}
      />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn btn-sm btn-primary" onClick={() => setPlaying((p) => !p)} type="button">
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Play'}
        </button>
        <button className="btn btn-sm" onClick={() => { setYaw(0.45); setPitch(0.2); setFrameIdx(0); }} type="button">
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
