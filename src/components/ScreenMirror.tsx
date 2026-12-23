import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Lock, Unlock, RefreshCw } from 'lucide-react';
import type { ConnectionConfig, McpServerSnapshot, MirrorMode } from '../types';
import { sendRemoteMirrorInput, updateMirrorSettings } from '../api/mcpClient';

export const ScreenMirror: React.FC<{
  cfg: ConnectionConfig;
  snapshot: McpServerSnapshot | null;
  connected: boolean;
}> = ({ cfg, snapshot, connected }) => {
  const [mirrorOn, setMirrorOn] = useState(false);
  const [mode, setMode] = useState<MirrorMode>('SceneViewport');
  const [fps, setFps] = useState(6);
  const [resolution, setResolution] = useState<'640x360' | '960x540' | '1280x720'>('960x540');
  const [frameSrc, setFrameSrc] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [inputFeedback, setInputFeedback] = useState<string>('');
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const remoteAllowed = Boolean(snapshot && !snapshot.readOnlyMode && snapshot.mirror.remoteInputAuthorized);

  useEffect(() => {
    if (!mirrorOn || !connected) return;
    let alive = true;
    const intervalMs = Math.max(85, Math.round(1000 / fps));

    const fetchFrame = async () => {
      try {
        const [w, h] = resolution.split('x').map(Number);
        const base = cfg.serverUrl.trim().replace(/\/+$/, '');
        const headers: Record<string, string> = {};
        if (cfg.token) headers['Authorization'] = `Bearer ${cfg.token}`;
        const res = await fetch(`${base}/api/mirror/frame?mode=${mode}&w=${w}&h=${h}&t=${Date.now()}`, { headers });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (alive) setErrorMsg(data.error || `Mirror unavailable (${res.status})`);
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        if (alive) {
          setErrorMsg('');
          setFrameSrc((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        } else {
          URL.revokeObjectURL(url);
        }
      } catch (err) {
        if (alive) setErrorMsg(err instanceof Error ? err.message : 'Mirror fetch error');
      }
    };

    void fetchFrame();
    const timer = window.setInterval(fetchFrame, intervalMs);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [mirrorOn, connected, mode, fps, resolution, cfg.serverUrl, cfg.token]);

  const applySettings = async (nextMode: MirrorMode, nextFps: number, nextRes: '640x360' | '960x540' | '1280x720', active: boolean) => {
    setMode(nextMode);
    setFps(nextFps);
    setResolution(nextRes);
    setMirrorOn(active);
    if (!connected) return;
    const [width, height] = nextRes.split('x').map(Number);
    try {
      await updateMirrorSettings(cfg, { active, mode: nextMode, width, height, targetFps: nextFps });
    } catch {
      // non-fatal sync error
    }
  };

  const handleViewportTap = async (e: React.PointerEvent<HTMLImageElement>) => {
    if (!remoteAllowed) {
      setInputFeedback('Blocked: Read-Only mirror is locked. Enable "Allow Mobile Remote Input" on PC first.');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    try {
      const res = await sendRemoteMirrorInput(cfg, { kind: 'click', x: nx, y: ny });
      setInputFeedback(res.message);
    } catch (err) {
      setInputFeedback(err instanceof Error ? err.message : 'Remote input denied');
    }
  };

  return (
    <div className="card">
      <div className="card-title">
        <span className="row" style={{ gap: 6 }}>
          <Monitor size={14} /> PC Screen Mirror
        </span>
        <span className="status-pill" style={{ fontSize: 10 }}>
          {remoteAllowed ? <Unlock size={11} color="#34a853" /> : <Lock size={11} color="#d9a441" />}
          {remoteAllowed ? 'Control Unlocked (Opt-In)' : 'Read-Only Locked'}
        </span>
      </div>

      <div className="row" style={{ marginBottom: 10 }}>
        <button
          className={`btn btn-sm ${mirrorOn ? 'btn-danger' : 'btn-primary'}`}
          disabled={!connected}
          onClick={() => void applySettings(mode, fps, resolution, !mirrorOn)}
          type="button"
        >
          {mirrorOn ? 'Stop Mirror' : 'Start Live Mirror'}
        </button>

        <select
          className="select"
          style={{ width: 'auto', flex: 1, minWidth: 120 }}
          value={mode}
          onChange={(e) => void applySettings(e.target.value as MirrorMode, fps, resolution, mirrorOn)}
        >
          <option value="SceneViewport">Scene Viewport</option>
          <option value="FullEditor">Full Editor Window</option>
          <option value="GameView">Game View</option>
        </select>

        <select
          className="select"
          style={{ width: 'auto' }}
          value={resolution}
          onChange={(e) => void applySettings(mode, fps, e.target.value as '640x360' | '960x540' | '1280x720', mirrorOn)}
        >
          <option value="640x360">360p</option>
          <option value="960x540">540p</option>
          <option value="1280x720">720p</option>
        </select>

        <select
          className="select"
          style={{ width: 'auto' }}
          value={fps}
          onChange={(e) => void applySettings(mode, Number(e.target.value), resolution, mirrorOn)}
        >
          <option value={4}>4 FPS</option>
          <option value={6}>6 FPS</option>
          <option value={10}>10 FPS</option>
          <option value={15}>15 FPS</option>
        </select>
      </div>

      <div className="viewport-box" style={{ minHeight: 200 }}>
        {!connected && (
          <div style={{ color: 'var(--text-secondary)', fontSize: 12, textAlign: 'center', padding: 16 }}>
            Pair with PC FeWare MCP first to view throttled live Editor frames.
          </div>
        )}
        {connected && !mirrorOn && (
          <div style={{ color: 'var(--text-secondary)', fontSize: 12, textAlign: 'center', padding: 16 }}>
            Mirror idle. Tap <strong>Start Live Mirror</strong> to stream {mode} frames.
          </div>
        )}
        {connected && mirrorOn && errorMsg && (
          <div className="alert-box warn" style={{ margin: 12 }}>
            {errorMsg}
          </div>
        )}
        {connected && mirrorOn && frameSrc && (
          <img
            ref={imgRef}
            src={frameSrc}
            alt="FeWare PC Mirror"
            className="viewport-video"
            style={{ objectFit: 'contain', touchAction: remoteAllowed ? 'none' : 'pan-y', cursor: remoteAllowed ? 'crosshair' : 'default' }}
            onPointerDown={(e) => {
              dragStartRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={(e) => {
              if (!dragStartRef.current) return;
              const dx = e.clientX - dragStartRef.current.x;
              const dy = e.clientY - dragStartRef.current.y;
              dragStartRef.current = null;
              if (Math.hypot(dx, dy) < 8) {
                void handleViewportTap(e);
              } else if (remoteAllowed) {
                void sendRemoteMirrorInput(cfg, { kind: 'orbit', dx, dy }).then((r) => setInputFeedback(r.message)).catch(() => {});
              }
            }}
          />
        )}
      </div>

      {inputFeedback && (
        <div className="alert-box" style={{ marginTop: 8, fontSize: 11.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{inputFeedback}</span>
          <RefreshCw size={12} style={{ opacity: 0.5 }} />
        </div>
      )}
    </div>
  );
};
