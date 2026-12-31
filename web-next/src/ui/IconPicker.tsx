import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Tabs } from '@base-ui/react/tabs';
import { Input } from '@base-ui/react/input';
import { RadioGroup } from '@base-ui/react/radio-group';
import { Radio } from '@base-ui/react/radio';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { HUE_ORDER, inkClass, inkFillClass, tintClass, type Hue } from './hues';
import { iconRef, parseSymbol } from './symbol';
import { mdiNames, useMdi } from '../../../web/src/mdiLoader';
import { useLucide } from './lucide';
import { rowStep } from './rowStep';
import { SymbolGlyph } from './SymbolGlyph';
import { ToggleGroup } from './ToggleGroup';

// A symbol picker (spec 033, T046; the owner's mockup of 2026-12-08): a
// button showing the symbol, which opens a panel with an Emoji and an Icons
// tab, a search, the icon's colour and, where the caller has one, a
// background colour. The symbol is stored as ui/symbol.ts reads it: an emoji,
// or "lucide:Name[:hue]", the page icon's own form, so a page icon can use
// this picker too: with `page` it also offers what only a page's icon can be,
// an uploaded picture and web/'s whole Material set (spec 037, R7). Colours
// are the nine hues (ui/hues.ts), from tokens, light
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
  /** For a page's icon: a picture can be uploaded, and the Material icons are
   *  there. What went wrong with an upload is the caller's to say. */
  page?: {
    onUpload: (file: File) => Promise<void>;
    labels: { upload: string; pick: string; uploading: string; hint: string; style: string; outline: string; material: string; loading: string };
  };
  /** line: beside a text. page: large, at the head of a page. A label with an
   *  icon: a button that adds one, where there is none. */
  trigger?: 'line' | 'page' | { label: string; icon: ReactNode };
  /** On a phone. */
  finger?: boolean;
  /** Takes the focus as it appears: what it replaced had it. */
  autoFocus?: boolean;
  labels: IconPickerLabels;
};

// The glyph lives in SymbolGlyph.tsx; named here too for the editor's imports.
export { SymbolGlyph };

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

type Mode = 'emoji' | 'icons' | 'upload';
type Choice = { value: string; name: string };

