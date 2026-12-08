import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';

// A list of choices driven from somewhere else (spec 033, T037): the editor's
// slash menu. Focus stays in the editor while the person types to filter and
// moves with the arrow keys there; the editor names the active option with
// aria-activedescendant (optionId), so a screen reader follows it. A press
// picks an option; hovering makes it the active one.
//
// Not a Menu: a menu takes focus, and the text being typed would go to it.
// Owns its look: no className or style from where it is used.

export type Option = {
  key: string;
  /** Already translated. */
  label: string;
  icon: ReactNode;
  /** A Markdown shortcut that makes the same block, shown muted (`#`). */
  hint?: string;
};

export type OptionGroup = {
  /** Already translated. */
  label: string;
  options: Option[];
};

export type OptionListProps = {
  id: string;
  /** What the list offers, already translated. */
  label: string;
  groups: OptionGroup[];
  active: string | null;
  onActivate: (key: string) => void;
  onPick: (key: string) => void;
  /** Shown when no option is left, already translated. */
  empty: string;
};

/** The id of an option's element, for aria-activedescendant. */
export const optionId = (listId: string, key: string) => `${listId}-${key}`;

const option = cva(
  'flex h-button-height-md cursor-pointer items-center gap-200 rounded-sm px-150 text-md text-text-default',
  { variants: { active: { true: 'bg-hover', false: '' } } },
);

export function OptionList({ id, label, groups, active, onActivate, onPick, empty }: OptionListProps) {
  const shown = groups.filter((g) => g.options.length > 0);
  return (
    // A listbox must hold options (axe, aria-required-children): with none
    // left, the same box is a status that says so, read out as it changes.
    <div
      id={id}
      role={shown.length > 0 ? 'listbox' : undefined}
      aria-label={shown.length > 0 ? label : undefined}
      className="flex w-popover-width flex-col gap-50 p-100"
    >
      {shown.length === 0 && (
        <p role="status" className="px-150 py-100 text-sm text-text-muted">
          {empty}
        </p>
      )}
      {shown.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="flex flex-col">
          <span aria-hidden="true" className="px-150 pt-100 pb-50 font-mono text-2xs tracking-label text-text-muted uppercase">
            {group.label}
          </span>
          {group.options.map((o) => (
            <div
              key={o.key}
              id={optionId(id, o.key)}
              role="option"
              aria-selected={o.key === active}
              className={option({ active: o.key === active })}
              // The editor keeps its focus and caret: the press picks, it does
              // not move focus here.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => onActivate(o.key)}
              onClick={() => onPick(o.key)}
            >
              <span aria-hidden="true" className="flex size-menu-icon-size items-center justify-center text-text-muted">
                {o.icon}
              </span>
              <span className="mr-auto">{o.label}</span>
              {o.hint && (
                <span aria-hidden="true" className="font-mono text-xs text-text-muted">
                  {o.hint}
                </span>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
