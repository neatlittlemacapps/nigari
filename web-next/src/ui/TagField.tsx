import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { cva } from 'class-variance-authority';
import { Floating } from './Floating';
import { inkFillClass, type Hue } from './hues';
import { Menu, MenuItem } from './Menu';
import { optionId, OptionList } from './OptionList';
import { TagChips, type Tag } from './TagChips';

// A page's tags as something to change (spec 037, T003), as web/ has them:
// chips, and a field after them that suggests the tags in use while it is
// typed in, so that a tag is not written a fourth way.
//
// - A chip's name opens its colour, which is the tag's everywhere in the
//   workspace; its × takes the tag off the page.
// - In the field: the arrow keys move through the suggestions; Enter, a comma
//   and Tab take the one marked, or else what is typed; an empty Tab moves on
//   and an empty Backspace takes the last tag off. Leaving it keeps what was
//   typed. Escape closes the suggestions, then is the page's.
//
// A reader's tags are TagChips alone. Owns its look: no className or style
// from where it is used, and every word is the caller's.

export type TagSuggestion = { tag: string; /** How many pages have it, or that it is much like what was typed. */ hint: string };

export type TagFieldProps = {
  tags: readonly Tag[];
  suggest: (draft: string) => readonly TagSuggestion[];
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  /** The colours, by the key the caller stores; `hue` null for the default. */
  colours: readonly { key: string; name: string; hue: Hue | null }[];
  onColour: (tag: string, key: string) => void;
  /** On a phone: larger controls, and the colours in a sheet. */
  finger?: boolean;
  labels: { field: string; placeholder: string; suggestions: string; colour: string; changeColour: string; remove: (tag: string) => string; back: string };
};

// As wide as what stands in it, its hint too, and never narrower than it was:
// one width for all cut the German hint off on a phone (#1706). A browser that
// cannot size a field by its text gives it its own width, which is wider.
const input = cva('field-sizing-content min-w-editor-table-cell-min-width max-w-full rounded-sm border-(length:--border-width-hairline) border-transparent bg-transparent px-100 font-sans text-text-default outline-none placeholder:text-text-muted hover:bg-hover focus:border-accent-default', {
  // 16px on a phone: iOS zooms into a field with smaller text.
  variants: { finger: { true: 'h-button-height-finger text-lg', false: 'h-button-height-sm text-sm' } },
});

export function TagField({ tags, suggest, onAdd, onRemove, colours, onColour, finger = false, labels }: TagFieldProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [marked, setMarked] = useState(0);
  // The tag whose colour is picked, and its chip. Kept while the menu closes.
  const [colouring, setColouring] = useState<{ tag: Tag; at: HTMLElement } | null>(null);
  const [menu, setMenu] = useState(false);
  const hits = open ? suggest(draft) : [];
  const hit = hits[marked];
  const add = (tag: string) => {
    setDraft('');
    setMarked(0);
    if (tag.trim()) onAdd(tag);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault();
      setMarked((i) => (i + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter' || e.key === ',' || (e.key === 'Tab' && !e.shiftKey)) {
      // Tab through the page takes no tag nobody typed for.
      const pick = e.key === 'Tab' && !draft.trim() ? undefined : hit?.tag;
      if (!pick && !draft.trim()) {
        if (e.key !== 'Tab') e.preventDefault();
        return;
      }
      e.preventDefault();
      add(pick ?? draft);
    } else if (e.key === 'Escape' && hits.length) {
      // Only the suggestions close: a row's page beside its table stays.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Backspace' && !draft && tags.length) onRemove(tags[tags.length - 1].name);
  };
  return (
    <div className="flex flex-wrap items-center gap-100">
      <TagChips
        tags={tags}
        finger={finger}
        edit={{
          remove: labels.remove,
          changeColour: labels.changeColour,
          onRemove: (tag) => {
            onRemove(tag);
            // The chip had the focus and goes.
            field.current?.focus();
          },
          onColour: (tag, at) => {
            setColouring({ tag, at });
            setMenu(true);
          },
        }}
      />
      <input
        ref={field}
        role="combobox"
        aria-label={labels.field}
        aria-expanded={hits.length > 0}
        aria-autocomplete="list"
        aria-controls={hits.length ? id : undefined}
        aria-activedescendant={hit ? optionId(id, hit.tag) : undefined}
        autoComplete="off"
        value={draft}
        placeholder={labels.placeholder}
        className={input({ finger })}
        onChange={(e) => {
          setDraft(e.target.value);
          setOpen(true);
          setMarked(0);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          setOpen(false);
          // The window lost the focus, not the field.
          if (document.activeElement !== field.current) add(draft);
        }}
      />
      <Floating open={hits.length > 0} side="bottom" anchor={() => field.current?.getBoundingClientRect() ?? null} onDismiss={() => setOpen(false)}>
        <OptionList
          id={id}
          label={labels.suggestions}
          groups={[{ label: labels.suggestions, options: hits.map((h) => ({ key: h.tag, label: h.tag, icon: '#', hint: h.hint })) }]}
          active={hit?.tag ?? null}
          onActivate={(tag) => setMarked(hits.findIndex((h) => h.tag === tag))}
          onPick={add}
          empty=""
        />
      </Floating>
      {colouring && (
        <Menu
          open={menu}
          sheet={finger}
          label={labels.colour}
          title={`#${colouring.tag.name}`}
          backLabel={labels.back}
          anchor={() => colouring.at.getBoundingClientRect()}
          onClose={() => setMenu(false)}
          onClosed={() => colouring.at.focus()}
        >
          {colours.map((c) => (
            <MenuItem
              key={c.key}
              icon={c.hue && <span className={`size-button-icon-size-sm rounded-full ${inkFillClass[c.hue]}`} />}
              label={c.name}
              checked={c.key === colouring.tag.colour}
              onClick={() => {
                setMenu(false);
                onColour(colouring.tag.name, c.key);
              }}
            />
          ))}
        </Menu>
      )}
    </div>
  );
}

