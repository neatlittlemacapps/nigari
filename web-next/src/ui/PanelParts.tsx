import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { cva } from 'class-variance-authority';
import { inkFillClass, type Hue } from './hues';
import { Menu, MenuItem } from './Menu';
import { ChoiceEditor, EditorPanel, LineEditor } from './ValueEditor';

// What a panel of settings is made of (spec 035, T040; the properties mockup,
// frame 2), inside an EditorPanel:
//
// - PanelSection: the settings, with the room they need around them;
// - Setting: a name and its control beside it;
// - SelectSetting: one of a few, from a menu; found by typing where there are
//   many, or where several can hold at once;
// - ColourList: one of the nine hues, each with its name;
// - PanelAction: a line that does something: Duplicate, Delete, New;
// - PanelNote: a line of text that explains, or says what just happened;
// - PanelInput: text typed here, or an address to copy, with a button beside it;
// - PanelButtons: what the whole panel can do, side by side;
// - PanelStep: a setting with a step of its own: its name, its value, an arrow;
// - AddLine: "+ Option", a button that becomes the field for its name.
//
// `finger` makes every line 44px high. They own their look: no className or
// style from where they are used, and every string is the caller's, already
// translated.

const ring = 'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';

/** `title`: what these settings are about, where a panel has several such. */
export function PanelSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div role={title ? 'group' : undefined} aria-label={title} className="flex shrink-0 flex-col gap-100 p-100">
      {title && (
        <span aria-hidden="true" className="pt-100 text-xs font-button text-text-muted">
          {title}
        </span>
      )}
      {children}
    </div>
  );
}

const settingName = cva('flex w-editor-table-cell-min-width shrink-0 items-center text-sm text-text-muted', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-md' } },
});
const settingValue = cva('flex w-full min-w-0 flex-col justify-center gap-100', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-md' } },
});

/** The name is the eye's: each control inside says its own. */
export function Setting({ label, finger = false, children }: { label: string; finger?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-start gap-200">
      <span aria-hidden="true" className={settingName({ finger })}>
        {label}
      </span>
      <div className={settingValue({ finger })}>{children}</div>
    </div>
  );
}

// ---- One of a list ----

export type SelectChoice = { key: string; text: string; content?: ReactNode };
export type SelectSettingProps = {
  /** What is chosen: "Type". */
  label: string;
  choices: readonly SelectChoice[];
  /** The chosen one, or several with `multiple`. */
  value: readonly string[];
  multiple?: boolean;
  /** Shown while nothing is chosen. */
  placeholder: string;
  disabled?: boolean;
  finger?: boolean;
  onPick: (key: string) => void;
  labels: { search: string; empty: string; more: (n: number) => string; done: string; back: string };
};

/** Past this many a menu would run off the screen: found by typing instead. */
const IN_A_MENU = 16;

const select = cva(`flex w-full min-w-0 cursor-pointer items-center gap-100 rounded-input-cell border-(length:--border-width-hairline) border-border-default bg-surface-default px-100 text-left hover:border-border-strong disabled:cursor-default disabled:opacity-(--button-disabled-opacity) ${ring}`, {
  variants: {
    finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' },
    filled: { true: 'text-text-default', false: 'text-text-muted' },
  },
});

