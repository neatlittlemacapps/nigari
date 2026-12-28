import { useRef, useState, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { ChoiceEditor, EditorPanel, type ChoiceGroup } from './ValueEditor';

// One bar for everything that narrows and orders a view (spec 035, T027; plan
// R8; the owner's "I want a filter bar like notion"): the sort first, a
// ChipPopover for each filter, + Filter, and at the end, only while there is
// something to undo or save, Reset and Save for everyone. It wraps on a wide
// screen; on a phone (`finger`) it is one line that scrolls sideways.
//
// It knows nothing of properties: database/DatabaseFilterBar.tsx fills it. It
// owns its look: no className or style from where it is used, and every string
// is the caller's, already translated.

export type FilterBarProps = {
  label: string;
  /** The sort's chip; parted from the filters by a line. */
  sort?: ReactNode;
  /** The filters' chips. */
  children?: ReactNode;
  add: {
    label: string;
    searchLabel: string;
    empty: string;
    more: (count: number) => string;
    groups: ChoiceGroup[];
    /** Called once the list has closed and given the focus back, so a panel
     *  the choice opens can take it. */
    onPick: (key: string) => void;
    doneLabel: string;
  };
  /** Only while something here differs from what everyone sees. */
  own?: OwnChanges;
  finger?: boolean;
  /** With `finger`, where the page around it already leaves the margins. */
  flush?: boolean;
};

export type OwnChanges = {
  /** Whose these are: "Only you see these changes". */
  label: string;
  resetLabel: string;
  onReset: () => void;
  /** Left out for someone who may not. */
  save?: { label: string; busy: boolean; onSave: () => void };
};

const bar = cva('flex items-center gap-100', {
  variants: {
    // Room for a focus ring, which the scroller would cut.
    finger: { true: 'overflow-x-auto py-50', false: 'flex-wrap' },
    flush: { true: '', false: '' },
  },
  compoundVariants: [{ finger: true, flush: false, class: 'px-400' }],
});

export function FilterBar({ label, sort, children, add, own, finger = false, flush = false }: FilterBarProps) {
  const [adding, setAdding] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const picked = useRef<string | null>(null);
  return (
    <div role="group" aria-label={label} className={bar({ finger, flush })}>
      {sort}
      {sort && <span aria-hidden="true" className="h-button-icon-size-md w-(--border-width-hairline) shrink-0 bg-border-default" />}
      {children}
      <span className="flex shrink-0">
        <Button ref={button} emphasis="low" size={finger ? 'finger' : 'sm'} icon={PLUS} aria-haspopup="dialog" aria-expanded={adding} data-add-filter="" onClick={() => setAdding(true)}>
          {add.label}
        </Button>
      </span>
      <EditorPanel
        open={adding}
        onClose={() => setAdding(false)}
        onClosed={() => {
          const key = picked.current;
          picked.current = null;
          if (key !== null) add.onPick(key);
        }}
        from={button}
        sheet={finger}
        label={add.label}
        doneLabel={add.doneLabel}
      >
        <ChoiceEditor
          label={add.label}
          groups={add.groups}
          multiple={false}
          searchLabel={add.searchLabel}
          empty={add.empty}
          more={add.more}
          finger={finger}
          onPick={(key) => {
            picked.current = key;
            setAdding(false);
          }}
        />
      </EditorPanel>
      {own && (
        <span className="ml-auto flex shrink-0">
          <OwnButtons {...own} finger={finger} />
        </span>
      )}
    </div>
  );
}

/** Reset and Save for everyone. A phone's sheet repeats them under the filter
 *  it changes, where the end of the bar is off the screen: with `wide` they
 *  share its width, under the line that says whose changes these are. */
export function OwnButtons({ label, resetLabel, onReset, save, finger = false, wide = false }: OwnChanges & { finger?: boolean; wide?: boolean }) {
  const size = finger ? 'finger' : 'sm';
  const buttons = (
    <>
      <Button emphasis={wide ? 'medium' : 'low'} size={size} onClick={onReset}>
        {resetLabel}
      </Button>
      {save && (
        <Button emphasis={wide ? 'medium' : 'low'} tone="primary" size={size} disabled={save.busy} focusableWhenDisabled onClick={save.onSave}>
          {save.label}
        </Button>
      )}
    </>
  );
  if (!wide) {
    return (
      <span role="group" aria-label={label} className="flex shrink-0 gap-50">
        {buttons}
      </span>
    );
  }
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-100 border-t-(length:--border-width-hairline) border-border-default pt-100">
      <span aria-hidden="true" className="px-150 text-sm text-text-muted">
        {label}
      </span>
      <div className="flex flex-wrap gap-100">{buttons}</div>
    </div>
  );
}

const PLUS = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
