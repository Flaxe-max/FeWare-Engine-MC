import React, { useEffect, useRef, useState } from 'react';
import {
  Camera, Video, Square, Pause, Play, RefreshCw, FlipHorizontal,
  Grid3X3, User, Upload, Trash2, Sun, Eye, Sparkles
} from 'lucide-react';
import type { ConnectionConfig, MocapClipRecord, MotionPreviewData } from '../types';
import { deleteClip, listClips, saveClip } from '../storage/mocapDb';
import { fetchMocapLibrary, fetchMotionPreview, uploadMocapVideo } from '../api/mcpClient';
import { generateSampleHumanoidWalk, MotionPreview3D } from './MotionPreview3D';

type PreviewFilterId = 'clean' | 'mono' | 'contrast' | 'film' | 'lowlight' | 'silhouette';

const FILTERS: Record<PreviewFilterId, { label: string; css: string }> = {
  clean: { label: 'Clean', css: 'none' },
  mono: { label: 'Monochrome', css: 'grayscale(100%) contrast(1.08)' },
  contrast: { label: 'FeWare Contrast', css: 'grayscale(100%) contrast(1.35) brightness(1.05)' },
  film: { label: 'Film', css: 'sepia(22%) contrast(1.12) brightness(0.95)' },
  lowlight: { label: 'Low Light', css: 'brightness(1.35) contrast(1.18)' },
  silhouette: { label: 'Silhouette', css: 'grayscale(100%) contrast(2.2) brightness(0.88)' },
};

