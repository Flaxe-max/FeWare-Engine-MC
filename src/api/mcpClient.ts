import type {
  ActionPlan,
  ConnectionConfig,
  McpServerSnapshot,
  McpToolCallResult,
  MirrorMode,
  MocapUploadManifest,
  MotionPreviewData,
} from '../types';

const STORAGE_KEY = 'feware_mc_connection_v1';

export const DEFAULT_LAN_SERVER_URL = 'http://192.168.1.130:4789';

export function getDefaultServerUrl(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return window.location.origin;
  }
  return DEFAULT_LAN_SERVER_URL;
}

export function loadConnectionConfig(): ConnectionConfig {
  const defaultUrl = getDefaultServerUrl();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ConnectionConfig;
      if (typeof window !== 'undefined' && window.location.protocol === 'https:' && parsed.serverUrl.startsWith('http://')) {
        parsed.serverUrl = window.location.origin;
      } else if (!parsed.serverUrl || parsed.serverUrl.includes('127.0.0.1')) {
        parsed.serverUrl = defaultUrl;
      }
      return parsed;
    }
  } catch {
    // ignore storage read error
  }
  return {
    serverUrl: defaultUrl,
    token: '',
    deviceId: '',
    deviceName: 'FeWare iPhone',
  };
}

export function saveConnectionConfig(cfg: ConnectionConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage error
  }
}

export function buildWsUrl(serverUrl: string, token: string): string {
  const clean = serverUrl.trim().replace(/\/+$/, '');
  const wsBase = clean.startsWith('https://')
    ? 'wss://' + clean.slice(8)
    : clean.startsWith('http://')
      ? 'ws://' + clean.slice(7)
      : 'ws://' + clean;
  const qp = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${wsBase}/ws/events${qp}`;
}

async function apiFetch<T>(
  cfg: ConnectionConfig,
  path: string,
  init?: RequestInit
): Promise<T> {
  const base = cfg.serverUrl.trim().replace(/\/+$/, '');
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (cfg.token) headers['Authorization'] = `Bearer ${cfg.token}`;
  if (init?.body && typeof init.body === 'string' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${base}${path}`, { ...init, headers });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const obj = json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
    const msg =
      (obj && typeof obj.error === 'string' && obj.error) ||
      (obj && typeof obj.message === 'string' && obj.message) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json as T;
}

export async function claimPairingCode(
  serverUrl: string,
  code: string,
  deviceName: string
): Promise<{ token: string; device: { deviceId: string; deviceName: string } }> {
  const base = serverUrl.trim().replace(/\/+$/, '');
  const res = await fetch(`${base}/api/pairing/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: code.trim().toUpperCase(),
      deviceName,
      platform: navigator.userAgent.includes('iPhone') || navigator.userAgent.includes('iPad') ? 'ios' : 'mobile-web',
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Pairing failed (${res.status})`);
  return data;
}

export function fetchSnapshot(cfg: ConnectionConfig): Promise<McpServerSnapshot> {
  return apiFetch<McpServerSnapshot>(cfg, '/api/snapshot');
}

export function createAiPlan(cfg: ConnectionConfig, prompt: string): Promise<ActionPlan> {
  return apiFetch<ActionPlan>(cfg, '/api/ai/plan', {
    method: 'POST',
    body: JSON.stringify({ prompt, source: 'mobile' }),
  });
}

export function runPlanVerb(
  cfg: ConnectionConfig,
  planId: string,
  verb: 'approve' | 'reject' | 'pause' | 'resume' | 'stop' | 'undo'
): Promise<ActionPlan> {
  return apiFetch<ActionPlan>(cfg, `/api/ai/plans/${encodeURIComponent(planId)}/${verb}`, {
    method: 'POST',
    body: JSON.stringify({ actor: 'mobile' }),
  });
}

export function callMcpTool(
  cfg: ConnectionConfig,
  name: string,
  args: Record<string, unknown> = {}
): Promise<McpToolCallResult> {
  return apiFetch<McpToolCallResult>(cfg, '/api/tools/call', {
    method: 'POST',
    body: JSON.stringify({ name, arguments: args, actor: 'mobile' }),
  });
}

export function updateMirrorSettings(
  cfg: ConnectionConfig,
  settings: { active?: boolean; mode?: MirrorMode; width?: number; height?: number; targetFps?: number }
): Promise<McpServerSnapshot['mirror']> {
  return apiFetch<McpServerSnapshot['mirror']>(cfg, '/api/mirror/settings', {
    method: 'POST',
    body: JSON.stringify(settings),
  });
}

export function sendRemoteMirrorInput(
  cfg: ConnectionConfig,
  payload: { kind: string; x?: number; y?: number; dx?: number; dy?: number; key?: string }
): Promise<{ ok: boolean; message: string }> {
  return apiFetch<{ ok: boolean; message: string }>(cfg, '/api/mirror/input', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchMotionPreview(cfg: ConnectionConfig, name: string): Promise<MotionPreviewData> {
  return apiFetch<MotionPreviewData>(cfg, `/api/mocap/preview/${encodeURIComponent(name)}`);
}

export function fetchMocapLibrary(cfg: ConnectionConfig): Promise<{
  uploads: MocapUploadManifest[];
  motions: Array<{ name: string; path: string; sizeBytes: number; modifiedUtc: string }>;
}> {
  return apiFetch(cfg, '/api/mocap/library');
}

export function uploadMocapVideo(
  cfg: ConnectionConfig,
  blob: Blob,
  fileName: string,
  meta: { motionName: string; targetCharacter: string; notes: string; tags: string[] },
  onProgress: (pct: number) => void
): Promise<MocapUploadManifest> {
  return new Promise((resolve, reject) => {
    const base = cfg.serverUrl.trim().replace(/\/+$/, '');
    const form = new FormData();
    form.append('video', blob, fileName);
    form.append('motionName', meta.motionName);
    form.append('targetCharacter', meta.targetCharacter);
    form.append('notes', meta.notes);
    form.append('tags', meta.tags.join(','));
    form.append('autoAnalyze', 'true');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base}/api/mocap/upload`);
    if (cfg.token) xhr.setRequestHeader('Authorization', `Bearer ${cfg.token}`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(data as MocapUploadManifest);
        } else {
          reject(new Error(data.error || `Upload HTTP ${xhr.status}`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('PC server unreachable. Capture saved locally for later upload.'));
    xhr.send(form);
  });
}
