import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { scrollParent } from '../../../web/src/dragScroll';
import { Card, type CardContent, type CardNaming } from './Card';
import { besideIn } from './tableGrid';

// A database's rows as cards in lines (spec 036, T025): as many beside each
// other as fit, one on a phone, all as wide and those of a line as high.
//
// One Tab stop: the arrow keys go from card to card, Home and End to a line's
// ends, with Ctrl/⌘ to the gallery's. Tab goes on through what the card in use
// has besides its name, Escape back to the name.
//
// Above 200 cards only those near the screen are drawn; of the others stands an
// empty space of the height they had. The one in use stays, and so do the one
// that is named and the one that is open.
//
// The cards stand next to one another in the page, not in lines of their own:
// a card that moves up a line stays the same element, with the menu or the
// editor that is open on it. Their width is an attribute (<svg width>), not a
// style: it is what the screen leaves, and no token can hold it.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type GalleryProps<R> = {
  label: string;
  /** The same list while nothing changed. */
  rows: readonly R[];
  cardKey: (row: R) => string;
  /** What a card shows; the same function while nothing it reads changed. */
  card: (row: R) => CardContent;
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: (row: R) => string; open: (row: R, at: HTMLElement) => void };
  /** The card whose name is a field: a new one, or Rename. */
  naming?: CardNaming & { card: string };
  /** The card whose page is open beside it. */
  current?: string;
  finger?: boolean;
};

const WINDOW_ABOVE = 200;
const FIRST = 40;
/** How narrow a card may get; web/'s. */
const NARROWEST = 200;
// Used only until a card has been drawn and measured.
const GUESS = 240;

const CONTROLS = 'a[href], button:not([disabled]):not([aria-hidden=true])';

