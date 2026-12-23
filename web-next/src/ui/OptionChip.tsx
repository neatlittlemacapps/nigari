import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Avatar, toneFor } from './Avatar';
import { inkClass, tintClass, type Hue } from './hues';

// One value picked from a list, wherever it stands: a cell, a group's heading,
// a row's page, a filter (spec 035, T006; FR-021). An option on its colour's
// wash, a person with their face, a row of another database with its symbol.
// web/ drew these in three places three ways (#1180, #1032, #1178).
//
// A name too long for its place is cut with an ellipsis; the whole name is its
// tooltip, and stays in the text, so it is read out whole.
//
// Owns its look: no className or style from where it is used.

export type OptionChipProps = { label: string } & (
  | { kind: 'option'; hue: Hue }
  | { kind: 'person'; id: string; picture?: string }
  /** `muted`: a row whose title is not known here. */
  | { kind: 'row'; symbol?: ReactNode; muted?: boolean }
);

const base = 'inline-flex h-button-height-xs min-w-0 max-w-full items-center gap-100 text-sm';

const row = cva(`${base} rounded-sm bg-hover px-200`, { variants: { muted: { true: 'text-text-muted', false: 'text-text-default' } } });

export function OptionChip(props: OptionChipProps) {
  const { label } = props;
  const name = <span className="truncate">{label}</span>;
  if (props.kind === 'option') {
    return (
      <span title={label} className={`${base} rounded-sm px-200 font-button ${tintClass[props.hue]} ${inkClass[props.hue]}`}>
        {name}
      </span>
    );
  }
  if (props.kind === 'person') {
    return (
      <span title={label} className={`${base} text-text-default`}>
        <Avatar name={label} picture={props.picture} tone={toneFor(props.id)} />
        {name}
      </span>
    );
  }
  return (
    <span title={label} className={row({ muted: !!props.muted })}>
      {props.symbol && (
        <span aria-hidden="true" className="flex shrink-0">
          {props.symbol}
        </span>
      )}
      {name}
    </span>
  );
}

/** Several chips on one line, or wrapping where there is room. What `max`
 *  leaves out is counted in `more`, already translated ("+3"). */
export function ChipRow({ children, more, wrap }: { children: ReactNode; more?: string; wrap?: boolean }) {
  return (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-100 ${wrap ? 'flex-wrap' : ''}`}>
      {children}
      {more && <span className="shrink-0 text-xs text-text-muted">{more}</span>}
    </span>
  );
}
