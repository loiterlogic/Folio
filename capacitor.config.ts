import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.folio.kaoyan',
  appName: 'Folio',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      // Native inset padding keeps every sticky header and fixed bar clear of
      // the status/navigation bars on Android edge-to-edge WebViews.
      insetsHandling: 'native',
      style: 'LIGHT',
    },
  },
};

export default config;
