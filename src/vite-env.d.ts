/// <reference types="vite/client" />

declare module 'lucide-react' {
  import type * as React from 'react';
  export interface LucideProps extends React.SVGAttributes<SVGElement> {
    size?: string | number;
    color?: string;
    strokeWidth?: string | number;
  }
  export const Camera: React.FC<LucideProps>;
  export const Cpu: React.FC<LucideProps>;
  export const Video: React.FC<LucideProps>;
  export const Square: React.FC<LucideProps>;
  export const Pause: React.FC<LucideProps>;
  export const Play: React.FC<LucideProps>;
  export const RefreshCw: React.FC<LucideProps>;
  export const FlipHorizontal: React.FC<LucideProps>;
  export const Grid3X3: React.FC<LucideProps>;
  export const User: React.FC<LucideProps>;
  export const Upload: React.FC<LucideProps>;
  export const Trash2: React.FC<LucideProps>;
  export const Sun: React.FC<LucideProps>;
  export const Eye: React.FC<LucideProps>;
  export const Sparkles: React.FC<LucideProps>;
  export const Link2: React.FC<LucideProps>;
  export const Send: React.FC<LucideProps>;
  export const Check: React.FC<LucideProps>;
  export const XCircle: React.FC<LucideProps>;
  export const RotateCcw: React.FC<LucideProps>;
  export const OctagonAlert: React.FC<LucideProps>;
  export const Terminal: React.FC<LucideProps>;
  export const QrCode: React.FC<LucideProps>;
  export const Settings2: React.FC<LucideProps>;
  export const Monitor: React.FC<LucideProps>;
  export const Lock: React.FC<LucideProps>;
  export const Unlock: React.FC<LucideProps>;
  export const X: React.FC<LucideProps>;
}
