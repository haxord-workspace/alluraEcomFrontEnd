/**
 * Small localStorage helpers for the WhatsApp Campaigns module (snippets, presets, drafts,
 * test numbers, cost-per-message setting). Every key is scoped per admin user id so one
 * admin's saved items never leak into another's browser profile on a shared machine, and every
 * read/write is wrapped in try/catch — a private-browsing tab or a full storage quota must never
 * crash the page, just silently no-op.
 */

const NAMESPACE = 'wa-campaigns';

const keyFor = (adminId: string, bucket: string): string => `${NAMESPACE}:${adminId || 'anon'}:${bucket}`;

export const readLocal = <T>(adminId: string, bucket: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(keyFor(adminId, bucket));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const writeLocal = <T>(adminId: string, bucket: string, value: T): void => {
  try {
    window.localStorage.setItem(keyFor(adminId, bucket), JSON.stringify(value));
  } catch {
    // Quota exceeded or storage unavailable — the feature just won't persist this time.
  }
};

export const removeLocal = (adminId: string, bucket: string): void => {
  try {
    window.localStorage.removeItem(keyFor(adminId, bucket));
  } catch {
    // no-op
  }
};
