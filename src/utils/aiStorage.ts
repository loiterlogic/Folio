import type { AiSettings, PassageToken } from '../types/ai';

const AI_SETTINGS_STORAGE_KEY = 'folio_ai_settings_v1';

export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
/**
 * The one model this app is built around: DeepSeek-V4.1-Flash (API id
 * `deepseek-flash`). The app exposes no model choice at all.
 */
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';

/** Human label shown in the settings summary and in error copy. */
export const DEEPSEEK_MODEL_LABEL = 'DeepSeek V4.1 Flash';

function cleanString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength);
}

function sanitizeBaseUrl(value: unknown): string {
  const cleaned = cleanString(value, 300);
  if (!cleaned) return DEFAULT_DEEPSEEK_BASE_URL;
  return cleaned.replace(/\/+$/, '') || DEFAULT_DEEPSEEK_BASE_URL;
}

/**
 * Model is no longer user-selectable. Anything persisted by an older build is
 * discarded and replaced with the single supported id, so an upgraded install
 * cannot keep talking to a retired model.
 */
function sanitizeModel(_value: unknown): string {
  return DEFAULT_DEEPSEEK_MODEL;
}

export function sanitizeAiSettings(input: unknown): AiSettings {
  const raw =
    input && typeof input === 'object'
      ? (input as { deepseek?: unknown }).deepseek ?? input
      : null;
  const source =
    raw && typeof raw === 'object'
      ? (raw as { baseUrl?: unknown; apiKey?: unknown; model?: unknown })
      : {};

  return {
    deepseek: {
      baseUrl: sanitizeBaseUrl(source.baseUrl),
      apiKey: cleanString(source.apiKey, 512),
      model: sanitizeModel(source.model),
    },
  };
}

export function loadAiSettings(): AiSettings {
  try {
    if (typeof window === 'undefined') return sanitizeAiSettings(null);
    const raw = window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return sanitizeAiSettings(null);
    return sanitizeAiSettings(JSON.parse(raw));
  } catch {
    return sanitizeAiSettings(null);
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify(sanitizeAiSettings(settings)),
    );
  } catch {
    // Private mode / quota failures should never block studying.
  }
}

export function hasDeepSeekApiKey(settings: AiSettings): boolean {
  return sanitizeAiSettings(settings).deepseek.apiKey.length > 0;
}

export function formatActiveAiLabel(settings: AiSettings): string {
  const clean = sanitizeAiSettings(settings);
  if (!clean.deepseek.apiKey) return 'DeepSeek · 未配置 API Key';
  return `DeepSeek · ${DEEPSEEK_MODEL_LABEL}`;
}

/**
 * Splits a passage into plain-text and highlighted tokens.
 * Only **double-asterisk** pairs are interpreted, so model output can never
 * inject raw HTML into the app.
 */
export function parsePassageTokens(passage: string): PassageToken[] {
  const text = typeof passage === 'string' ? passage : '';
  const tokens: PassageToken[] = [];
  const pattern = /\*\*([^*]+)\*\*/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > cursor) {
      tokens.push({ text: text.slice(cursor, match.index), highlighted: false });
    }
    const highlighted = match[1].trim();
    if (highlighted) {
      tokens.push({ text: highlighted, highlighted: true });
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    tokens.push({ text: text.slice(cursor), highlighted: false });
  }

  if (tokens.length === 0 && text) {
    tokens.push({ text, highlighted: false });
  }

  return tokens.map((token) => ({
    ...token,
    text: token.text.replace(/<\/?[^>]+>/g, ''),
  }));
}