export const MocapTab: React.FC<{
  cfg: ConnectionConfig;
  connected: boolean;
}> = ({ cfg, connected }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const [cameraError, setCameraError] = useState('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [resMode, setResMode] = useState<'720p' | '1080p'>('720p');
  const [fpsMode, setFpsMode] = useState<30 | 60>(30);
  const [mirrorView, setMirrorView] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [filterId, setFilterId] = useState<PreviewFilterId>('clean');
  const [countdownSec, setCountdownSec] = useState<0 | 3 | 5>(0);
  const [countdownLeft, setCountdownLeft] = useState(0);

  const [recording, setRecording] = useState(false);
  const [recPaused, setRecPaused] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [exposureRange, setExposureRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [exposureVal, setExposureVal] = useState(0);

  const [clips, setClips] = useState<MocapClipRecord[]>([]);
  const [pcMotions, setPcMotions] = useState<Array<{ name: string; path: string; sizeBytes: number }>>([]);
  const [selectedPlaybackUrl, setSelectedPlaybackUrl] = useState<{ id: string; url: string; kind: 'video' | 'snapshot' } | null>(null);
  const [uploadPct, setUploadPct] = useState<Record<string, number>>({});
  const [preview3D, setPreview3D] = useState<MotionPreviewData | null>(null);
  const [statusNotice, setStatusNotice] = useState('');

  useEffect(() => {
    void listClips().then(setClips).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setCameraError('');
      setTorchSupported(false);
      setExposureRange(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera API unavailable in this context (requires HTTPS or Capacitor native WebView).');
        return;
      }
      try {
        const w = resMode === '1080p' ? 1920 : 1280;
        const h = resMode === '1080p' ? 1080 : 720;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: fpsMode } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        const track = stream.getVideoTracks()[0];
        const caps = (track.getCapabilities ? track.getCapabilities() : {}) as Record<string, unknown>;
        if ('torch' in caps && Boolean(caps.torch)) setTorchSupported(true);
        if ('exposureCompensation' in caps && typeof caps.exposureCompensation === 'object' && caps.exposureCompensation) {
          const ex = caps.exposureCompensation as { min?: number; max?: number; step?: number };
          if (typeof ex.min === 'number' && typeof ex.max === 'number') {
            setExposureRange({ min: ex.min, max: ex.max, step: ex.step || 0.25 });
            setExposureVal(0);
          }
        }
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'Unable to start camera stream.');
      }
    };
    void startCamera();
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, resMode, fpsMode]);

  useEffect(() => {
    if (!recording || recPaused) return;
    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording, recPaused]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const applyExposure = async (val: number) => {
    setExposureVal(val);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !exposureRange) return;
    try {
      await track.applyConstraints({ advanced: [{ exposureCompensation: val } as MediaTrackConstraintSet] });
    } catch {
      // ignore unsupported runtime constraint
    }
  };

  const beginRecordingActual = () => {
    const stream = streamRef.current;
    if (!stream) return;
    chunksRef.current = [];
    const mimeCandidates = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const chosen = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const rec = chosen ? new MediaRecorder(stream, { mimeType: chosen }) : new MediaRecorder(stream);
    const startMs = Date.now();

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = async () => {
      const mime = rec.mimeType || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: mime });
      const durationSec = Math.max(1, Math.round((Date.now() - startMs) / 1000));
      const clip: MocapClipRecord = {
        id: 'clip_' + Date.now(),
        name: `Take_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}`,
        kind: 'video',
        mimeType: mime,
        sizeBytes: blob.size,
        durationSec,
        createdAtUtc: new Date().toISOString(),
        targetCharacter: 'Humanoid',
        notes: '',
        tags: ['mobile', 'mocap'],
        previewFilterUsed: filterId,
        uploadStatus: 'local',
        blob,
      };
      await saveClip(clip);
      const updated = await listClips();
      setClips(updated);
      setStatusNotice(`Saved "${clip.name}" (${Math.round(clip.sizeBytes / 1024)} KB) cleanly in offline library.`);
    };

    recorderRef.current = rec;
    rec.start(250);
    setRecording(true);
    setRecPaused(false);
    setRecSeconds(0);
  };

  const handleRecordPress = () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      setRecPaused(false);
      return;
    }
    if (countdownSec === 0) {
      beginRecordingActual();
      return;
    }
    let left = countdownSec;
    setCountdownLeft(left);
    const timer = window.setInterval(() => {
      left -= 1;
      setCountdownLeft(left);
      if (left <= 0) {
        window.clearInterval(timer);
        beginRecordingActual();
      }
    }, 1000);
  };

  const handlePauseResume = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setRecPaused(true);
    } else if (rec.state === 'paused') {
      rec.resume();
      setRecPaused(false);
    }
  };

  const handleRetake = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = () => {};
      rec.stop();
    }
    chunksRef.current = [];
    setRecording(false);
    setRecPaused(false);
    setRecSeconds(0);
    setStatusNotice('Take discarded cleanly. Ready for retake.');
  };

  const capturePoseSnapshot = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const clip: MocapClipRecord = {
        id: 'snap_' + Date.now(),
        name: `PoseSnap_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}`,
        kind: 'snapshot',
        mimeType: 'image/png',
        sizeBytes: blob.size,
        durationSec: 0,
        createdAtUtc: new Date().toISOString(),
        targetCharacter: 'Humanoid',
        notes: 'Pose reference frame',
        tags: ['snapshot'],
        previewFilterUsed: filterId,
        uploadStatus: 'local',
        blob,
      };
      await saveClip(clip);
      setClips(await listClips());
      setStatusNotice(`Captured PNG pose snapshot "${clip.name}".`);
    }, 'image/png');
  };

  const updateClipMeta = async (clip: MocapClipRecord, patch: Partial<MocapClipRecord>) => {
    const next = { ...clip, ...patch };
    await saveClip(next);
    setClips(await listClips());
  };

  const sendToStudio = async (clip: MocapClipRecord) => {
    if (!connected || !cfg.token) {
      await updateClipMeta(clip, {
        uploadStatus: 'local',
        uploadMessage: 'PC server offline or unpaired — open MCP Controller tab, pair with PC QR, then retry Send to Studio.',
      });
      return;
    }
    await updateClipMeta(clip, { uploadStatus: 'uploading', uploadMessage: 'Uploading raw capture...' });
    setUploadPct((p) => ({ ...p, [clip.id]: 0 }));
    try {
      const ext = clip.kind === 'snapshot' ? '.png' : clip.mimeType.includes('mp4') ? '.mp4' : '.webm';
      const manifest = await uploadMocapVideo(
        cfg,
        clip.blob,
        `${clip.name}${ext}`,
        { motionName: clip.name, targetCharacter: clip.targetCharacter, notes: clip.notes, tags: clip.tags },
        (pct) => setUploadPct((p) => ({ ...p, [clip.id]: pct }))
      );
      await updateClipMeta(clip, {
        uploadStatus: manifest.status === 'Completed' ? 'completed' : manifest.status === 'Failed' ? 'failed' : 'uploaded',
        fwMotionPath: manifest.fwMotionPath,
        uploadMessage: manifest.error || (manifest.fwMotionPath ? `Saved .fwmotion: ${manifest.fwMotionPath}` : `Queued in PC Mocap/Inbox (${manifest.status})`),
      });
      if (manifest.status === 'Completed') {
        void open3DPreview(clip.name);
        void refreshPcLibrary();
      }
    } catch (err) {
      await updateClipMeta(clip, {
        uploadStatus: 'failed',
        uploadMessage: err instanceof Error ? err.message : 'Upload failed',
      });
    }
  };

  const open3DPreview = async (name: string) => {
    try {
      const data = await fetchMotionPreview(cfg, name);
      setPreview3D(data);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '3D preview unavailable for this capture.');
    }
  };

  const refreshPcLibrary = async () => {
    if (!connected) return;
    try {
      const lib = await fetchMocapLibrary(cfg);
      setPcMotions(lib.motions || []);
    } catch {
      // ignore fetch error
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card">
        <div className="card-title">
          <span className="row" style={{ gap: 6 }}>
            <Camera size={14} /> Motion Capture Camera
          </span>
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>
            Raw video saved cleanly
          </span>
        </div>

        <div className="viewport-box">
          {cameraError ? (
            <div className="alert-box warn" style={{ margin: 14, textAlign: 'center' }}>
              <strong>Camera Unavailable</strong>
              <div style={{ marginTop: 4 }}>{cameraError}</div>
              <div style={{ marginTop: 6, color: 'var(--text-secondary)', fontSize: 11 }}>
                You can still import/upload an existing video clip below!
              </div>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="viewport-video"
              style={{
                filter: FILTERS[filterId].css,
                transform: mirrorView ? 'scaleX(-1)' : 'none',
              }}
            />
          )}

          {showGrid && (
            <svg className="overlay-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <line x1="33.3" y1="0" x2="33.3" y2="100" stroke="rgba(255,255,255,0.22)" strokeWidth="0.35" />
              <line x1="66.6" y1="0" x2="66.6" y2="100" stroke="rgba(255,255,255,0.22)" strokeWidth="0.35" />
              <line x1="0" y1="33.3" x2="100" y2="33.3" stroke="rgba(255,255,255,0.22)" strokeWidth="0.35" />
              <line x1="0" y1="66.6" x2="100" y2="66.6" stroke="rgba(255,255,255,0.22)" strokeWidth="0.35" />
            </svg>
          )}

          {showGuides && (
            <svg className="overlay-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <rect x="26" y="7" width="48" height="86" fill="none" stroke="rgba(226,228,232,0.5)" strokeDasharray="2.5 2" strokeWidth="0.5" />
              <circle cx="50" cy="17" r="4.5" fill="none" stroke="rgba(226,228,232,0.65)" strokeWidth="0.5" />
              <line x1="20" y1="90" x2="80" y2="90" stroke="rgba(226,228,232,0.65)" strokeWidth="0.5" />
            </svg>
          )}

          {recording && (
            <div className="rec-pill">
              <span className="rec-dot" />
              <span>{recPaused ? 'PAUSED' : 'REC'} {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}</span>
            </div>
          )}

          {countdownLeft > 0 && <div className="countdown-overlay">{countdownLeft}</div>}
        </div>

        {/* Camera Controls */}
        <div className="row" style={{ marginTop: 10 }}>
          <button
            className={`btn btn-sm ${recording ? 'btn-danger' : 'btn-primary'}`}
            disabled={!streamRef.current || countdownLeft > 0}
            onClick={handleRecordPress}
            type="button"
          >
            {recording ? <Square size={14} /> : <Video size={14} />}
            {recording ? 'Stop Recording' : 'Record Video'}
          </button>
          {recording && (
            <>
              <button className="btn btn-sm" onClick={handlePauseResume} type="button">
                {recPaused ? <Play size={14} /> : <Pause size={14} />} {recPaused ? 'Resume' : 'Pause'}
              </button>
              <button className="btn btn-sm btn-warn" onClick={handleRetake} type="button">
                <RefreshCw size={14} /> Retake
              </button>
            </>
          )}
          <button className="btn btn-sm" disabled={!streamRef.current} onClick={() => void capturePoseSnapshot()} type="button">
            <Camera size={14} /> Pose Photo
          </button>
          <button className="btn btn-sm" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} type="button">
            <RefreshCw size={14} /> {facing === 'environment' ? 'Back Cam' : 'Front Cam'}
          </button>
        </div>

        <div className="row" style={{ marginTop: 8 }}>
          <button className={`btn btn-sm ${mirrorView ? 'btn-primary' : ''}`} onClick={() => setMirrorView((m) => !m)} type="button">
            <FlipHorizontal size={13} /> Mirror
          </button>
          <button className={`btn btn-sm ${showGrid ? 'btn-primary' : ''}`} onClick={() => setShowGrid((g) => !g)} type="button">
            <Grid3X3 size={13} /> Grid
          </button>
          <button className={`btn btn-sm ${showGuides ? 'btn-primary' : ''}`} onClick={() => setShowGuides((g) => !g)} type="button">
            <User size={13} /> Full-Body Guide
          </button>
          <button
            className={`btn btn-sm ${torchOn ? 'btn-primary' : ''}`}
            disabled={!torchSupported}
            title={torchSupported ? 'Toggle Camera Torch' : 'Torch not supported by this camera/browser'}
            onClick={() => void toggleTorch()}
            type="button"
          >
            <Sun size={13} /> {torchSupported ? (torchOn ? 'Torch ON' : 'Torch') : 'Torch (N/A)'}
          </button>
        </div>

        <div className="row" style={{ marginTop: 8 }}>
          <select className="select" style={{ width: 'auto', flex: 1 }} value={resMode} onChange={(e) => setResMode(e.target.value as '720p' | '1080p')}>
            <option value="720p">720p HD</option>
            <option value="1080p">1080p Full HD</option>
          </select>
          <select className="select" style={{ width: 'auto' }} value={fpsMode} onChange={(e) => setFpsMode(Number(e.target.value) as 30 | 60)}>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>
          <select className="select" style={{ width: 'auto' }} value={countdownSec} onChange={(e) => setCountdownSec(Number(e.target.value) as 0 | 3 | 5)}>
            <option value={0}>No Timer</option>
            <option value={3}>3s Countdown</option>
            <option value={5}>5s Countdown</option>
          </select>
        </div>

        {exposureRange && (
          <div className="row" style={{ marginTop: 8 }}>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Exposure EV</span>
            <input
              type="range"
              min={exposureRange.min}
              max={exposureRange.max}
              step={exposureRange.step}
              value={exposureVal}
              onChange={(e) => void applyExposure(Number(e.target.value))}
              style={{ flex: 1 }}
            />
          </div>
        )}

        {/* Preview-Only Visual Filter */}
        <div style={{ marginTop: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={12} /> Live Preview Filter ({FILTERS[filterId].label})
            </span>
            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Preview only — raw footage saved</span>
          </div>
          <div className="row">
            {(Object.keys(FILTERS) as PreviewFilterId[]).map((id) => (
              <button
                key={id}
                className={`btn btn-sm ${filterId === id ? 'btn-primary' : ''}`}
                onClick={() => setFilterId(id)}
                type="button"
              >
                {FILTERS[id].label}
              </button>
            ))}
          </div>
        </div>

        {/* Fallback file picker for devices without camera / automated desktop testing */}
        <div className="row" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
          <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={13} /> Import Local Video / Image
            <input
              type="file"
              accept="video/*,image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const clip: MocapClipRecord = {
                  id: 'imp_' + Date.now(),
                  name: f.name.replace(/\.[^.]+$/, ''),
                  kind: f.type.startsWith('image/') ? 'snapshot' : 'video',
                  mimeType: f.type || 'video/mp4',
                  sizeBytes: f.size,
                  durationSec: 0,
                  createdAtUtc: new Date().toISOString(),
                  targetCharacter: 'Humanoid',
                  notes: 'Imported file',
                  tags: ['imported'],
                  previewFilterUsed: 'clean',
                  uploadStatus: 'local',
                  blob: f,
                };
                await saveClip(clip);
                setClips(await listClips());
                setStatusNotice(`Added "${clip.name}" to offline Motion Capture library.`);
              }}
            />
          </label>
          <button
            className="btn btn-sm"
            onClick={() => setPreview3D(generateSampleHumanoidWalk())}
            type="button"
          >
            <Eye size={13} /> 3D Character Rig Sample
          </button>
          {connected && (
            <button className="btn btn-sm" onClick={() => void refreshPcLibrary()} type="button">
              <RefreshCw size={13} /> PC Motions ({pcMotions.length})
            </button>
          )}
        </div>

        {pcMotions.length > 0 && (
          <div className="row" style={{ marginTop: 8 }}>
            {pcMotions.map((m) => (
              <button key={m.name} className="btn btn-sm btn-primary" onClick={() => void open3DPreview(m.name)} type="button">
                <Eye size={12} /> {m.name}
              </button>
            ))}
          </div>
        )}

        {statusNotice && (
          <div className="alert-box" style={{ marginTop: 8 }}>{statusNotice}</div>
        )}
      </div>

      {preview3D && <MotionPreview3D data={preview3D} onClose={() => setPreview3D(null)} />}

      {/* Offline IndexedDB Mocap Library */}
      <div className="card">
        <div className="card-title">
          <span>Offline Mocap Library ({clips.length})</span>
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>IndexedDB Persistent</span>
        </div>

        {selectedPlaybackUrl && (
          <div style={{ marginBottom: 12 }}>
            {selectedPlaybackUrl.kind === 'video' ? (
              <video src={selectedPlaybackUrl.url} controls style={{ width: '100%', maxHeight: 240, borderRadius: 8, background: '#000' }} />
            ) : (
              <img src={selectedPlaybackUrl.url} alt="Pose snapshot" style={{ width: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 8, background: '#000' }} />
            )}
          </div>
        )}

        {clips.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            No captures yet. Record a full-body video above — everything persists locally even when PC MCP Server is offline.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {clips.map((c) => (
              <div key={c.id} className="alert-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <input
                    className="field"
                    style={{ flex: 1, fontWeight: 600, padding: '6px 8px' }}
                    value={c.name}
                    onChange={(e) => void updateClipMeta(c, { name: e.target.value })}
                  />
                  <span className="status-pill" style={{ fontSize: 10 }}>
                    {c.uploadStatus.toUpperCase()}
                  </span>
                </div>

                <div className="row">
                  <input
                    className="field"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                    placeholder="Target character (e.g. Humanoid, Player)"
                    value={c.targetCharacter}
                    onChange={(e) => void updateClipMeta(c, { targetCharacter: e.target.value })}
                  />
                  <input
                    className="field"
                    style={{ flex: 1, padding: '5px 8px', fontSize: 12 }}
                    placeholder="Notes..."
                    value={c.notes}
                    onChange={(e) => void updateClipMeta(c, { notes: e.target.value })}
                  />
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {c.kind.toUpperCase()} • {Math.round(c.sizeBytes / 1024)} KB • {c.durationSec}s • Preview Filter: {c.previewFilterUsed}
                </div>

                {c.uploadStatus === 'uploading' && (
                  <progress value={uploadPct[c.id] || 0} max={100} style={{ width: '100%' }} />
                )}

                {c.uploadMessage && (
                  <div style={{ fontSize: 11.5, color: c.uploadStatus === 'failed' ? '#f4b2b2' : 'var(--text-secondary)' }}>
                    {c.uploadMessage}
                  </div>
                )}

                <div className="row">
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      if (selectedPlaybackUrl) URL.revokeObjectURL(selectedPlaybackUrl.url);
                      setSelectedPlaybackUrl({ id: c.id, url: URL.createObjectURL(c.blob), kind: c.kind });
                    }}
                    type="button"
                  >
                    <Play size={13} /> Play
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={() => void sendToStudio(c)} type="button">
                    <Upload size={13} /> Send to Studio
                  </button>
                  {c.uploadStatus === 'completed' && (
                    <button className="btn btn-sm" onClick={() => void open3DPreview(c.name)} type="button">
                      <Eye size={13} /> 3D Motion Preview
                    </button>
                  )}
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      await deleteClip(c.id);
                      setClips(await listClips());
                    }}
                    type="button"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
