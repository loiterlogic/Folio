import { describeAiError } from './aiClient';

/**
 * In-flight AI task registry for the coach page.
 *
 * The coach view unmounts whenever the user switches tabs, so keeping the
 * AbortController inside the component killed every request the moment the
 * page was left. The controller now lives at module scope: leaving the page
 * no longer cancels generation, and coming back re-attaches to the same task
 * (spinner, error, and the profile write all survive the round trip).
 *
 * A round spans several passages, so the registry is a *queue* rather than a
 * single slot: starting the next passage used to abort the previous one, which
 * silently killed a generation that was about to land.
 */

export type AgentTaskKind = 'passage' | 'grade';

export interface AgentTaskSnapshot {
  kind: AgentTaskKind | null;
  busy: boolean;
  error: string | null;
  /** How many tasks are queued behind the running one. */
  queued: number;
}

type Outcome = { ok: true; value: unknown } | { ok: false; error: unknown; cancelled: boolean };

const IDLE: AgentTaskSnapshot = { kind: null, busy: false, error: null, queued: 0 };

let snapshot: AgentTaskSnapshot = IDLE;
/** The running task, if any. Only one request is in flight at a time. */
let active: { id: number; controller: AbortController } | null = null;
/** Waiters blocked on the slot. Each is woken with the epoch it should expect. */
const waiters: Array<() => void> = [];
/**
 * Bumped by cancelAgentTask. A waiter that wakes up and finds the epoch moved
 * knows the user cancelled while it was queued and returns without running.
 */
let epoch = 0;
let nextTaskId = 1;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function setSnapshot(next: AgentTaskSnapshot): void {
  snapshot = next;
  emit();
}

function publish(kind: AgentTaskKind | null, busy: boolean, error: string | null): void {
  setSnapshot({ kind, busy, error, queued: waiters.length });
}

export function getAgentTaskSnapshot(): AgentTaskSnapshot {
  return snapshot;
}

export function subscribeAgentTask(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isAgentTaskRunning(kind?: AgentTaskKind): boolean {
  if (!snapshot.busy) return false;
  return kind ? snapshot.kind === kind : true;
}

/** Aborts the running request and drops everything queued behind it. */
export function cancelAgentTask(): void {
  epoch += 1;
  active?.controller.abort();
  active = null;
  const queued = waiters.splice(0, waiters.length);
  publish(null, false, null);
  // Wake the waiters so they can observe the new epoch and bail out.
  for (const wake of queued) wake();
}

function releaseSlot(): void {
  const wake = waiters.shift();
  if (wake) {
    publish(snapshot.kind, snapshot.busy, snapshot.error);
    wake();
  }
}

/**
 * Runs tasks one at a time; later callers queue instead of cancelling the
 * in-flight request. The returned promise never rejects — callers branch on
 * `ok`. A task queued when the user hits cancel resolves as `cancelled`.
 */
export async function runAgentTask<T>(
  kind: AgentTaskKind,
  executor: (signal: AbortSignal) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: unknown; cancelled: boolean }> {
  if (active) {
    const expected = epoch;
    await new Promise<void>((resolve) => {
      waiters.push(resolve);
      publish(snapshot.kind, snapshot.busy, snapshot.error);
    });
    if (epoch !== expected) return { ok: false, error: null, cancelled: true };
  }

  const id = nextTaskId++;
  const current = new AbortController();
  active = { id, controller: current };
  publish(kind, true, null);

  let outcome: Outcome;
  try {
    const value = await executor(current.signal);
    outcome = { ok: true, value };
  } catch (error) {
    outcome = { ok: false, error, cancelled: current.signal.aborted };
  }

  if (active?.id === id) {
    active = null;
    publish(
      null,
      false,
      outcome.ok || outcome.cancelled ? null : describeAiError(outcome.error),
    );
  }
  releaseSlot();

  return outcome as { ok: true; value: T } | { ok: false; error: unknown; cancelled: boolean };
}
