import { useEffect, useState, type RefObject } from 'react';

// Whether the pointer is on an element, by the page's own enter and leave and
// not React's: for React the pointer on a menu or a panel opened from in it is
// still in it, and one that closes under the pointer says nothing, so what
// shows under the pointer stayed until it had come and gone (#1622).

/** `on`: listens at all. `touchStays`: a finger that is lifted has not left,
 *  so what a tap showed can be tapped. */
export function useOver(ref: RefObject<HTMLElement>, { on = true, touchStays = false }: { on?: boolean; touchStays?: boolean } = {}): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const enter = () => setOver(true);
    const leave = (e: PointerEvent) => (!touchStays || e.pointerType === 'mouse') && setOver(false);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      setOver(false);
    };
  }, [ref, on, touchStays]);
  return over;
}
