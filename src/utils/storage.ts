import type { AppStoreData } from '../types/vocab';
import { createInitialStoreData, validateBackupData } from './studyEngine';

const DB_NAME = 'kaoyan_list_vocab_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const RECORD_KEY = 'main_store_v2';
const LS_FALLBACK_KEY = 'kaoyan_list_vocab_fallback_v2';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

function readLocalStorageFallback(): AppStoreData | null {
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return null;
    return validateBackupData(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalStorageFallback(data: AppStoreData): void {
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export async function loadAppStore(): Promise<AppStoreData> {
  try {
    const db = await openDatabase();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();

    const validated = validateBackupData(record);
    if (validated) {
      return validated;
    }
  } catch {
    // Fall back to localStorage below
  }

  return readLocalStorageFallback() ?? createInitialStoreData();
}

export async function saveAppStore(data: AppStoreData): Promise<void> {
  writeLocalStorageFallback(data);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // localStorage mirror already saved
  }
}

/** Triggers a standard browser file download from string content */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Checks if browser supports sharing a Markdown File via Web Share API */
export function canShareMarkdownFile(filename: string, content: string): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const file = new File([content], filename, { type: 'text/markdown;charset=utf-8' });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** Shares a Markdown file via native Web Share API (for WeChat/Notes on mobile) */
export async function shareMarkdownFile(filename: string, content: string, title: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return false;
  }
  try {
    const file = new File([content], filename, { type: 'text/markdown;charset=utf-8' });
    await navigator.share({
      title,
      files: [file],
    });
    return true;
  } catch {
    return false;
  }
}
