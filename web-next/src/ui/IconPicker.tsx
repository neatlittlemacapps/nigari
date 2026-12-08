import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Tabs } from '@base-ui/react/tabs';
import { Input } from '@base-ui/react/input';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Radio } from '@base-ui/react/radio';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { HUE_ORDER, inkClass, inkFillClass, tintClass, type Hue } from './hues';
import { iconRef, parseSymbol } from './symbol';
import { useLucide } from './lucide';

// A symbol picker (spec 033, T046; the owner's mockup of 2026-12-08): a
// button showing the symbol, which opens a panel with an Emoji and an Icons
// tab, a search, the icon's colour and, where the caller has one, a
// background colour. The symbol is stored as ui/symbol.ts reads it: an emoji,
// or "lucide:Name[:hue]", the page icon's own form, so a page icon can use
// this picker too. Colours are the nine hues (ui/hues.ts), from tokens, light
// and dark.
//
// Keyboard: the button opens the panel with focus in the search; Tab moves to
// the tabs, the grid (one Tab stop, the arrow keys move in it), the colours
// (a radio group each) and Remove; Escape closes it and focus returns to the
// button (Base UI's popover). Owns its look: no className or style from where
// it is used, and no English of its own: every word arrives in `labels`.

export type IconPickerLabels = {
  /** The button's name, read out and shown as its tooltip. */
  open: string;
  /** The panel's name. */
  panel: string;
  emoji: string;
  icons: string;
  search: string;
  /** Shown when the search finds nothing. */
  none: string;
  iconColour: string;
  /** The colour choice that is no colour: the text colour for an icon, the
   *  plain surface for a background. */
  noColour: string;
  remove: string;
  /** Each hue's name, for the swatches. */
  hues: Record<Hue, string>;
};

export type IconPickerProps = {
  /** The stored symbol (ui/symbol.ts); empty for none. */
  value: string;
  onPick: (value: string) => void;
  /** Offers Remove when set. */
  onRemove?: () => void;
  /** A background colour to pick beside the symbol (a callout's). */
  background?: { label: string; value?: Hue; onPick: (hue: Hue | undefined) => void };
  /** Only shows the symbol: a reader cannot change it. */
  readOnly?: boolean;
  labels: IconPickerLabels;
};

/** Draws a stored symbol at the size of a line of body text. */
export function SymbolGlyph({ value }: { value: string }) {
  const sym = parseSymbol(value);
  const lucide = useLucide();
  if (sym.kind === 'emoji') return <span className="text-lg leading-none">{sym.emoji}</span>;
  if (sym.kind === 'none') return null;
  const Icon = lucide?.icons[sym.name];
  // Until the set is in, an empty box of the icon's size, so nothing jumps.
  if (!Icon) return <span className="size-button-icon-size-md" />;
  return <Icon className={['size-button-icon-size-md', sym.hue ? inkClass[sym.hue] : 'text-text-default'].join(' ')} aria-hidden="true" />;
}

const tab = cva(
  [
    'h-button-height-xs px-button-padding-x-sm rounded-button text-sm cursor-pointer',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: {
        true: 'bg-surface-raised text-text-default',
        false: 'bg-transparent text-text-muted hover:text-text-default',
      },
    },
  },
);

const swatch = cva(
  [
    'flex items-center justify-center size-button-height-xs rounded-full cursor-pointer',
    'border-(length:--border-width-hairline) border-border-default',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)',
    'data-checked:outline-(length:--focus-width) data-checked:outline-solid data-checked:outline-primary data-checked:outline-offset-(length:--focus-offset)',
  ],
);

const dotOf = (fills: Record<Hue, string>) =>
  Object.fromEntries(HUE_ORDER.map((h) => [h, `size-button-icon-size-sm rounded-full ${fills[h]}`])) as Record<Hue, string>;
const dot = { ink: dotOf(inkFillClass), tint: dotOf(tintClass) };

