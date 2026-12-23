import React, { useCallback, useEffect, useState } from 'react';
import { Camera, Cpu } from 'lucide-react';
import type { ConnectionConfig, McpServerSnapshot } from './types';
import {
  buildWsUrl,
  fetchSnapshot,
  loadConnectionConfig,
  saveConnectionConfig,
} from './api/mcpClient';
import { FeWareLogo } from './components/FeWareLogo';
import { MocapTab } from './components/MocapTab';
import { McpTab } from './components/McpTab';

export const App: React.FC = () => {
  const [tab, setTab] = useState<'mocap' | 'mcp'>('mocap');
  const [cfg, setCfg] = useState<ConnectionConfig>(() => loadConnectionConfig());
  const [snapshot, setSnapshot] = useState<McpServerSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(() => setShowSplash(false), 450);
    return () => window.clearTimeout(id);
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const snap = await fetchSnapshot(cfg);
      setSnapshot(snap);
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }, [cfg]);

  useEffect(() => {
    void refreshSnapshot();
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(buildWsUrl(cfg.serverUrl, cfg.token));
      ws.onopen = () => setConnected(true);
      ws.onmessage = () => {
        void refreshSnapshot();
      };
      ws.onclose = () => {
        // Fallback polling continues cleanly if socket drops
      };
    } catch {
      // ignore offline socket
    }
    const timer = window.setInterval(() => {
      void refreshSnapshot();
    }, 3500);
    return () => {
      ws?.close();
      window.clearInterval(timer);
    };
  }, [cfg, refreshSnapshot]);

  const updateConfig = (next: ConnectionConfig) => {
    saveConnectionConfig(next);
    setCfg(next);
  };

  const dotClass = !connected
    ? 'error'
    : snapshot?.status === 'WaitingForApproval'
      ? 'warn'
      : 'online';

  return (
    <div className={`app-shell ${reducedMotion ? 'reduced-motion' : ''}`}>
      {showSplash && !reducedMotion && (
        <div className="splash-screen">
          <FeWareLogo size={54} />
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '0.08em' }}>FEWARE ENGINE MC</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Motion Capture &amp; MCP Companion</div>
        </div>
      )}

      <header className="top-header">
        <div className="brand-row">
          <FeWareLogo size={26} />
          <div>
            <div className="brand-title">FeWare Engine MC</div>
            <div className="brand-sub">
              {snapshot?.activeProjectName
                ? `PC: ${snapshot.activeProjectName}`
                : connected
                  ? cfg.serverUrl.replace(/^https?:\/\//, '')
                  : `Saved: ${cfg.serverUrl.replace(/^https?:\/\//, '')} • Offline Ready`}
            </div>
          </div>
        </div>

        <div className="row">
          <button
            className="btn btn-sm"
            onClick={() => setReducedMotion((r) => !r)}
            title="Toggle Reduced Motion"
            type="button"
          >
            {reducedMotion ? 'RM On' : 'RM Off'}
          </button>
          <span className="status-pill">
            <span className={`status-dot ${dotClass}`} />
            {connected ? (snapshot?.status || 'Online') : 'Offline'}
          </span>
        </div>
      </header>

      <main className="main-scroll">
        {tab === 'mocap' ? (
          <MocapTab cfg={cfg} connected={connected} />
        ) : (
          <McpTab
            cfg={cfg}
            snapshot={snapshot}
            connected={connected}
            onConfigUpdate={updateConfig}
            onSnapshotRefresh={refreshSnapshot}
          />
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={`nav-tab ${tab === 'mocap' ? 'active' : ''}`}
          onClick={() => setTab('mocap')}
          type="button"
        >
          <Camera size={18} />
          <span>Motion Capture</span>
        </button>
        <button
          className={`nav-tab ${tab === 'mcp' ? 'active' : ''}`}
          onClick={() => setTab('mcp')}
          type="button"
        >
          <Cpu size={18} />
          <span>MCP Controller</span>
        </button>
      </nav>
    </div>
  );
};
export default App;
