import React, { useState } from 'react';
import {
  Link2, Send, Check, XCircle, Pause, Play, RotateCcw, OctagonAlert, Terminal, QrCode
} from 'lucide-react';
import type { ConnectionConfig, McpServerSnapshot } from '../types';
import { callMcpTool, claimPairingCode, createAiPlan, runPlanVerb } from '../api/mcpClient';
import { ScreenMirror } from './ScreenMirror';

export const McpTab: React.FC<{
  cfg: ConnectionConfig;
  snapshot: McpServerSnapshot | null;
  connected: boolean;
  onConfigUpdate: (next: ConnectionConfig) => void;
  onSnapshotRefresh: () => Promise<void>;
}> = ({ cfg, snapshot, connected, onConfigUpdate, onSnapshotRefresh }) => {
  const [serverInput, setServerInput] = useState(cfg.serverUrl);
  const [pairCode, setPairCode] = useState('');
  const [deviceName, setDeviceName] = useState(cfg.deviceName || 'FeWare Mobile');
  const [qrPaste, setQrPaste] = useState('');
  const [pairStatus, setPairStatus] = useState('');

  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [compileResult, setCompileResult] = useState<string>('');

  const handlePair = async () => {
    setPairStatus('Pairing with FeWare MCP Server...');
    try {
      let targetUrl = serverInput.trim();
      let code = pairCode.trim();
      if (qrPaste.trim().startsWith('{')) {
        const parsed = JSON.parse(qrPaste.trim()) as { host?: string; port?: number; code?: string };
        if (parsed.host && parsed.port) targetUrl = `http://${parsed.host}:${parsed.port}`;
        if (parsed.code) code = parsed.code;
      }
      const res = await claimPairingCode(targetUrl, code, deviceName);
      const next: ConnectionConfig = {
        serverUrl: targetUrl,
        token: res.token,
        deviceId: res.device.deviceId,
        deviceName: res.device.deviceName,
      };
      onConfigUpdate(next);
      setServerInput(targetUrl);
      setPairStatus(`Paired cleanly as "${res.device.deviceName}".`);
      await onSnapshotRefresh();
    } catch (err) {
      setPairStatus(err instanceof Error ? err.message : 'Pairing error.');
    }
  };

  const handleSendPrompt = async () => {
    if (!prompt.trim() || !connected) return;
    setBusy(true);
    try {
      await createAiPlan(cfg, prompt.trim());
      setPrompt('');
      await onSnapshotRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleVerb = async (verb: 'approve' | 'reject' | 'pause' | 'resume' | 'stop' | 'undo') => {
    if (!snapshot?.activePlan) return;
    setBusy(true);
    try {
      await runPlanVerb(cfg, snapshot.activePlan.planId, verb);
      await onSnapshotRefresh();
    } catch (err) {
      setPairStatus(err instanceof Error ? err.message : 'Action rejected by server');
    } finally {
      setBusy(false);
    }
  };

  const checkCompileErrors = async () => {
    try {
      const res = await callMcpTool(cfg, 'script.compile', {});
      setCompileResult(`${res.message}\n${res.data ? JSON.stringify(res.data, null, 2) : ''}`);
    } catch (err) {
      setCompileResult(err instanceof Error ? err.message : 'Failed to inspect compile diagnostics');
    }
  };

  const plan = snapshot?.activePlan;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Pairing & Connection Card */}
      <div className="card">
        <div className="card-title">
          <span className="row" style={{ gap: 6 }}>
            <Link2 size={14} /> PC Pairing & MCP Link
          </span>
          <span style={{ fontSize: 10.5, color: connected ? 'var(--ok)' : 'var(--text-muted)' }}>
            {connected ? 'CONNECTED' : 'DISCONNECTED'}
          </span>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <input
            className="field"
            placeholder="PC Server URL (e.g. http://192.168.1.50:4789)"
            value={serverInput}
            onChange={(e) => setServerInput(e.target.value)}
          />
          <div className="row">
            <input
              className="field"
              style={{ flex: 1 }}
              placeholder="8-char Pairing Code"
              value={pairCode}
              onChange={(e) => setPairCode(e.target.value.toUpperCase())}
            />
            <input
              className="field"
              style={{ flex: 1 }}
              placeholder="Device Name"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
            />
          </div>
          <input
            className="field"
            placeholder="Optional: Paste scanned QR JSON payload"
            value={qrPaste}
            onChange={(e) => setQrPaste(e.target.value)}
          />
          <div className="row">
            <button className="btn btn-primary" onClick={() => void handlePair()} type="button">
              <QrCode size={14} /> Pair & Connect
            </button>
            {cfg.token && (
              <button
                className="btn btn-danger"
                onClick={() => {
                  onConfigUpdate({ ...cfg, token: '', deviceId: '' });
                  setPairStatus('Disconnected from PC.');
                }}
                type="button"
              >
                Disconnect
              </button>
            )}
          </div>
          {pairStatus && <div className="alert-box">{pairStatus}</div>}
        </div>
      </div>

      {/* Active Workspace Status */}
      {snapshot && (
        <div className="card">
          <div className="card-title">
            <span>Active PC Workspace</span>
            <span className="status-pill" style={{ fontSize: 10 }}>
              {snapshot.readOnlyMode ? 'PC READ-ONLY LOCK' : 'MUTATIONS ARMED'}
            </span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'grid', gap: 3 }}>
            <div>Project: <strong style={{ color: 'var(--text-primary)' }}>{snapshot.activeProjectName || '-'}</strong></div>
            <div>Scene: <strong style={{ color: 'var(--text-primary)' }}>{snapshot.activeScene || '-'}</strong></div>
            <div>AI Provider: <strong style={{ color: 'var(--text-primary)' }}>{snapshot.activeProvider}</strong> • Model: <strong>{snapshot.activeModel}</strong></div>
            <div>Editor Live Bridge: <strong style={{ color: snapshot.editorAttached ? 'var(--ok)' : 'var(--warn)' }}>{snapshot.editorAttached ? 'Attached' : 'Standalone Fallback'}</strong></div>
          </div>
        </div>
      )}

      {/* AI Prompt & Synced Conversation */}
      <div className="card">
        <div className="card-title">
          <span>Prompt & Synced Chat</span>
          <span style={{ fontSize: 10.5, color: 'var(--text-secondary)' }}>Synced with PC</span>
        </div>

        <div className="row" style={{ marginBottom: 8 }}>
          {[
            'Küp rengini kırmızı yap',
            'İki karakterli walk dance sinematik oluştur',
            '16 slotlu envanter ve UI sistemi yap',
          ].map((preset) => (
            <button key={preset} className="btn btn-sm" onClick={() => setPrompt(preset)} type="button">
              {preset}
            </button>
          ))}
        </div>

        <textarea
          className="field"
          rows={3}
          placeholder="Tell FeWare Engine MCP what to inspect or plan..."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
          <button className="btn btn-primary" disabled={!connected || busy || !prompt.trim()} onClick={() => void handleSendPrompt()} type="button">
            <Send size={14} /> Send Command Plan
          </button>
          <button className="btn btn-sm" disabled={!connected} onClick={() => void checkCompileErrors()} type="button">
            <Terminal size={13} /> C# Diagnostics
          </button>
        </div>

        {compileResult && <pre className="diff-pre" style={{ marginTop: 8 }}>{compileResult}</pre>}

        {snapshot && snapshot.messages.length > 0 && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
            {snapshot.messages.slice(-8).map((m) => (
              <div key={m.id} className={`alert-box ${m.role === 'error' ? 'danger' : ''}`} style={{ padding: '6px 9px', fontSize: 12 }}>
                <span style={{ color: 'var(--text-muted)', fontSize: 10.5 }}>[{m.source}/{m.role}] </span>
                {m.text}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Action Plan, Diff & Safety */}
      {plan && (
        <div className="card">
          <div className="card-title">
            <span>Action Plan • {plan.state}</span>
            <span>{Math.round(plan.progressPercent)}%</span>
          </div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{plan.summary}</div>

          {plan.missingRequirements.length > 0 && (
            <div className="alert-box warn" style={{ marginBottom: 8 }}>
              <strong>Missing Real Assets / Prerequisites:</strong>
              {plan.missingRequirements.map((r, i) => <div key={i}>• {r}</div>)}
            </div>
          )}

          {plan.affectedFiles.length > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 4 }}>
              Files: {plan.affectedFiles.join(', ')}
            </div>
          )}

          {plan.diffs.length > 0 && (
            <pre className="diff-pre" style={{ marginBottom: 8 }}>
              {plan.diffs.map((d) => `[${d.changeKind}] ${d.path}\n${d.unifiedDiff}`).join('\n\n')}
            </pre>
          )}

          <progress value={plan.progressPercent} max={100} style={{ width: '100%', marginBottom: 8 }} />

          <div className="row">
            <button
              className="btn btn-sm btn-primary"
              disabled={busy || snapshot?.readOnlyMode || plan.state !== 'WaitingForApproval'}
              onClick={() => void handleVerb('approve')}
              type="button"
            >
              <Check size={14} /> Approve
            </button>
            <button
              className="btn btn-sm"
              disabled={busy || plan.state !== 'WaitingForApproval'}
              onClick={() => void handleVerb('reject')}
              type="button"
            >
              <XCircle size={14} /> Reject
            </button>
            <button
              className="btn btn-sm"
              disabled={busy || (plan.state !== 'Running' && plan.state !== 'Paused')}
              onClick={() => void handleVerb(plan.state === 'Paused' ? 'resume' : 'pause')}
              type="button"
            >
              {plan.state === 'Paused' ? <Play size={14} /> : <Pause size={14} />}
              {plan.state === 'Paused' ? 'Resume' : 'Pause'}
            </button>
            <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => void handleVerb('stop')} type="button">
              <OctagonAlert size={14} /> Stop & Rollback
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => void handleVerb('undo')} type="button">
              <RotateCcw size={14} /> Undo
            </button>
          </div>

          {plan.resultMessage && (
            <div className="alert-box" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{plan.resultMessage}</div>
          )}
        </div>
      )}

      {/* Live Screen Mirroring */}
      <ScreenMirror cfg={cfg} snapshot={snapshot} connected={connected} />
    </div>
  );
};
