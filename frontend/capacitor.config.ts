import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.safewatch.alzheimer',
  appName: 'SafeWatch',
  webDir: 'dist',

  // No server.url here → APK loads from bundled dist (true offline!)

  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    allowNavigation: [
      '*.supabase.co',
      '*.onrender.com',
      '*.vercel.app',
    ],
  },

  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#0f172a',
      showSpinner: false,
    },
    StatusBar: {
      style: 'Dark',
      backgroundColor: '#0f172a',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#3b82f6',
    },
    Preferences: {
      group: 'safewatch',
    },
  },
};

export default config;
