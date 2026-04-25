// frontend/capacitor.config.ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.safewatch.alzheimer',
  appName: 'SafeWatch',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    url: 'https://safewatch-kcma.vercel.app',

    allowNavigation: [
      'https://abruozeezezfpqtprzfx.supabase.co',
      'https://safewatch-bdj2.onrender.com',
    ],
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#0f172a',
      showSpinner: false,
    },
  },
};

export default config;
