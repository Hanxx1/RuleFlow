import { loadEnv } from 'vite';
import { normalizeApiBase } from './src/core/api-base.mjs';

export function resolveApiBase(mode, envDir = process.cwd()) {
  const { VITE_API_BASE } = loadEnv(mode, envDir, 'VITE_API_BASE');
  return normalizeApiBase(VITE_API_BASE);
}

export function productionApiBase() {
  return resolveApiBase('production');
}
