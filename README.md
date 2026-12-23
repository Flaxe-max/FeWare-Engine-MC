# FeWare Engine MC — Mobile Companion App

Companion mobile app for **FeWare Engine** built with **React + TypeScript + Vite + Capacitor**.

## Features
1. **Motion Capture Studio**:
   - Real camera recording (`getUserMedia` / `MediaRecorder`), front/back switching, 720p/1080p, 30/60 FPS, countdown timer, pause/resume/retake, pose snapshot PNG capture, horizontal mirror, grid, full-body framing guides.
   - Preview-only CSS look filters (`Clean`, `Monochrome`, `FeWare Contrast`, `Film`, `Low Light`, `Silhouette`); raw un-filtered footage is always uploaded to PC Studio.
   - Persistent offline IndexedDB clip library with notes, target character, and local video/snapshot playback even when PC server is disconnected.
   - Real multipart upload (`Send to Studio`) to PC `FeWare.MCP.Server` -> FeWare Motion Capture Studio -> `.fwmotion` generation & interactive 3D wireframe skeleton preview.
2. **MCP Controller & Screen Mirror**:
   - Localhost-first PC server security with opt-in LAN QR / 8-char code pairing.
   - Live prompt/conversation sync, Action Plan Diff inspection, Approve / Reject / Pause / Stop & Rollback / Undo controls, C# compiler error inspection.
   - Throttled PC Viewport/Editor/GameView live Screen Mirroring, strictly Read-Only locked by default until explicitly enabled on PC.

## Development & Web Build
```bash
npm install
npm run build
```

## Unsigned iOS IPA Build (GitHub Actions macos-latest)
An automated GitHub Actions workflow is included at `.github/workflows/ios-unsigned-ipa.yml`.
- It produces **`FeWare-Engine-MC-unsigned.ipa`** (using `CODE_SIGNING_ALLOWED=NO`).
- **Important Apple / iOS Notice:** Because no Apple Developer signing certificate or provisioning profile is included, the resulting IPA is **unsigned**. To install on a physical iPhone/iPad, re-sign it with your Apple ID in Xcode, AltStore, or Sideloadly.
- Ensure `ios/App/App/Info.plist` includes `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSLocalNetworkUsageDescription`, and `NSPhotoLibraryAddUsageDescription`.
