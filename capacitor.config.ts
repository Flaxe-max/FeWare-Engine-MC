import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.feware.engine.mc',
  appName: 'FeWare Engine MC',
  webDir: 'dist',
  server: {
    cleartext: true,
    allowNavigation: ['*']
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#0d0e11'
  }
};

export default config;
