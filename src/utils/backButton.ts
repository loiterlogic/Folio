import { useEffect, useRef } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/**
 * Android hardware/gesture back support.
 *
 * The app is a single-page Capacitor shell, so Android's back button had
 * nothing to consume: the plugin falls back to `webView.goBack()` (a no-op in
 * a SPA) and the press reached the activity and closed the app. Every layer
 * that can be dismissed now registers a handler here.
 *
 * Ordering is by explicit priority, not registration time. React runs effects
 * child-first, so a plain stack would put the root route handler *above* the
 * sheet that is open on top of it — the opposite of what the user expects.
 * Higher priority wins; equal priorities fall back to most-recently registered.
 */

type BackHandler = () => boolean;

/** A modal/sheet: always beats the page underneath it. */
export const BACK_PRIORITY_SHEET = 20;
/** An in-page step, e.g. coach report → reading. */
export const BACK_PRIORITY_PAGE_STEP = 10;
/** The root router. Lowest priority: it only runs when nothing else claims. */
export const BACK_PRIORITY_ROUTE = 0;

interface Entry {
  handler: BackHandler;
  priority: number;
  /** Monotonic tie-breaker so the newest of equal priority runs first. */
  seq: number;
}

const entries: Entry[] = [];
let seq = 0;

/** Registers a handler; returns the unregister function. */
export function pushBackHandler(handler: BackHandler, priority = BACK_PRIORITY_SHEET): () => void {
  const entry: Entry = { handler, priority, seq: seq++ };
  entries.push(entry);
  return () => {
    const index = entries.indexOf(entry);
    if (index !== -1) entries.splice(index, 1);
  };
}

/** Handlers in the order a back press should consult them. */
function ordered(): Entry[] {
  return [...entries].sort((a, b) => (b.priority - a.priority) || (b.seq - a.seq));
}

/**
 * Runs handlers from the innermost outward until one claims the press.
 * Returns false when nothing consumed it. Exported for tests.
 */
export function runBackHandlers(): boolean {
  for (const { handler } of ordered()) {
    try {
      if (handler() === true) return true;
    } catch {
      // A broken layer must not block the ones behind it.
    }
  }
  return false;
}

/** How many dismissible layers are registered (used by tests/diagnostics). */
export function backHandlerDepth(): number {
  return entries.length;
}

let installed = false;

/**
 * Installs the native listener once. Called from App on mount.
 *
 * Registering any listener also makes the plugin emit `backButton` instead of
 * silently calling `webView.goBack()`, so every press becomes ours to route.
 */
export function installAndroidBackHandler(onExit: () => void): () => void {
  if (!Capacitor.isNativePlatform() || installed) return () => {};
  installed = true;

  const listener = CapacitorApp.addListener('backButton', () => {
    if (runBackHandlers()) return;
    // Nothing on screen claimed the press: this is the app root.
    onExit();
  });

  return () => {
    installed = false;
    void listener.then((handle) => handle.remove()).catch(() => {});
  };
}

/**
 * Registers a handler for as long as `active` is true.
 *
 * The handler is stored in a ref so an inline arrow function does not
 * re-register on every render.
 */
export function useBackHandler(
  active: boolean,
  handler: BackHandler,
  priority = BACK_PRIORITY_SHEET,
): void {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    if (!active) return;
    return pushBackHandler(() => ref.current(), priority);
  }, [active, priority]);
}
