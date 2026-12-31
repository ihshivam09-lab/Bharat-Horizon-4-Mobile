import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shivamraj.bharathorizon',
  appName: 'Bharat Horizon v 1.0.0',
  webDir: 'dist/client',
  server: {
    androidScheme: 'https'
  },
  android: {
    backgroundColor: '#091318'
  }
};

export default config;
