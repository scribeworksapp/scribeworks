import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';

const stub = (name: string) => path.resolve(__dirname, 'stubs', name);

// The phone app's screens, bundled for the browser: react-native becomes react-native-web, every Expo module a screen
// reaches becomes a stub in stubs/, and the service factories become the core fakes.
const port = Number(process.env.PARITY_PORT ?? 5188);

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  define: { __DEV__: 'true' },
  // Under the app's own build folder, which git, ESLint and Prettier ignore. By port, so two runs can build at once.
  build: { outDir: `../dist/design-parity-${port}`, emptyOutDir: true, minify: false },
  preview: { port, strictPort: true },
  server: { port, strictPort: true, fs: { allow: [path.resolve(__dirname, '..', '..')] } },
  resolve: {
    alias: [
      {
        find: /^@expo\/vector-icons\/MaterialCommunityIcons$/,
        replacement: stub('vector-icons-material-community.tsx'),
      },
      { find: /^react-native$/, replacement: stub('react-native.ts') },
      { find: /^react-native-reanimated$/, replacement: stub('react-native-reanimated.tsx') },
      {
        find: /^react-native-gesture-handler$/,
        replacement: stub('react-native-gesture-handler.tsx'),
      },
      { find: /^@gorhom\/bottom-sheet$/, replacement: stub('gorhom-bottom-sheet.tsx') },
      { find: /^expo-haptics$/, replacement: stub('expo-haptics.ts') },
      {
        find: /^react-native-safe-area-context$/,
        replacement: stub('react-native-safe-area-context.ts'),
      },
      { find: /^expo-router$/, replacement: stub('expo-router.ts') },
      { find: /^expo-audio$/, replacement: stub('expo-audio.ts') },
      { find: /^expo-file-system$/, replacement: stub('expo-file-system.ts') },
      { find: /^expo-crypto$/, replacement: stub('expo-crypto.ts') },
      { find: /^expo-constants$/, replacement: stub('expo-constants.ts') },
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
