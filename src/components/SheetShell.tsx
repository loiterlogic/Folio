import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useBackHandler } from '../utils/backButton';

interface SheetShellProps {
  /** Accessible name for the dialog. */
  label: string;
  onClose: () => void;
  /** Extra classes applied to the panel (max-height, padding, etc.). */
  panelClassName?: string;
  /** Hide the grab handle (e.g. on sm+ where the sheet becomes a centred card). */
  handleClassName?: string;
  children: React.ReactNode;
  /** z-index override for sheets stacked above other sheets. */
  zIndex?: number;
}

/** Distance past which releasing the handle dismisses the sheet. */
const DISMISS_DISTANCE = 96;
/** Fling velocity (px/ms) that dismisses regardless of distance. */
const DISMISS_VELOCITY = 0.5;
/** Enter/exit durations kept in sync with the CSS transition below. */
const EXIT_MS = 180;

/**
 * Shared bottom-sheet shell.
 *
 * Fixes three things the previous per-sheet markup got wrong:
 *  1. No entrance animation — sheets used to pop in with zero motion.
 *  2. No exit animation — closing was an instant unmount.
 *  3. A decorative grab handle that could not actually be dragged (a false
 *     affordance). The handle now tracks the finger with rubber-banding and
 *     dismisses on distance or fling.
 */
export const SheetShell: React.FC<SheetShellProps> = ({
  label,
  onClose,
  panelClassName = '',
  handleClassName = '',
  children,
  zIndex = 50,
}) => {
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    startY: number;
    startedAt: number;
    lastY: number;
    lastAt: number;
  }>({ active: false, startY: 0, startedAt: 0, lastY: 0, lastAt: 0 });

  // Enter on the next frame so the browser has a chance to paint the
  // off-screen starting state first; otherwise the transition never runs.
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setVisible(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
    setVisible(false);
    window.setTimeout(onClose, EXIT_MS);
  }, [closing, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestClose]);

  // Android back closes the sheet instead of leaving the page behind it.
  useBackHandler(true, () => {
    requestClose();
    return true;
  });

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      active: true,
      startY: event.clientY,
      startedAt: performance.now(),
      lastY: event.clientY,
      lastAt: performance.now(),
    };
    setDragging(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active) return;
    const delta = event.clientY - drag.startY;
    drag.lastY = event.clientY;
    drag.lastAt = performance.now();
    // Rubber-band upward drags so the sheet feels attached to the finger
    // without detaching from the top edge.
    setDragY(delta > 0 ? delta : delta * 0.22);
  };

  const finishDrag = () => {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    setDragging(false);

    const elapsed = Math.max(1, performance.now() - drag.startedAt);
    const velocity = (drag.lastY - drag.startY) / elapsed;

    if (dragY > DISMISS_DISTANCE || velocity > DISMISS_VELOCITY) {
      requestClose();
      return;
    }
    setDragY(0);
  };

  const translate = closing ? '100%' : visible ? `${dragY}px` : '100%';

  return (
    <div
      className="fixed inset-0 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs transition-opacity duration-200 ease-out"
      style={{ zIndex, opacity: visible && !closing ? 1 : 0 }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        style={{
          transform: `translate3d(0, ${translate}, 0)`,
          transition: dragging
            ? 'none'
            : `transform ${closing ? EXIT_MS : 280}ms cubic-bezier(0.16, 1, 0.3, 1)`,
        }}
        className={`w-full max-w-md bg-white dark:bg-[#171A19] border-t sm:border border-black/[0.06] dark:border-white/[0.08] shadow-2xl ${panelClassName}`}
      >
        <div
          className={`flex justify-center pt-2.5 pb-1 touch-none cursor-grab active:cursor-grabbing ${handleClassName}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <span
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/15"
          />
        </div>
        {children}
      </div>
    </div>
  );
};
