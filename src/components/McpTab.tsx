import React, { useEffect, useState } from 'react';
import {
  Link2, Send, Check, XCircle, Pause, Play, RotateCcw, OctagonAlert, Terminal, QrCode, Settings2
} from 'lucide-react';
import type { ConnectionConfig, McpServerSnapshot } from '../types';
import { callMcpTool, claimPairingCode, createAiPlan, getDefaultServerUrl, runPlanVerb } from '../api/mcpClient';
import { ScreenMirror } from './ScreenMirror';

export const McpTab: React.FC<{
  cfg: ConnectionConfig;
  snapshot: McpServerSnapshot | null;
  connected: boolean;
  onConfigUpdate: (next: ConnectionConfig) => void;
  onSnapshotRefresh: () => Promise<void>;
}> = ({ cfg, snapshot, connected, onConfigUpdate, onSnapshotRefresh }) => {
  const isHttpsProxy = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const [serverInput, setServerInput] = useState(cfg.serverUrl || getDefaultServerUrl());
  const [pairCode, setPairCode] = useState('');
  const [deviceName, setDeviceName] = useState(cfg.deviceName || 'FeWare iPhone');
  const [qrPaste, setQrPaste] = useState('');
  const [showAdvancedPair, setShowAdvancedPair] = useState(false);
  const [showPairCard, setShowPairCard] = useState(!cfg.token);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [pairStatus, setPairStatus] = useState('');

  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [cmdError, setCmdError] = useState('');
  const [compileResult, setCompileResult] = useState<string>('');

  const saveServerOnly = () => {
    const cleanUrl = serverInput.trim().replace(/\/+$/, '');
    if (!cleanUrl) return;
    onConfigUpdate({ ...cfg, serverUrl: cleanUrl, deviceName });
    setPairStatus(`Saved Server URL (${cleanUrl}) persistently.`);
    void onSnapshotRefresh();
  };

  const handlePair = async () => {
    if (pairingBusy) return;
    setPairingBusy(true);
    setPairStatus('Connecting to FeWare MCP Server...');
    try {
      let targetUrl = (serverInput || cfg.serverUrl || getDefaultServerUrl()).trim().replace(/\/+$/, '');
      if (isHttpsProxy && !showAdvancedPair) targetUrl = window.location.origin;

      let code = pairCode.replace(/[\s-]+/g, '').toUpperCase();
      if (qrPaste.trim().startsWith('{')) {
        const parsed = JSON.parse(qrPaste.trim()) as { host?: string; port?: number; code?: string };
        if (!isHttpsProxy && parsed.host && parsed.port) targetUrl = `http://${parsed.host}:${parsed.port}`;
        if (parsed.code) code = parsed.code;
      }
      if (!code) {
        setPairStatus('Enter the 6-digit Pairing Code shown on PC FeWare MCP.');
        return;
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
      setPairCode('');
      setShowPairCard(false);
      setPairStatus(`Paired cleanly as "${res.device.deviceName}".`);
      await onSnapshotRefresh();
    } catch (err) {
      setPairStatus(err instanceof Error ? err.message : 'Pairing failed — verify PC server is started & LAN Opt-In is checked.');
    } finally {
      setPairingBusy(false);
    }
  };

  const handleSendPrompt = async (customText?: string) => {
    const text = (customText ?? prompt).trim();
    if (!text || !connected || busy) return;
    setBusy(true);
    setCmdError('');
    try {
      await createAiPlan(cfg, text);
      if (!customText) setPrompt('');
      await onSnapshotRefresh();
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : 'Failed to create plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerb = async (verb: 'approve' | 'reject' | 'pause' | 'resume' | 'stop' | 'undo') => {
    if (!snapshot?.activePlan || busy) return;
    setBusy(true);
    setCmdError('');
    try {
      await runPlanVerb(cfg, snapshot.activePlan.planId, verb);
      await onSnapshotRefresh();
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : 'Action failed.');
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
      {/* Compact Persistent Connection / Pairing Header */}
      <div className="card">
        <div className="card-title" style={{ marginBottom: showPairCard ? 10 : 0 }}>
          <span className="row" style={{ gap: 6 }}>
            <Link2 size={14} /> {cfg.serverUrl.replace(/^https?:\/\//, '')}
          </span>
          <div className="row">
            <span style={{ fontSize: 10.5, color: connected ? 'var(--ok)' : 'var(--warn)' }}>
              {connected ? (cfg.token ? 'PAIRED' : 'CONNECTED') : 'WAITING PC'}
            </span>
            <button className="btn btn-sm" onClick={() => setShowPairCard((v) => !v)} type="button">
              <Settings2 size={12} /> {showPairCard ? 'Hide' : 'Settings'}
            </button>
          </div>
        </div>

        {showPairCard && (
          <div style={{ display: 'grid', gap: 8 }}>
            <div className="row">
              <input
                className="field"
                style={{ flex: 1 }}
                placeholder="PC Server URL (saved once, e.g. http://192.168.1.130:4789)"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
              />
              <button className="btn btn-sm" onClick={saveServerOnly} type="button">
                Save URL
              </button>
            </div>

            <div className="row">
              <input
                className="field"
                style={{ flex: 1, fontSize: 18, letterSpacing: '0.18em', textAlign: 'center', fontWeight: 700 }}
                inputMode="numeric"
                maxLength={8}
                placeholder="6-Digit Code"
                value={pairCode}
                onChange={(e) => setPairCode(e.target.value.replace(/\s+/g, '').toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handlePair();
                }}
              />
            </div>

            <div className="row">
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={pairingBusy} onClick={() => void handlePair()} type="button">
                <QrCode size={14} /> {pairingBusy ? 'Pairing...' : 'Pair & Connect'}
              </button>
              <button className="btn btn-sm" onClick={() => setShowAdvancedPair((a) => !a)} type="button">
                Advanced
              </button>
            </div>

            {showAdvancedPair && (
              <div style={{ display: 'grid', gap: 6, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                <input
                  className="field"
                  placeholder="Device Name"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                />
                <input
                  className="field"
                  placeholder="Optional QR JSON payload"
                  value={qrPaste}
                  onChange={(e) => setQrPaste(e.target.value)}
                />
              </div>
            )}

            {cfg.token && (
              <button
                className="btn btn-sm btn-danger"
                onClick={() => {
                  onConfigUpdate({ ...cfg, token: '', deviceId: '' });
                  setPairStatus('Unpaired device token cleared.');
                }}
                type="button"
              >
                Unpair Device
              </button>
            )}
            {pairStatus && <div className="alert-box">{pairStatus}</div>}
          </div>
        )}
      </div>

      {/* Active Workspace Status */}
      {snapshot && (
        <div className="card">
          <div className="card-title">
            <span>{snapshot.activeProjectName || 'FeWare Project'}</span>
            <span className="status-pill" style={{ fontSize: 10 }}>
              {snapshot.editorAttached ? 'EDITOR LIVE' : 'STANDALONE'}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <span>AI: <strong style={{ color: 'var(--text-primary)' }}>{snapshot.activeProvider}</strong> ({snapshot.activeModel})</span>
            <span>Mode: <strong style={{ color: snapshot.readOnlyMode ? 'var(--warn)' : 'var(--ok)' }}>{snapshot.readOnlyMode ? 'Read-Only' : 'Editable'}</strong></span>
          </div>
        </div>
      )}

      {/* Prompt Composer */}
      <div className="card">
        <div className="card-title">
          <span>MCP Command</span>
          {busy && <span style={{ fontSize: 10.5, color: 'var(--warn)' }}>Planning / Executing...</span>}
        </div>

        <div className="row" style={{ marginBottom: 8 }}>
          {[
            'Parkur sahnesi + hareketli platform scripti kur ve derle',
            'Düşman devriye ve coin toplama scriptleri kur ve derle',
            '16 slotlu envanter sistemi kur ve derle',
            'Küpü kırmızı yap',
          ].map((preset) => (
            <button key={preset} className="btn btn-sm" disabled={!connected || busy} onClick={() => void handleSendPrompt(preset)} type="button">
              {preset}
            </button>
          ))}
        </div>

        <textarea
          className="field"
          rows={2}
          placeholder="Örn: parkur sahnesi kur, düşman devriye ekle, küpü kırmızı yap..."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
        <div className="row" style={{ marginTop: 8, justifyContent: 'space-between' }}>
          <button className="btn btn-primary" disabled={!connected || busy || !prompt.trim()} onClick={() => void handleSendPrompt()} type="button">
            <Send size={14} /> {busy ? 'Working...' : 'Send Command'}
          </button>
          <button className="btn btn-sm" disabled={!connected || busy} onClick={() => void checkCompileErrors()} type="button">
            <Terminal size={13} /> C# Check
          </button>
        </div>

        {cmdError && <div className="alert-box danger" style={{ marginTop: 8 }}>{cmdError}</div>}
        {compileResult && <pre className="diff-pre" style={{ marginTop: 8 }}>{compileResult}</pre>}
      </div>

      {/* Action Plan, Diff & Safety */}
      {plan && (
        <div className="card" style={{ borderColor: plan.state === 'WaitingForApproval' ? 'var(--accent-mono)' : 'var(--border-subtle)' }}>
          <div className="card-title">
            <span>Action Plan • {plan.state}</span>
            <span>{Math.round(plan.progressPercent)}%</span>
          </div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>{plan.summary}</div>

          {plan.missingRequirements.length > 0 && (
            <div className="alert-box warn" style={{ marginBottom: 8 }}>
              <strong>Missing Requirements:</strong>
              {plan.missingRequirements.map((r, i) => <div key={i}>• {r}</div>)}
            </div>
          )}

          {plan.steps.length > 1 && (
            <div style={{ display: 'grid', gap: 4, marginBottom: 8, maxHeight: 160, overflowY: 'auto' }}>
              {plan.steps.map((s) => {
                const done = plan.state === 'Completed' || s.index < plan.currentStepIndex;
                const active = plan.state === 'Running' && s.index === plan.currentStepIndex;
                return (
                  <div key={s.index} style={{ fontSize: 11.5, color: done ? 'var(--ok)' : active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                    {done ? '✓' : active ? '▶' : '•'} {s.index + 1}. [{s.toolName}] {s.description}
                  </div>
                );
              })}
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
              <Check size={14} /> Approve &amp; Run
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
              <OctagonAlert size={14} /> Rollback
            </button>
            <button className="btn btn-sm" disabled={busy} onClick={() => void handleVerb('undo')} type="button">
              <RotateCcw size={14} /> Undo
            </button>
          </div>

          {plan.resultMessage && (
            <div className={`alert-box ${plan.state === 'Failed' ? 'danger' : ''}`} style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>
              {plan.resultMessage}
            </div>
          )}
        </div>
      )}

      {/* Synced Chat History */}
      {snapshot && snapshot.messages.length > 0 && (
        <div className="card">
          <div className="card-title">
            <span>Synced Log (PC + Mobile)</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
            {snapshot.messages.slice(-6).map((m) => (
              <div key={m.id} className={`alert-box ${m.role === 'error' ? 'danger' : ''}`} style={{ padding: '6px 9px', fontSize: 11.5 }}>
                <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>[{m.source}/{m.role}] </span>
                {m.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Screen Mirroring */}
      <ScreenMirror cfg={cfg} snapshot={snapshot} connected={connected} />
    </div>
  );
};
