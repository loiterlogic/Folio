const AXIS_SLOP = 8;
const DIAGONAL_SLOP = 18;
const AXIS_RATIO = 1.2;
const OPEN_DISTANCE = 32;
const CLOSE_DISTANCE = 28;
const FLICK_DISTANCE = 17;
const FLICK_SPEED = 0.38; // CSS pixels per millisecond

export type SwipeAxis = 'horizontal' | 'vertical' | null;

export function getWordSwipeAxis(dx: number, dy: number): SwipeAxis {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  if (x >= AXIS_SLOP && x >= y * AXIS_RATIO) return 'horizontal';
  if (y >= AXIS_SLOP && (y >= x * AXIS_RATIO || y >= DIAGONAL_SLOP)) return 'vertical';
  // Don't discard small early moves. A drag can become unambiguously horizontal later.
  return null;
}

export function getWordTrayOffset(wasOpen: boolean, dx: number, width: number): number {
  return Math.max(0, Math.min(width, (wasOpen ? 0 : width) + dx));
}

export function settleWordSwipe(wasOpen: boolean, dx: number, elapsedMs: number): boolean {
  const distance = wasOpen ? dx : -dx;
  const threshold = wasOpen ? CLOSE_DISTANCE : OPEN_DISTANCE;
  const flick = distance >= FLICK_DISTANCE && distance / Math.max(1, elapsedMs) >= FLICK_SPEED;
  return distance >= threshold || flick ? !wasOpen : wasOpen;
}
