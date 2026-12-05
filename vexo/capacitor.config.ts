import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mujahid.vexo',
  appName: 'VIBE',
  webDir: 'dist',
  backgroundColor: '#0c1014',
  ios: {
    contentInset: 'never',
    backgroundColor: '#0c1014',
  },
  android: {
    backgroundColor: '#0c1014',
  },
  plugins: {
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    LocalNotifications: {
      sound: 'default',
      smallIcon: 'ic_stat_vexo',
      iconColor: '#ff8a4c',
    },
    // iOS wakes the app now and then to look for new mentions and DMs while it is closed.
    BackgroundRunner: {
      label: 'com.mujahid.vexo.check',
      src: 'runners/background.js',
      event: 'checkVexo',
      repeat: true,
      interval: 15,
      autoStart: true,
    },
  },
};

export default config;
