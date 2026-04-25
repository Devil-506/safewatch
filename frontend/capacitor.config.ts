// frontend/capacitor.config.ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.safewatch.alzheimer',
  appName: 'SafeWatch',
  webDir: 'dist',
  server: {
    // For development — point to your Vercel URL for production APK
    // androidScheme: 'https',
    // url: 'https://your-app.vercel.app',
    allowNavigation: [
      '*.supabase.co',
      'your-backend.onrender.com',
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
