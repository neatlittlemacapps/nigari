import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Button } from './Button';

// The properties of a database's row, on its page between title and text
// (spec 035, T022; mockup frame 3): each property's name with its value beside
// it, one under the other, and those the database hides on row pages folded
// under a button that counts them. A description list, so a screen reader ties
// each value to its name. What a value draws, and how it is edited, is the
// caller's (database/EditableValue.tsx).
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type PropertyItem = { key: string; label: string; value: ReactNode };

export type PropertyListProps = {
  /** Names the list, read out: "Properties". */
  label: string;
  items: readonly PropertyItem[];
  folded?: readonly PropertyItem[];
  /** The button over the folded ones: "2 more properties". */
  more: { text: string; open: boolean; onToggle: () => void };
  /** On a phone: every line 44px high. */
  finger?: boolean;
  /** A name is a button that opens the property's menu. */
  menu?: { hint: string; open: (key: string, at: HTMLElement) => void };
  /** At the end: another property. */
  add?: { text: string; open: (at: HTMLElement) => void };
};

const nameLook = cva('flex w-editor-table-cell-min-width shrink-0 items-center text-sm text-text-muted', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-md' } },
});
const nameButton = cva(
  'flex w-full min-w-0 cursor-pointer items-center rounded-sm text-left hover:text-text-default hover:underline focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-xs' } } },
);
// The value starts level with its name and grows down from there.
const valueLook = cva('flex w-full min-w-0 items-center', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-md py-50' } },
});

const Arrow = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm">
    <path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
  </svg>
);

const Plus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export function PropertyList({ label, items, folded = [], more, finger = false, menu, add }: PropertyListProps) {
  const list = (some: readonly PropertyItem[]) => (
    <dl className="m-0 flex flex-col">
      {some.map((p) => (
        <div key={p.key} className="flex items-start gap-200">
          <dt className={nameLook({ finger })}>
            {menu ? (
              <button type="button" title={p.label} aria-haspopup="menu" aria-description={menu.hint} className={nameButton({ finger })} onClick={(e) => menu.open(p.key, e.currentTarget)}>
                <span className="truncate">{p.label}</span>
              </button>
            ) : (
              <span title={p.label} className="truncate">
                {p.label}
              </span>
            )}
          </dt>
          <dd className={valueLook({ finger })}>{p.value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <section aria-label={label} className="flex flex-col gap-50 border-b-(length:--border-width-hairline) border-border-default pb-200">
      {items.length > 0 && list(items)}
      {folded.length > 0 && (
        <div className="flex">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={<Arrow open={more.open} />} aria-expanded={more.open} onClick={more.onToggle}>
            {more.text}
          </Button>
        </div>
      )}
      {more.open && folded.length > 0 && list(folded)}
      {add && (
        <div className="flex">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={<Plus />} aria-haspopup="dialog" onClick={(e) => add.open(e.currentTarget)}>
            {add.text}
          </Button>
        </div>
      )}
    </section>
  );
}
