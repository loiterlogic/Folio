/**
 * Unsent translation drafts for the coach page.
 *
 * Translations used to live only in component state, so leaving the page (or
 * the OS killing the WebView while the user switched apps) silently threw away
 * everything typed so far. Drafts are now keyed by passage id and written on
 * every keystroke, so a remount restores exactly what was on screen.
 *
 * The store is deliberately small and self-pruning: a draft is deleted as soon
 * as its passage is graded, and anything not touched for two weeks is dropped
 * on the next read so an abandoned passage cannot grow the store forever.
 */

const AGENT_DRAFT_KEY = 'folio_agent_drafts_v1';

/** Longest sentence textarea the UI accepts, mirroring the server clamp. */
const MAX_TRANSLATION_LENGTH = 800;
/** Drafts older than this are considered abandoned. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** Hard cap on stored passages, oldest dropped first. */
const MAX_DRAFTS = 12;

interface StoredDraft {
  /** One entry per passage sentence. */
  translations: string[];
  updatedAt: number;
}

type DraftMap = Record<string, StoredDraft>;

function sanitizeTranslations(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((line) =>
    typeof line === 'string' ? line.slice(0, MAX_TRANSLATION_LENGTH) : '',
  );
}

function readAll(): DraftMap {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(AGENT_DRAFT_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const now = Date.now();
    const entries = Object.entries(parsed as Record<string, unknown>)
      .flatMap(([passageId, value]): Array<[string, StoredDraft]> => {
        if (!value || typeof value !== 'object') return [];
        const record = value as { translations?: unknown; updatedAt?: unknown };
        const updatedAt = Number(record.updatedAt);
        if (!Number.isFinite(updatedAt) || now - updatedAt > MAX_AGE_MS) return [];
        const translations = sanitizeTranslations(record.translations);
        // An all-blank draft is indistinguishable from no draft.
        if (!translations.some((line) => line.trim())) return [];
        return [[passageId, { translations, updatedAt }]];
      })
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, MAX_DRAFTS);

    return Object.fromEntries(entries);
  } catch {
    // Corrupt or unavailable storage must never block training.
    return {};
  }
}

function writeAll(drafts: DraftMap): void {
  try {
    if (typeof window === 'undefined') return;
    if (Object.keys(drafts).length === 0) {
      window.localStorage.removeItem(AGENT_DRAFT_KEY);
      return;
    }
    window.localStorage.setItem(AGENT_DRAFT_KEY, JSON.stringify(drafts));
  } catch {
    // Quota / private mode: losing a draft beats breaking the input.
  }
}

/** Returns the saved translations for a passage, or an empty array. */
export function loadAgentDraft(passageId: string | null | undefined): string[] {
  if (!passageId) return [];
  return readAll()[passageId]?.translations ?? [];
}

/**
 * Persists the draft. Blank drafts are removed rather than stored, so clearing
 * every box behaves the same as never having typed.
 */
export function saveAgentDraft(
  passageId: string | null | undefined,
  translations: string[],
): void {
  if (!passageId) return;
  const drafts = readAll();
  if (!translations.some((line) => typeof line === 'string' && line.trim())) {
    if (!(passageId in drafts)) return;
    delete drafts[passageId];
    writeAll(drafts);
    return;
  }
  drafts[passageId] = {
    translations: sanitizeTranslations(translations),
    updatedAt: Date.now(),
  };
  writeAll(drafts);
}

/** Drops one draft, e.g. once its passage has been graded. */
export function clearAgentDraft(passageId: string | null | undefined): void {
  if (!passageId) return;
  const drafts = readAll();
  if (!(passageId in drafts)) return;
  delete drafts[passageId];
  writeAll(drafts);
}

/** Drops every draft, used when the coach profile is reset. */
export function clearAllAgentDrafts(): void {
  writeAll({});
}
