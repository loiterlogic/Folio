import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAgentDraft,
  clearAllAgentDrafts,
  loadAgentDraft,
  saveAgentDraft,
} from './agentDraft.ts';
import {
  BACK_PRIORITY_PAGE_STEP,
  BACK_PRIORITY_ROUTE,
  backHandlerDepth,
  pushBackHandler,
  runBackHandlers,
} from './backButton.ts';

/* -------------------------------------------------------------------------- */
/* Draft persistence                                                          */
/* -------------------------------------------------------------------------- */

/** Minimal in-memory localStorage so the module can be exercised under node. */
function withStorage<T>(run: () => T): T {
  const store = new Map<string, string>();
  const fake = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, String(value)); },
    removeItem: (key: string) => { store.delete(key); },
  };
  const original = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: fake };
  try {
    return run();
  } finally {
    if (original === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = original;
  }
}

test('a draft survives leaving the page and comes back with the same rows', () => {
  withStorage(() => {
    saveAgentDraft('P1', ['第一句译文', '', '第三句译文']);
    // Remount = fresh read from storage, which is what used to come back empty.
    assert.deepEqual(loadAgentDraft('P1'), ['第一句译文', '', '第三句译文']);
  });
});

test('drafts are keyed per passage so switching passages does not mix them', () => {
  withStorage(() => {
    saveAgentDraft('P1', ['甲']);
    saveAgentDraft('P2', ['乙']);
    assert.deepEqual(loadAgentDraft('P1'), ['甲']);
    assert.deepEqual(loadAgentDraft('P2'), ['乙']);
    assert.deepEqual(loadAgentDraft('P3'), []);
  });
});

test('blanking every row deletes the draft instead of storing an empty one', () => {
  withStorage(() => {
    saveAgentDraft('P1', ['甲']);
    saveAgentDraft('P1', ['   ', '']);
    assert.deepEqual(loadAgentDraft('P1'), []);
  });
});

test('clearing one draft leaves the others untouched', () => {
  withStorage(() => {
    saveAgentDraft('P1', ['甲']);
    saveAgentDraft('P2', ['乙']);
    clearAgentDraft('P1');
    assert.deepEqual(loadAgentDraft('P1'), []);
    assert.deepEqual(loadAgentDraft('P2'), ['乙']);
    clearAllAgentDrafts();
    assert.deepEqual(loadAgentDraft('P2'), []);
  });
});

test('a corrupt draft store degrades to no draft rather than throwing', () => {
  withStorage(() => {
    window.localStorage.setItem('folio_agent_drafts_v1', '{not json');
    assert.deepEqual(loadAgentDraft('P1'), []);
    // And writing still works after the corrupt read.
    saveAgentDraft('P1', ['甲']);
    assert.deepEqual(loadAgentDraft('P1'), ['甲']);
  });
});

test('stale drafts are pruned on read', () => {
  withStorage(() => {
    const old = Date.now() - 30 * 24 * 60 * 60 * 1000;
    window.localStorage.setItem('folio_agent_drafts_v1', JSON.stringify({
      stale: { translations: ['旧'], updatedAt: old },
      fresh: { translations: ['新'], updatedAt: Date.now() },
    }));
    assert.deepEqual(loadAgentDraft('stale'), []);
    assert.deepEqual(loadAgentDraft('fresh'), ['新']);
  });
});

/* -------------------------------------------------------------------------- */
/* Android back stack                                                         */
/* -------------------------------------------------------------------------- */

test('the most recently registered back handler wins and consumes the press', () => {
  const calls: string[] = [];
  const removePage = pushBackHandler(() => { calls.push('page'); return true; });
  const removeSheet = pushBackHandler(() => { calls.push('sheet'); return true; });

  assert.equal(backHandlerDepth(), 2);
  assert.equal(runBackHandlers(), true);
  assert.deepEqual(calls, ['sheet']);

  removeSheet();
  assert.equal(backHandlerDepth(), 1);
  assert.equal(runBackHandlers(), true);
  assert.deepEqual(calls, ['sheet', 'page']);
  removePage();
  assert.equal(backHandlerDepth(), 0);
});

test('an open sheet beats the route handler even though it mounted first', () => {
  // React runs child effects first, so the route handler registers before the
  // sheet's. Priority, not registration order, must decide.
  const calls: string[] = [];
  const removeRoute = pushBackHandler(() => { calls.push('route'); return true; }, BACK_PRIORITY_ROUTE);
  const removeSheet = pushBackHandler(() => { calls.push('sheet'); return true; });

  assert.equal(runBackHandlers(), true);
  assert.deepEqual(calls, ['sheet']);

  removeSheet();
  assert.equal(runBackHandlers(), true);
  assert.deepEqual(calls, ['sheet', 'route']);
  removeRoute();
});

test('a page step sits between the sheet and the route', () => {
  const calls: string[] = [];
  const removeRoute = pushBackHandler(() => { calls.push('route'); return true; }, BACK_PRIORITY_ROUTE);
  const removeStep = pushBackHandler(() => { calls.push('step'); return true; }, BACK_PRIORITY_PAGE_STEP);
  const removeSheet = pushBackHandler(() => { calls.push('sheet'); return true; });

  runBackHandlers();
  removeSheet();
  runBackHandlers();
  removeStep();
  runBackHandlers();
  assert.deepEqual(calls, ['sheet', 'step', 'route']);
  removeRoute();
});

test('a lower-priority handler still runs when a higher one declines', () => {
  const calls: string[] = [];
  const removeRoute = pushBackHandler(() => { calls.push('route'); return true; }, BACK_PRIORITY_ROUTE);
  // A coach page sitting on a root tab declines at intake.
  const removeStep = pushBackHandler(() => { calls.push('step'); return false; }, BACK_PRIORITY_PAGE_STEP);

  assert.equal(runBackHandlers(), true);
  assert.deepEqual(calls, ['step', 'route']);
  removeStep();
  removeRoute();
});

test('an unclaimed back press is reported so the app can exit', () => {
  const remove = pushBackHandler(() => false);
  assert.equal(runBackHandlers(), false);
  remove();
  assert.equal(runBackHandlers(), false);
});

test('a throwing handler does not swallow the press', () => {
  const remove = pushBackHandler(() => { throw new Error('boom'); });
  assert.equal(runBackHandlers(), false);
  remove();
});

test('unregistering twice is harmless', () => {
  const remove = pushBackHandler(() => true);
  remove();
  remove();
  assert.equal(backHandlerDepth(), 0);
});
