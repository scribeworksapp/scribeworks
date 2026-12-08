import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

const stub = (name: string) => path.resolve(__dirname, 'stubs', name);

// The phone app's screens, bundled for the browser: react-native becomes react-native-web, every Expo module a screen
// reaches becomes a stub in stubs/, and the service factories become the core fakes.
export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: { __DEV__: 'true' },
  server: { port: 5188, strictPort: true, fs: { allow: [path.resolve(__dirname, '..', '..')] } },
  resolve: {
    alias: [
      {
        find: /^@expo\/vector-icons\/MaterialCommunityIcons$/,
        replacement: stub('vector-icons-material-community.tsx'),
      },
      { find: /^react-native$/, replacement: 'react-native-web' },
      {
        find: /^react-native-safe-area-context$/,
        replacement: stub('react-native-safe-area-context.ts'),
      },
      { find: /^expo-router$/, replacement: stub('expo-router.ts') },
      { find: /^expo-audio$/, replacement: stub('expo-audio.ts') },
      { find: /^expo-file-system$/, replacement: stub('expo-file-system.ts') },
      { find: /^expo-crypto$/, replacement: stub('expo-crypto.ts') },
      { find: /^expo-device$/, replacement: stub('expo-device.ts') },
      { find: /^expo-clipboard$/, replacement: stub('expo-clipboard.ts') },
      { find: /^expo-document-picker$/, replacement: stub('expo-document-picker.ts') },
      { find: /^expo-web-browser$/, replacement: stub('expo-web-browser.ts') },
      { find: /^expo-share-intent$/, replacement: stub('expo-share-intent.ts') },
      { find: /^.*\/modules\/share-referrer$/, replacement: stub('share-referrer.ts') },
      { find: /^react-native-ble-plx$/, replacement: stub('react-native-ble-plx.ts') },
      { find: /^@react-native-community\/netinfo$/, replacement: stub('netinfo.ts') },
      { find: /^.*\/bluetoothAccess$/, replacement: stub('bluetoothAccess.ts') },
      { find: /^.*\/createServices$/, replacement: stub('createServices.ts') },
      { find: /^.*\/useFileSource$/, replacement: stub('useFileSource.ts') },
    ],
    extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.js'],
  },
});