export function SelectSetting({ label, choices, value, multiple = false, placeholder, disabled, finger = false, onPick, labels }: SelectSettingProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const chosen = choices.filter((c) => value.includes(c.key));
  const text = chosen.map((c) => c.text).join(', ');
  const listed = multiple || choices.length > IN_A_MENU;
  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-label={`${label}: ${text || placeholder}`}
        aria-haspopup={listed ? 'dialog' : 'menu'}
        aria-expanded={open}
        title={text || undefined}
        className={select({ finger, filled: !!text })}
        onClick={() => setOpen(true)}
      >
        <span className="mr-auto truncate">{text || placeholder}</span>
        {DOWN}
      </button>
      {listed ? (
        <EditorPanel open={open} onClose={() => setOpen(false)} from={button} sheet={finger} label={label} doneLabel={labels.done}>
          <ChoiceEditor
            label={label}
            finger={finger}
            multiple={multiple}
            searchLabel={labels.search}
            empty={labels.empty}
            more={labels.more}
            groups={[{ choices: choices.map((c) => ({ key: c.key, text: c.text, checked: value.includes(c.key), content: c.content ?? <span className="truncate">{c.text}</span> })) }]}
            onPick={(key) => {
              if (!multiple) setOpen(false);
              // Picked again: nothing changes, and nothing that depends on it.
              if (multiple || !value.includes(key)) onPick(key);
            }}
          />
        </EditorPanel>
      ) : (
        <Menu open={open} sheet={finger} label={label} title={finger ? label : undefined} backLabel={labels.back} anchor={() => button.current?.getBoundingClientRect() ?? null} onClose={() => setOpen(false)} onClosed={() => button.current?.focus()}>
          {choices.length === 0 && <p className="m-0 px-150 py-100 text-sm text-text-muted">{labels.empty}</p>}
          {choices.map((c) => (
            <MenuItem
              key={c.key}
              icon={null}
              label={c.text}
              checked={value.includes(c.key)}
              onClick={() => {
                setOpen(false);
                if (!value.includes(c.key)) onPick(c.key);
              }}
            />
          ))}
        </Menu>
      )}
    </>
  );
}

// ---- A colour ----

export type ColourListProps = { label: string; hues: readonly { hue: Hue; name: string }[]; value: Hue; finger?: boolean; onPick: (hue: Hue) => void };

