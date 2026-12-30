import { useLayoutEffect, useMemo, useState, type MutableRefObject, type ReactNode } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';

// What is on its way under the pointer: a board's card, a calendar's row. Base
// UI places it, from a point that moves, so no position is written here. A
// tooltip, since it takes no focus.

/** Where it is, to begin with, and how wide it was. */
export type CarriedFrom = { width: number; x: number; y: number };
/** Moves it there. */
export type Follow = MutableRefObject<((x: number, y: number) => void) | null>;

export function Carried({ from, follow, children }: { from: CarriedFrom; follow: Follow; children: ReactNode }) {
  const [at, setAt] = useState({ x: from.x, y: from.y });
  useLayoutEffect(() => {
    follow.current = (x, y) => setAt({ x, y });
    return () => {
      follow.current = null;
    };
  }, [follow]);
  const anchor = useMemo(() => ({ getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }), [at]);
  return (
    <Tooltip.Root open>
      <Tooltip.Portal>
        <Tooltip.Positioner anchor={anchor} side="bottom" align="start" sideOffset={0} collisionAvoidance={{ side: 'none', align: 'none' }} className="pointer-events-none z-(--popover-layer)">
          <Tooltip.Popup data-carried="" aria-hidden="true">
            {/* As wide as it was: a table's width is a number, as the board's. */}
            <table role="presentation" width={from.width} className="table-fixed border-collapse">
              <tbody>
                <tr>
                  <td className="p-0">{children}</td>
                </tr>
              </tbody>
            </table>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