export function Gallery<R>({ label, rows, cardKey, card, onOpen, menu, naming, current, finger = false }: GalleryProps<R>) {
  const root = useRef<HTMLDivElement>(null);
  const index = useMemo(
    () => new Map(rows.map((r, i) => [cardKey(r), i])),
    // cardKey is the caller's function and may be new on each of its renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows],
  );

  // How many fit beside each other, and how wide that makes them.
  const [fit, setFit] = useState<{ per: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    const measure = () => {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const room = el.getBoundingClientRect().width;
      if (!room) return;
      const per = Math.max(1, Math.floor((room + gap) / (NARROWEST + gap)));
      // Rounded down, or the last of a line would not fit in it.
      const width = Math.floor(((room - (per - 1) * gap) / per) * 10) / 10;
      setFit((was) => (was?.per === per && was.width === width ? was : { per, width }));
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // ---- what is near the screen ----

  const windowed = rows.length > WINDOW_ABOVE;
  // Windowing can start under someone's eyes, when the 201st row arrives: what
  // is drawn stays until the observer has said where it is.
  const all = useRef(!windowed);
  const [near, setNear] = useState<ReadonlySet<string> | null>(null);
  const [watch, setWatch] = useState<IntersectionObserver | null>(null);
  const heights = useRef(new Map<string, number>());
  const usual = useRef(GUESS);
  useEffect(() => {
    if (!windowed) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const { height } = e.boundingClientRect;
          const { card, drawn } = (e.target as HTMLElement).dataset;
          if (drawn !== undefined && height) heights.current.set(card!, (usual.current = height));
        }
        setNear((was) => {
          const now = new Set(was);
          for (const e of entries) now[e.isIntersecting ? 'add' : 'delete']((e.target as HTMLElement).dataset.card!);
          return now;
        });
      },
      { root: scrollParent(root.current!), rootMargin: '100% 0px' },
    );
    setWatch(io);
    return () => {
      io.disconnect();
      setWatch(null);
      setNear(null);
      all.current = true;
    };
  }, [windowed]);
  // A card of another width has another height.
  const per = fit?.per ?? 1;
  useLayoutEffect(() => heights.current.clear(), [per]);

  // ---- one Tab stop ----

  const [saved, setSaved] = useState<string | null>(null);
  // Where the card in use stood, for the one that takes its place.
  const lastIndex = useRef(0);
  const at = saved !== null && index.has(saved) ? saved : rows.length ? cardKey(rows[Math.min(lastIndex.current, rows.length - 1)]) : null;
  const boxOf = (key: string | null) => (key === null ? null : root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(key)}"]`));
  const wanted = useRef<string | null>(null);
  const held = useRef<HTMLElement | null>(null);
  const stop = useRef<string | null>(null);
  /** Puts a card's controls in the tab order, or takes them out: what a card
   *  shows is the caller's, so this is done to what is drawn (as in Table). */
  const reach = useRef((box: Element | null | undefined) => {
    if (!box) return;
    const to = (box as HTMLElement).dataset.card === stop.current ? 0 : -1;
    for (const c of box.querySelectorAll<HTMLElement>(CONTROLS)) if (c.tabIndex !== to) c.tabIndex = to;
  }).current;
  useLayoutEffect(() => {
    const seen = new MutationObserver((changes) => {
      const boxes = new Set<Element>();
      for (const c of changes) {
        const own = (c.target as Element).closest('[data-card]');
        if (own) boxes.add(own);
        else for (const n of c.addedNodes) if (n instanceof HTMLElement && n.dataset.card !== undefined) boxes.add(n);
      }
      boxes.forEach(reach);
    });
    seen.observe(root.current!, { childList: true, subtree: true, attributes: true, attributeFilter: ['tabindex', 'href', 'disabled'] });
    return () => seen.disconnect();
  }, [reach]);
  useLayoutEffect(() => {
    if (stop.current !== at) {
      const was = stop.current;
      stop.current = at;
      reach(boxOf(was));
      reach(boxOf(at));
    }
    const to = wanted.current;
    wanted.current = null;
    if (to !== null) boxOf(to)?.querySelector('a')?.focus();
    // Drawing took the focus: its card is gone. As in Table it goes to the one
    // that took its place, and nothing scrolls.
    else if (held.current && document.activeElement === document.body) {
      const back = held.current.isConnected ? held.current : boxOf(at)?.querySelector('a');
      held.current = null;
      back?.focus({ preventScroll: true });
    } else if (held.current && !held.current.isConnected) held.current = null;
    if (saved !== null && saved !== at) setSaved(at);
    if (at !== null) lastIndex.current = index.get(at)!;
  });

  /** The card an event is in; none for what a card opened elsewhere on the
   *  page, whose events come through here too (React's tree). */
  const cardOf = (target: EventTarget) => {
    const box = (target as Element).closest<HTMLElement>('[data-card]');
    return box && root.current?.contains(box) ? box : null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    const box = cardOf(target);
    // In a card's name field the keys are the field's.
    if (!box || e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.shiftKey || target.closest('input, textarea')) return;
    if (e.key === 'Escape' && !target.closest('a')) {
      e.preventDefault();
      box.querySelector('a')?.focus();
      return;
    }
    const to = besideIn(index.get(box.dataset.card!) ?? 0, per, rows.length, e.key, e.ctrlKey || e.metaKey);
    if (to === null) return;
    e.preventDefault();
    if (!rows[to]) return;
    wanted.current = cardKey(rows[to]);
    setSaved(wanted.current);
  };

  return (
    <div
      ref={root}
      role={rows.length ? 'list' : undefined}
      aria-label={rows.length ? label : undefined}
      className="flex min-w-0 flex-wrap gap-300"
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const box = cardOf(e.target);
        if (!box) return;
        held.current = e.target as HTMLElement;
        if (box.dataset.card !== at) setSaved(box.dataset.card!);
      }}
      onBlur={(e) => {
        if (e.target.isConnected) held.current = null;
      }}
    >
      {fit &&
        rows.map((r, i) => {
          const key = cardKey(r);
          const named = naming?.card === key ? naming : undefined;
          const drawn = !windowed || key === at || !!named || key === current || (near ? near.has(key) : all.current || i < FIRST);
          return (
            <Item
              key={key}
              row={r}
              id={key}
              width={fit.width}
              drawn={drawn}
              height={drawn ? 0 : heights.current.get(key) ?? usual.current}
              place={windowed ? i + 1 : undefined}
              total={windowed ? rows.length : undefined}
              watch={watch}
              card={card}
              onOpen={onOpen}
              menu={menu}
              naming={named}
              current={key === current}
              finger={finger}
            />
          );
        })}
    </div>
  );
}

type ItemProps<R> = {
  card: GalleryProps<R>['card'];
  onOpen: GalleryProps<R>['onOpen'];
  menu: GalleryProps<R>['menu'];
  row: R;
  id: string;
  width: number;
  drawn: boolean;
  /** Of the empty space, while it is not drawn. */
  height: number;
  /** Which of how many, where not all are drawn. */
  place?: number;
  total?: number;
  watch: IntersectionObserver | null;
  naming?: CardNaming;
  current: boolean;
  finger: boolean;
};

function ItemOf<R>({ row, id, width, drawn, height, place, total, watch, card, onOpen, menu, naming, current, finger }: ItemProps<R>) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    watch?.observe(el);
    return () => watch?.unobserve(el);
  }, [watch]);
  return (
    <div ref={box} role={drawn ? 'listitem' : undefined} aria-hidden={!drawn || undefined} aria-posinset={drawn ? place : undefined} aria-setsize={drawn ? total : undefined} data-card={id} data-row={id} data-drawn={drawn ? '' : undefined}>
      <svg width={width} height="0" aria-hidden="true" className="block" />
      {drawn ? (
        // No width of its own: a long name would stretch it past the others.
        <div className="grid h-full w-0 min-w-full">
          <Card {...card(row)} onOpen={onOpen && ((e) => onOpen(row, e))} menu={menu && { label: menu.label(row), open: (at) => menu.open(row, at) }} naming={naming} current={current} finger={finger} />
        </div>
      ) : (
        <svg width="1" height={height} aria-hidden="true" className="block" />
      )}
    </div>
  );
}
// Moving the focus one card on must not draw five thousand.
const Item = memo(ItemOf) as typeof ItemOf;