const hueLine = cva(`flex w-full cursor-pointer items-center gap-200 rounded-sm px-100 text-left text-text-default hover:bg-hover ${ring}`, {
  variants: { finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' } },
});

export function ColourList({ label, hues, value, finger = false, onPick }: ColourListProps) {
  return (
    <div className="flex flex-col">
      <span aria-hidden="true" className="pt-100 pb-50 text-xs text-text-muted">
        {label}
      </span>
      <RadioGroup aria-label={label} value={value} onValueChange={(next) => onPick(next as Hue)} className="flex flex-col">
        {hues.map(({ hue, name }) => (
          <Radio.Root key={hue} value={hue} aria-label={name} className={hueLine({ finger })}>
            <span aria-hidden="true" className={`size-menu-icon-size shrink-0 rounded-sm ${inkFillClass[hue]}`} />
            <span className="mr-auto">{name}</span>
            <Radio.Indicator className="flex text-accent-default">{TICK}</Radio.Indicator>
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}

// ---- What a line does ----

const action = cva(`flex w-full cursor-pointer items-center gap-200 rounded-sm px-100 text-left hover:bg-hover ${ring}`, {
  variants: {
    finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' },
    tone: { default: 'text-text-default', muted: 'text-text-muted', danger: 'text-danger' },
  },
});

export type PanelActionProps = { /** Null under lines without one, so that they share an edge. */ icon: ReactNode; label: string; /** Read out in place of the label where that says too little. */ name?: string; tone?: 'default' | 'muted' | 'danger'; finger?: boolean; /** The step it opened was just left: it takes the focus. */ returned?: boolean; onClick: () => void };

export function PanelAction({ icon, label, name, tone = 'default', finger = false, returned, onClick }: PanelActionProps) {
  return (
    <button type="button" aria-label={name} data-return={returned ? '' : undefined} className={action({ finger, tone })} onClick={onClick}>
      {icon && (
        <span aria-hidden="true" className="flex size-button-height-xs shrink-0 items-center justify-center">
          {icon}
        </span>
      )}
      {label}
    </button>
  );
}

// ---- Words, a line of text and buttons (spec 037, T022) ----

const note = cva('m-0 text-sm', { variants: { tone: { muted: 'text-text-muted', danger: 'text-danger' } } });

/** `live`: read out when it changes. An error is read out at once. */
export function PanelNote({ tone = 'muted', live = false, children }: { tone?: 'muted' | 'danger'; live?: boolean; children: ReactNode }) {
  return (
    <p role={tone === 'danger' ? 'alert' : live ? 'status' : undefined} className={note({ tone })}>
      {children}
    </p>
  );
}

export type PanelInputProps = {
  label: string;
  value: string;
  /** Shown while it is empty. */
  placeholder?: string;
  /** A password for something else than this account: no browser fills it in. */
  secret?: boolean;
  finger?: boolean;
  /** Beside it. */
  action?: ReactNode;
  inputRef?: Ref<HTMLInputElement>;
  /** Without it, it is there to be copied, and selected as it is entered. */
  onChange?: (value: string) => void;
  onEnter?: () => void;
};

const input = cva(
  'w-full min-w-0 rounded-input border-(length:--border-width-hairline) border-border-strong bg-surface-default px-input-padding-x font-sans text-text-default placeholder:text-text-muted focus:border-accent-default focus:outline-none',
  // 16px under a finger: below that iOS zooms the page to the field.
  { variants: { finger: { true: 'h-button-height-finger text-lg', false: 'h-button-height-md text-sm' } } },
);

export function PanelInput({ label, value, placeholder, secret, finger = false, action, inputRef, onChange, onEnter }: PanelInputProps) {
  return (
    <div className="flex items-center gap-100">
      <input
        ref={inputRef}
        type={secret ? 'password' : 'text'}
        autoComplete={secret ? 'new-password' : 'off'}
        readOnly={!onChange}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        className={input({ finger })}
        onFocus={(e) => !onChange && e.currentTarget.select()}
        onChange={(e) => onChange?.(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !onEnter) return;
          e.preventDefault();
          onEnter();
        }}
      />
      {action}
    </div>
  );
}

export const PanelButtons = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-100 pt-50">{children}</div>;

export type PanelStepProps = { label: string; /** What is chosen there now. */ value: string; finger?: boolean; returned?: boolean; onClick: () => void };

/** A setting chosen in a step of its own: its name, what it is, an arrow. */
export function PanelStep({ label, value, finger = false, returned, onClick }: PanelStepProps) {
  return (
    <button type="button" data-return={returned ? '' : undefined} className={action({ finger, tone: 'default' })} onClick={onClick}>
      <span className="shrink-0">{label}</span>{' '}
      <span title={value} className="ml-auto truncate text-text-muted">
        {value}
      </span>
      {NEXT}
    </button>
  );
}

export type AddLineProps = { label: string; /** The field's and the button's name read out: "New option in Complete". */ name: string; finger?: boolean; onAdd: (text: string) => void };

/** Enter adds and goes back to the button, where Enter opens the next. */
export function AddLine({ label, name, finger = false, onAdd }: AddLineProps) {
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);
  // In the same draw that takes the field away: a popover that finds the focus
  // nowhere takes it to itself a frame later, from the next field if that is
  // open by then, and what is typed there was lost.
  useLayoutEffect(() => {
    if (!typing && byKey.current) box.current?.querySelector('button')?.focus();
    byKey.current = false;
  }, [typing]);
  return (
    <div
      ref={box}
      // Escape leaves the field, not the panel around it.
      onKeyDown={(e) => typing && e.key === 'Escape' && e.stopPropagation()}
    >
      {typing ? (
        <LineEditor
          kind="name"
          label={name}
          value=""
          finger={finger}
          onSave={(text) => text.trim() && onAdd(text.trim())}
          onClose={(key) => {
            byKey.current = key;
            setTyping(false);
          }}
        />
      ) : (
        <PanelAction icon={PLUS} label={label} name={name} tone="muted" finger={finger} onClick={() => setTyping(true)} />
      )}
    </div>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-menu-icon-size shrink-0">
    <path d={d} />
  </svg>
);
const DOWN = <Glyph d="M6 9l6 6 6-6" />;
const NEXT = <Glyph d="M9 6l6 6-6 6" />;
const TICK = <Glyph d="M5 12l5 5 9-10" />;
export const PLUS = <Glyph d="M12 5v14M5 12h14" />;
