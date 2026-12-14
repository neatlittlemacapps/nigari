import { useSyncExternalStore } from 'react';
import type { Target } from '../../../web/src/dropTarget';
import type { DropEdge } from '../ui/DropLine';

// What a block drag shows while it runs (T062): which blocks are dragged
// (dimmed in place, mockup C4) and where the line is. A store rather than
// React state in the editor: a block asks only about itself, so a line that
// moves draws again the block it leaves and the one it reaches, not the page.

type Drag = { ids: readonly string[]; target: Target | null };

let drag: Drag | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

export function setDrag(next: Drag | null) {
  drag = next;
  for (const f of listeners) f();
}

export const currentDrag = () => drag;

/** The block is being dragged. */
export function useDragged(id: string): boolean {
  return useSyncExternalStore(subscribe, () => !!drag?.ids.includes(id));
}

/** The edge of this block the line stands at, if it is there. */
export function useDropEdge(id: string): DropEdge | null {
  return useSyncExternalStore(subscribe, () => {
    const t = drag?.target;
    if (!t || t.id !== id) return null;
    if (t.kind === 'before') return 'top';
    if (t.kind === 'after') return 'bottom';
    if (t.kind === 'beside') return t.edge;
    return null;
  });
}

/** The edge of a layout's column the line stands at, for a new column. */
export function useColumnDrop(groupId: string | undefined, index: number, count: number): DropEdge | null {
  return useSyncExternalStore(subscribe, () => {
    const t = drag?.target;
    if (!t || t.kind !== 'column' || t.id !== groupId) return null;
    if (t.at === index) return 'left';
    if (t.at === count && index === count - 1) return 'right';
    return null;
  });
}
