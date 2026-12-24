import { createContext, type MutableRefObject } from 'react';

/** Within a ui/Peek: what lies over its page and closes before the row does
 *  (ui/SidePanel's `over`). Only the Peek can say what an Escape is for: the
 *  focus may be on its bar, or on nothing, while comments cover the page. */
export const PeekEscape = createContext<MutableRefObject<(() => void) | null> | null>(null);
