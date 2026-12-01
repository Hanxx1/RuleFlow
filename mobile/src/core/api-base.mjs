const INVALID_BASE = 'VITE_API_BASE must be an absolute HTTP(S) URL without credentials, query, or fragment.';

export function normalizeApiBase(value) {
  const base = value?.trim();
  if (!base) return undefined;

  const authority = /^https?:\/\/([^/\\?#]+)/i.exec(base)?.[1];
  if (!authority || authority.includes('@') || /[\s\\?#]/u.test(base)) {
    throw new Error(INVALID_BASE);
  }

  try {
    const url = new URL(base);
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    throw new Error(INVALID_BASE);
  }
}