/** The grid of choices: one Tab stop, the arrow keys move in it. */
function Grid({ choices, current, onPick, none }: { choices: Choice[]; current: string; onPick: (v: string) => void; none: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = choices.findIndex((c) => c.value === current);
  const [active, setActive] = useState(Math.max(0, selected));
  const at = Math.min(active, Math.max(0, choices.length - 1));
  // A row is as many choices as sit on the first line, read from the screen,
  // since the panel narrows on a small one.
  const columns = () => {
    const top = refs.current[0]?.offsetTop;
    return Math.max(1, refs.current.filter((el) => el && el.offsetTop === top).length);
  };
  const move = (e: KeyboardEvent, i: number) => {
    const next = rowStep(e.key, i, choices.length, columns());
    if (next === null) return;
    e.preventDefault();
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
          onKeyDown={(e) => move(e, i)}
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

/** web/'s own limit on how much of the Material set (7,400) is drawn at once. */
const MOST = 600;

const bigTrigger = 'flex cursor-pointer rounded-md p-50 hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';

export function IconPicker({ value, onPick, onRemove, background, readOnly, page, trigger = 'line', finger = false, autoFocus, labels }: IconPickerProps) {
  const sym = parseSymbol(value);
  const coloured = sym.kind === 'icon' || sym.kind === 'material';
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>(coloured ? 'icons' : 'emoji');
  const [set, setSet] = useState<'lucide' | 'mdi'>(page && sym.kind === 'material' ? 'mdi' : 'lucide');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const lucide = useLucide(open);
  const material = useMdi(open && mode === 'icons' && set === 'mdi');
  const emoji = useEmoji(open && mode === 'emoji');
  // Until then an empty grid is no "nothing found".
  const ready = !!(mode === 'emoji' ? emoji : set === 'mdi' ? material : lucide);
  // The icon colour chosen here, also before an icon is: the next icon
  // picked takes it.
  const [hue, setHue] = useState(coloured ? sym.hue : undefined);

  const choices = useMemo<Choice[]>(() => {
    const q = query.trim().toLowerCase();
    if (mode === 'icons') {
      const names = set === 'mdi' ? (material ? mdiNames() : []) : (lucide?.names ?? []);
      // The names are run together ("ArrowUp"): "arrow up" finds them too.
      const run = q.replace(/[-\s]/g, '');
      const found = names.filter((n) => !run || n.toLowerCase().includes(run));
      return (set === 'mdi' ? found.slice(0, MOST) : found).map((n) => ({ value: iconRef(n, hue, set), name: n }));
    }
    return (emoji ?? []).filter(([, name]) => !q || name.includes(q)).map(([e, name]) => ({ value: e, name }));
  }, [mode, set, query, lucide, material, emoji, hue]);

  if (readOnly && trigger === 'page') {
    return (
      <span className="flex p-50" aria-hidden="true">
        <SymbolGlyph value={value} large="page" />
      </span>
    );
  }
  if (readOnly) {
    return (
      <span className="flex size-button-height-sm items-center justify-center" aria-hidden="true">
        <SymbolGlyph value={value} />
      </span>
    );
  }

  const upload = async (picked: File | undefined) => {
    if (!picked || !page) return;
    setBusy(true);
    try {
      await page.onUpload(picked);
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };
  const size = finger ? 'finger' : 'sm';
  const tabs: { value: Mode; label: string }[] = [
    { value: 'emoji', label: labels.emoji },
    { value: 'icons', label: labels.icons },
    ...(page ? [{ value: 'upload' as const, label: page.labels.upload }] : []),
  ];

  return (
    <Popover.Root open={open} onOpenChange={(next) => (next || !busy) && setOpen(next)}>
      <Popover.Trigger
        render={
          trigger === 'page' ? (
            <button type="button" autoFocus={autoFocus} aria-label={labels.open} title={labels.open} className={bigTrigger}>
              <SymbolGlyph value={value} large="page" />
            </button>
          ) : trigger === 'line' ? (
            <Button emphasis="low" size="sm" keepFocus icon={<SymbolGlyph value={value} />} label={labels.open} />
          ) : (
            <Button autoFocus={autoFocus} emphasis="low" size={size} icon={trigger.icon}>
              {trigger.label}
            </Button>
          )
        }
      />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <Popover.Popup
            aria-label={labels.panel}
            initialFocus={search}
            className="flex w-popover-width flex-col gap-150 rounded-lg bg-surface-raised p-150 text-text-default shadow-overlay"
          >
            <Tabs.Root value={mode} onValueChange={(v) => setMode(v as Mode)}>
              <Tabs.List className="flex gap-50 self-start rounded-button bg-hover p-50">
                {tabs.map((it) => (
                  <Tabs.Tab key={it.value} value={it.value} disabled={busy} className={tab({ on: mode === it.value })}>
                    {it.label}
                  </Tabs.Tab>
                ))}
              </Tabs.List>
            </Tabs.Root>
            {page && mode === 'icons' && (
              <div className="flex"><ToggleGroup
                label={page.labels.style}
                value={set}
                onChange={setSet}
                items={[
                  { value: 'lucide', label: page.labels.outline },
                  { value: 'mdi', label: page.labels.material },
                ]}
              /></div>
            )}
            {page && mode === 'upload' && (
              <div className="flex flex-col items-start gap-150 py-100">
                <input
                  ref={file}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    // The same file again is a choice too.
                    e.target.value = '';
                    void upload(picked);
                  }}
                />
                <Button size={finger ? 'finger' : 'md'} disabled={busy} focusableWhenDisabled onClick={() => file.current?.click()}>
                  {busy ? page.labels.uploading : page.labels.pick}
                </Button>
                <p className="m-0 text-xs text-text-muted">{page.labels.hint}</p>
              </div>
            )}
            {mode !== 'upload' && <Input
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
            />}
            {mode !== 'upload' && <Grid
              // Again once the set is in: its Tab stop is the chosen one.
              key={`${mode}-${set}-${ready}`}
              choices={choices}
              current={value}
              none={ready ? labels.none : page && set === 'mdi' ? page.labels.loading : ''}
              onPick={(v) => {
                onPick(v);
                setOpen(false);
              }}
            />}
            {mode === 'icons' && (
              <Swatches
                label={labels.iconColour}
                value={hue}
                fill="ink"
                labels={labels}
                onPick={(h) => {
                  setHue(h);
                  if (coloured) onPick(iconRef(sym.name, h, sym.kind === 'material' ? 'mdi' : 'lucide'));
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
