export type MirrorMode = 'FullEditor' | 'SceneViewport' | 'GameView';

export type PlanExecutionState =
  | 'Draft'
  | 'WaitingForApproval'
  | 'Approved'
  | 'Running'
  | 'Paused'
  | 'Completed'
  | 'Rejected'
  | 'CancelledRolledBack'
  | 'Failed';

export interface PlannedStep {
  index: number;
  toolName: string;
  description: string;
  arguments: Record<string, unknown>;
  isDangerous: boolean;
  targetLabel: string;
}

export interface PlanFileDiff {
  path: string;
  changeKind: string;
  unifiedDiff: string;
}

export interface ActionPlan {
  planId: string;
  prompt: string;
  sourceActor: string;
  provider: string;
  model: string;
  summary: string;
  projectRoot: string;
  activeScene: string;
  requiresApproval: boolean;
  dangerousReasons: string[];
  affectedFiles: string[];
  affectedEntities: string[];
  missingRequirements: string[];
  steps: PlannedStep[];
  diffs: PlanFileDiff[];
  state: PlanExecutionState;
  currentStepIndex: number;
  progressPercent: number;
  resultMessage?: string | null;
  createdAtUtc: string;
}

export interface ConversationMessage {
  id: string;
  role: string;
  source: string;
  text: string;
  planId?: string | null;
  timestampUtc: string;
}

export interface PairedDevice {
  deviceId: string;
  deviceName: string;
  platform: string;
  ipAddress: string;
  pairedAtUtc: string;
  lastSeenUtc: string;
  remoteInputAllowed: boolean;
}

export interface MirrorSettings {
  active: boolean;
  mode: MirrorMode;
  width: number;
  height: number;
  targetFps: number;
  readOnlyDefault: boolean;
  remoteInputAuthorized: boolean;
}

export interface McpToolCallResult {
  ok: boolean;
  toolName: string;
  message: string;
  data?: unknown;
  affectedFiles?: string[];
  affectedEntities?: string[];
  diff?: string | null;
  errorCode?: string | null;
}

export interface McpServerSnapshot {
  status: string;
  bindHost: string;
  port: number;
  lanEnabled: boolean;
  readOnlyMode: boolean;
  editorAttached: boolean;
  activeProjectName?: string | null;
  activeProjectRoot?: string | null;
  activeScene?: string | null;
  activeProvider?: string | null;
  activeModel?: string | null;
  devices: PairedDevice[];
  mirror: MirrorSettings;
  activePlan?: ActionPlan | null;
  messages: ConversationMessage[];
  recentToolCalls: McpToolCallResult[];
}

export interface MocapUploadManifest {
  uploadId: string;
  projectRoot: string;
  targetCharacter: string;
  motionName: string;
  videoFileName: string;
  notes: string;
  tags: string[];
  sizeBytes: number;
  savedVideoPath: string;
  status: string;
  fwMotionPath?: string | null;
  previewJsonPath?: string | null;
  error?: string | null;
}

export interface MocapClipRecord {
  id: string;
  name: string;
  kind: 'video' | 'snapshot';
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  createdAtUtc: string;
  targetCharacter: string;
  notes: string;
  tags: string[];
  previewFilterUsed: string;
  uploadStatus: 'local' | 'uploading' | 'uploaded' | 'completed' | 'failed';
  uploadMessage?: string;
  fwMotionPath?: string | null;
  blob: Blob;
}

export interface MotionPreviewFrame {
  time: number;
  points: number[][];
}

export interface MotionPreviewData {
  motionName: string;
  fps: number;
  frameCount: number;
  hasFwMotion: boolean;
  fwMotionPath?: string | null;
  frames: MotionPreviewFrame[];
}

export interface ConnectionConfig {
  serverUrl: string;
  token: string;
  deviceId: string;
  deviceName: string;
}
