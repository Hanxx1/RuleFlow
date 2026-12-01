import type { CapacitorConfig } from '@capacitor/cli';
import { productionApiBase } from './api-environment.mjs';

const configuredBase = productionApiBase();

const config: CapacitorConfig = {
  appId: 'com.zhishi.ruleflow',
  appName: '有绪 CampusWeave',
  webDir: 'web-dist',
  // Keep the established WebView origin for APKs built without an API setting.
  server: { androidScheme: configuredBase && new URL(configuredBase).protocol === 'http:' ? 'http' : 'https' },
};
export default config;
