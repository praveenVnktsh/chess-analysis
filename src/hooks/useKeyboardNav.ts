import { startTransition, useEffect, useRef } from 'react';

export interface KeyboardNavHandlers {
  prev: () => void;
  next: () => void;
  first: () => void;
  last: () => void;
  flip?: () => void;
}

/** Arrow-key navigation: left/right step, up = first, down = last, "f" flips. Ignores typing in inputs. */
export function useKeyboardNav(handlers: KeyboardNavHandlers, enabled = true): void {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const h = ref.current;
      let action: (() => void) | undefined;
      switch (e.key) {
        case 'ArrowLeft': action = h.prev; break;
        case 'ArrowRight': action = h.next; break;
        case 'ArrowUp': action = h.first; break;
        case 'ArrowDown': action = h.last; break;
        case 'f': case 'F': action = h.flip; break;
        default: break;
      }
      if (!action) return;
      e.preventDefault();
      // Non-urgent update: a native keydown listener would otherwise give each step SyncLane priority,
      // and fast key bursts chain synchronous commits ("Maximum update depth exceeded").
      startTransition(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