/** A row of colours, one of which is chosen: the nine hues after "none". */
function Swatches({
  label,
  value,
  onPick,
  fill,
  labels,
}: {
  label: string;
  value: Hue | undefined;
  onPick: (hue: Hue | undefined) => void;
  /** ink: a full colour (an icon's); tint: a wash (a background's). */
  fill: 'ink' | 'tint';
  labels: IconPickerLabels;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-100">
      <span id={id} className="text-xs text-text-muted">
        {label}
      </span>
      <RadioGroup
        aria-labelledby={id}
        value={value ?? 'none'}
        onValueChange={(v) => onPick(v === 'none' ? undefined : (v as Hue))}
        className="flex flex-wrap gap-100"
      >
        <Radio.Root value="none" aria-label={labels.noColour} title={labels.noColour} className={swatch()}>
          <span className="size-button-icon-size-sm rounded-full bg-surface-default" />
        </Radio.Root>
        {HUE_ORDER.map((h) => (
          <Radio.Root key={h} value={h} aria-label={labels.hues[h]} title={labels.hues[h]} className={swatch()}>
            <span className={dot[fill][h]} />
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}

type Choice = { value: string; name: string };

/** The grid of choices: one Tab stop, the arrow keys move in it. */
function Grid({ choices, current, onPick, none }: { choices: Choice[]; current: string; onPick: (v: string) => void; none: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = choices.findIndex((c) => c.value === current);
  const [active, setActive] = useState(Math.max(0, selected));
  const at = Math.min(active, Math.max(0, choices.length - 1));
  // Up and down move by a row: as many choices as sit on the first line,
  // read from the screen, since the panel narrows on a small one.
  const columns = () => {
    const top = refs.current[0]?.offsetTop;
    return Math.max(1, refs.current.filter((el) => el && el.offsetTop === top).length);
  };
  const move = (e: KeyboardEvent, to: number) => {
    e.preventDefault();
    const next = Math.max(0, Math.min(choices.length - 1, to));
    setActive(next);
    refs.current[next]?.focus();
  };
  if (choices.length === 0) return <p className="py-200 text-center text-sm text-text-muted">{none}</p>;
  return (
    <div className="flex flex-wrap gap-50 max-h-popover-list-height overflow-y-auto">
      {choices.map((c, i) => (
        <Button
          key={c.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          emphasis="low"
          size="sm"
          icon={<SymbolGlyph value={c.value} />}
          label={c.name}
          pressed={c.value === current}
          tabIndex={i === at ? 0 : -1}
          onFocus={() => setActive(i)}
          onClick={() => onPick(c.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') move(e, i + 1);
            else if (e.key === 'ArrowLeft') move(e, i - 1);
            else if (e.key === 'ArrowDown') move(e, i + columns());
            else if (e.key === 'ArrowUp') move(e, i - columns());
            else if (e.key === 'Home') move(e, 0);
            else if (e.key === 'End') move(e, choices.length - 1);
          }}
        />
      ))}
    </div>
  );
}

type EmojiItem = [string, string];
let emojiList: EmojiItem[] | null = null;

/** web/'s emoji list with their Unicode names (web/src/emojiData.ts), loaded
 *  when the Emoji tab is first shown. */
function useEmoji(on: boolean): EmojiItem[] | null {
  const [list, setList] = useState(emojiList);
  useEffect(() => {
    if (!on || list) return;
    let live = true;
    import('../../../web/src/emojiData').then(
      (m) => {
        emojiList = m.EMOJI_GROUPS.flatMap((g) => g.items as EmojiItem[]);
        if (live) setList(emojiList);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [on, list]);
  return list;
}

export function IconPicker({ value, onPick, onRemove, background, readOnly, labels }: IconPickerProps) {
  const sym = parseSymbol(value);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'emoji' | 'icons'>(sym.kind === 'icon' ? 'icons' : 'emoji');
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const lucide = useLucide();
  const emoji = useEmoji(open && mode === 'emoji');
  // The icon colour chosen here, also before an icon is: the next icon
  // picked takes it.
  const [hue, setHue] = useState(sym.kind === 'icon' ? sym.hue : undefined);

  const choices = useMemo<Choice[]>(() => {
    const q = query.trim().toLowerCase();
    if (mode === 'icons') {
      const names = lucide?.names ?? [];
      return names.filter((n) => !q || n.toLowerCase().includes(q)).map((n) => ({ value: iconRef(n, hue), name: n }));
    }
    return (emoji ?? []).filter(([, name]) => !q || name.includes(q)).map(([e, name]) => ({ value: e, name }));
  }, [mode, query, lucide, emoji, hue]);

  if (readOnly) {
    return (
      <span className="flex size-button-height-sm items-center justify-center" aria-hidden="true">
        <SymbolGlyph value={value} />
      </span>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button emphasis="low" size="sm" keepFocus icon={<SymbolGlyph value={value} />} label={labels.open} />} />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <Popover.Popup
            aria-label={labels.panel}
            initialFocus={search}
            className="flex w-popover-width flex-col gap-150 rounded-lg bg-surface-raised p-150 text-text-default shadow-overlay"
          >
            <Tabs.Root value={mode} onValueChange={(v) => setMode(v as 'emoji' | 'icons')}>
              <Tabs.List className="flex gap-50 self-start rounded-button bg-hover p-50">
                <Tabs.Tab value="emoji" className={tab({ on: mode === 'emoji' })}>
                  {labels.emoji}
                </Tabs.Tab>
                <Tabs.Tab value="icons" className={tab({ on: mode === 'icons' })}>
                  {labels.icons}
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.Root>
            <Input
              ref={search}
              type="search"
              aria-label={labels.search}
              placeholder={labels.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={[
                'h-control-height w-full px-input-padding-x rounded-input',
                'border-(length:--border-width-hairline) border-border-default bg-surface-default',
                'font-sans text-sm text-text-default placeholder:text-text-muted',
                'focus:outline-none focus:border-accent-default',
              ].join(' ')}
            />
            <Grid
              key={mode}
              choices={choices}
              current={value}
              none={labels.none}
              onPick={(v) => {
                onPick(v);
                setOpen(false);
              }}
            />
            {mode === 'icons' && (
              <Swatches
                label={labels.iconColour}
                value={hue}
                fill="ink"
                labels={labels}
                onPick={(h) => {
                  setHue(h);
                  if (sym.kind === 'icon') onPick(iconRef(sym.name, h));
                }}
              />
            )}
            {background && <Swatches label={background.label} value={background.value} fill="tint" labels={labels} onPick={background.onPick} />}
            {onRemove && sym.kind !== 'none' && (
              <div className="flex justify-end">
                <Button
                  emphasis="low"
                  size="sm"
                  onClick={() => {
                    onRemove();
                    setOpen(false);
                  }}
                >
                  {labels.remove}
                </Button>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
