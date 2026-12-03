import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { getWordSwipeAxis, getWordTrayOffset, settleWordSwipe } from '../utils/wordSwipe';

interface WordDrag {
  pointerId: number;
  x: number;
  y: number;
  startedAt: number;
  wasOpen: boolean;
  dragging: boolean;
}

export function useWordSwipe(isOpen: boolean, width: number, onOpenChange: (open: boolean) => void) {
  const dragRef = useRef<WordDrag | null>(null);
  const suppressClickRef = useRef(false);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      wasOpen: isOpen,
      dragging: false,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    if (!drag.dragging) {
      const axis = getWordSwipeAxis(dx, event.clientY - drag.y);
      if (axis === 'vertical') dragRef.current = null;
      if (axis !== 'horizontal') return;
      drag.dragging = true;
      event.currentTarget.dataset.dragging = '';
      // Until intent is known, leave capture alone so native button taps and scrolling win.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    // Updating only the tray's transform avoids rendering the row/list on every move.
    event.currentTarget.style.setProperty('--word-tray-offset', `${getWordTrayOffset(drag.wasOpen, dx, width)}px`);
  }

  function finish(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (drag.dragging) {
      delete event.currentTarget.dataset.dragging;
      event.currentTarget.style.removeProperty('--word-tray-offset');
    }
    if (cancelled) return;

    const dx = event.clientX - drag.x;
    if (!drag.dragging && getWordSwipeAxis(dx, event.clientY - drag.y) !== 'horizontal') return;
    // A captured drag can still synthesize a click; the next real press resets this flag.
    suppressClickRef.current = true;
    const next = settleWordSwipe(drag.wasOpen, dx, event.timeStamp - drag.startedAt);
    if (next !== drag.wasOpen) onOpenChange(next);
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => finish(event, false),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => finish(event, true),
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => {
      // A mouse can leave before we acquire capture; don't reuse that stale press on re-entry.
      if (event.pointerType === 'mouse' && !dragRef.current?.dragging) finish(event, true);
    },
    onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => {
      if (event.target === event.currentTarget) finish(event, true);
    },
    onClickCapture: (event: MouseEvent<HTMLDivElement>) => {
      if (event.detail === 0 || !suppressClickRef.current) return;
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
