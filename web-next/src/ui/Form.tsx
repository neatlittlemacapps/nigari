import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { Checkbox } from './Checkbox';

// A form that somebody fills in and sends (spec 036, FR-015): the same card in
// a database and on the public page, which has nothing around it.
//
// - FormCard: the card, one column wide, with its fields and its button;
// - FormShare: above its heading, that it is public, its link and buttons;
// - FormHeading: what the form is called and what it is for, as text, or typed
//   in place by whoever may change the form;
// - FormField: one question with its answer: a line of text, a number, a date,
//   one or several of a list, a box to tick, or files (`children`);
// - FormSent: what stands there once it was sent.
//
// They know nothing of properties or of what is stored (database/AnswerForm.tsx
// does). `finger` makes every control 44px high, and its text 16px, below which
// iOS zooms the page to a field. They own their look: no className or style
// from where they are used, and every string is the caller's, already
// translated.

const ring = 'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';

export type FormCardProps = {
  /** What it is called, read out for the whole form. */
  label: string;
  /** Above the heading: how it is shared. */
  top?: ReactNode;
  heading: ReactNode;
  children: ReactNode;
  /** The button's: "Submit". */
  submit: string;
  busy?: boolean;
  /** It cannot be sent from here. */
  disabled?: boolean;
  finger?: boolean;
  /** Beside the button: why it was not sent. */
  message?: ReactNode;
  foot?: ReactNode;
  /** `form`: to look a field up in. */
  onSubmit: (form: HTMLFormElement) => void;
};

const card = 'mx-auto flex w-full max-w-dialog-width-lg flex-col gap-400 rounded-lg border-(length:--border-width-hairline) border-border-default bg-surface-raised text-text-default';
const fieldsLook = cva('flex flex-col gap-300', { variants: { busy: { true: 'opacity-(--button-disabled-opacity)', false: '' } } });
const inset = cva(card, { variants: { finger: { true: 'p-300', false: 'p-600' } } });

export function FormCard({ label, top, heading, children, submit, busy = false, disabled = false, finger = false, message, foot, onSubmit }: FormCardProps) {
  return (
    <form
      aria-label={label}
      // Said here, in the form's own words and language, not in the browser's.
      noValidate
      className={inset({ finger })}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!disabled) onSubmit(e.currentTarget);
      }}
    >
      {top}
      {heading}
      {/* On its way: what stands there is what was sent. Not disabled, which
          would take the focus from the field Enter was pressed in. */}
      <div aria-busy={busy || undefined} className={fieldsLook({ busy })}>
        {children}
      </div>
      <div className="flex flex-col items-start gap-200">
        {message}
        <Button type="submit" emphasis="high" tone="primary" size={finger ? 'finger' : 'md'} disabled={busy || disabled} focusableWhenDisabled>
          {submit}
        </Button>
      </div>
      {foot && <p className="m-0 text-xs text-text-muted">{foot}</p>}
    </form>
  );
}

/** The public page around it: nothing but the form. */
export function FormPage({ finger = false, children }: { finger?: boolean; children: ReactNode }) {
  return <main className={page({ finger })}>{children}</main>;
}
const page = cva('mx-auto flex w-full max-w-dialog-width-lg flex-col gap-300', { variants: { finger: { true: 'px-200 py-200', false: 'px-400 py-600' } } });

// ---- How it is shared ----

export type FormShareProps = {
  /** Read out for the lot: "Sharing". */
  label: string;
  /** Beside the buttons, and read out as it changes: that it is public, or
   *  what a button just did. Not above the page, where it would push the
   *  buttons away from under the pointer. */
  state?: string;
  note?: string;
  /** Its address, to be copied by hand too. */
  link?: string;
  linkLabel?: string;
  finger?: boolean;
  /** Its buttons; none while it is not known whether it is shared. */
  children?: ReactNode;
};

export function FormShare({ label, state, note, link, linkLabel, finger = false, children }: FormShareProps) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-200">
      <div className={shareLine({ finger })}>
        {children}
        <span role="status" className="min-w-0 text-sm text-text-muted">
          {state}
        </span>
      </div>
      {link && <input readOnly aria-label={linkLabel} value={link} className={control({ finger })} onFocus={(e) => e.currentTarget.select()} />}
      {note && <p className="m-0 text-sm text-text-muted">{note}</p>}
    </div>
  );
}
/** As tall as its buttons before they are there, so nothing jumps. */
const shareLine = cva('flex flex-wrap items-center gap-150', { variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-sm' } } });

// ---- What it is called ----

export type FormHeadingProps = {
  /** 1 where the form is the whole page. */
  level: 1 | 2;
  title: string;
  description: string;
  symbol?: ReactNode;
  /** Typed in place. `titleHint`: what is shown while there is no title. */
  edit?: { titleLabel: string; titleHint: string; descriptionLabel: string; descriptionHint: string; onTitle: (text: string) => void; onDescription: (text: string) => void };
};

const titleLook = 'm-0 font-mono text-xl font-button text-text-default';
const descriptionLook = 'm-0 text-md text-text-muted';
/** As the text it will be, where it will stand. The line under it says that it
 *  can be typed in. */
const typed = cva(`block w-full resize-none field-sizing-content rounded-xs border-b-(length:--border-width-hairline) border-border-default bg-transparent p-0 pb-100 placeholder:text-text-muted hover:border-border-strong focus:border-accent-default focus:outline-none`, {
  variants: { part: { title: titleLook, description: descriptionLook } },
});

export function FormHeading({ level, title, description, symbol, edit }: FormHeadingProps) {
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <div className="flex flex-col gap-150">
      {symbol && (
        <span aria-hidden="true" className="flex">
          {symbol}
        </span>
      )}
      {edit ? (
        <>
          <PlainText part="title" label={edit.titleLabel} hint={edit.titleHint} value={title} onChange={edit.onTitle} />
          <PlainText part="description" label={edit.descriptionLabel} hint={edit.descriptionHint} value={description} onChange={edit.onDescription} />
        </>
      ) : (
        <>
          <Title className={`${titleLook} break-words`}>{title}</Title>
          {description && <p className={`${descriptionLook} break-words whitespace-pre-wrap`}>{description}</p>}
        </>
      )}
    </div>
  );
}

/** How long after the last key what is typed is saved. */
const SETTLE_MS = 600;

function PlainText({ part, label, hint, value, onChange }: { part: 'title' | 'description'; label: string; hint: string; value: string; onChange: (text: string) => void }) {
  const [text, setText] = useState(value);
  // `text`: what is typed; `value`: what was last saved, or came from outside.
  const now = useRef({ text, value, onChange, timer: 0 });
  now.current.onChange = onChange;
  const save = useRef(() => {
    const cur = now.current;
    window.clearTimeout(cur.timer);
    if (cur.text === cur.value) return;
    cur.value = cur.text;
    cur.onChange(cur.text);
  });
  // Changed by somebody else while nobody was typing here.
  useEffect(() => {
    const cur = now.current;
    if (cur.text === cur.value) {
      cur.text = value;
      setText(value);
    }
    cur.value = value;
  }, [value]);
  useEffect(() => {
    const leave = save.current;
    return () => leave();
  }, []);
  return (
    <textarea
      rows={1}
      aria-label={label}
      placeholder={hint}
      value={text}
      className={typed({ part })}
      onChange={(e) => {
        // A title is one line, a pasted one too.
        const next = part === 'title' ? e.target.value.replace(/\s*\n\s*/g, ' ') : e.target.value;
        now.current.text = next;
        setText(next);
        window.clearTimeout(now.current.timer);
        now.current.timer = window.setTimeout(save.current, SETTLE_MS);
      }}
      onBlur={() => save.current()}
      onKeyDown={(e) => {
        if (part !== 'title' || e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        save.current();
      }}
    />
  );
}

// ---- A question ----

export type FormChoice = { value: string; label: string; /** Choices with the same one stand together under it. */ group?: string };

export type FormFieldProps = {
  /** Its name among the form's fields: what a message about it is tied to. */
  name: string;
  /** The question, already translated. */
  label: string;
  /** Has to be filled in: said, and marked with a star. */
  required?: string;
  hint?: string;
  /** Why it cannot be sent as it is, already translated. */
  error?: string;
  finger?: boolean;
} & (
  | { kind: 'text' | 'number' | 'date'; value: string; onChange: (text: string) => void }
  /** `none`: the choice of nothing. */
  | { kind: 'one'; choices: readonly FormChoice[]; none: string; value: string; onChange: (value: string) => void }
  /** `empty`: said where there is nothing to choose. */
  | { kind: 'several'; choices: readonly FormChoice[]; empty: string; value: readonly string[]; onChange: (value: string[]) => void }
  | { kind: 'tick'; value: boolean; onChange: (value: boolean) => void }
  /** Controls of their own, each with its name: files. */
  | { kind: 'other'; children: ReactNode }
);

/** A date field takes years of six digits, and nothing reads them. */
const LAST_DAY = '9999-12-31';

const control = cva(
  [
    'w-full min-w-0 rounded-input border-(length:--border-width-hairline) border-border-strong bg-surface-default px-input-padding-x font-sans text-text-default placeholder:text-text-muted',
    'focus:border-accent-default focus:outline-none aria-invalid:border-danger',
  ],
  { variants: { finger: { true: 'h-button-height-finger text-lg', false: 'h-control-height text-md' } } },
);
const chip = cva(
  [
    'inline-flex min-w-0 max-w-full cursor-pointer items-center gap-100 rounded-button border-(length:--button-border-width) border-border-strong px-200 text-left text-text-default transition-colors duration-(--motion-duration-base)',
    'hover:bg-hover data-pressed:border-accent-default data-pressed:bg-accent-soft',
    ring,
  ],
  { variants: { finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-control-height text-sm' } } },
);

const tick = cva('flex shrink-0 items-center', { variants: { finger: { true: 'min-h-button-height-finger', false: '' } } });

const TICK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className="size-button-icon-size-sm shrink-0">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

const ARROW = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm shrink-0">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export function FormField(props: FormFieldProps) {
  const { name, label, required, hint, error, finger = false } = props;
  const id = useId();
  const described = error ? `${id}-error` : undefined;
  const invalid = error ? (true as const) : undefined;
  const words = (
    <>
      {label}
      {required && (
        <span aria-hidden="true" title={required} className="text-danger">
          {' *'}
        </span>
      )}
    </>
  );
  const said = error && (
    <p id={described} role="alert" className="m-0 text-xs text-danger">
      {error}
    </p>
  );

  if (props.kind === 'tick') {
    return (
      <div className="flex flex-col gap-100">
        <div className="flex items-stretch">
          <span className={tick({ finger })}>
            <Checkbox size="md" align="start" label={label} checked={props.value} onCheckedChange={props.onChange} />
          </span>
          {/* The box has its name already. The words beside it are pressed too,
              and with them it is a finger high: a box of that size would stand
              far from its words. */}
          <span aria-hidden="true" className="flex min-w-0 cursor-pointer items-center pl-150 text-sm text-text-default" onClick={() => props.onChange(!props.value)}>
            <span className="min-w-0 break-words">{label}</span>
          </span>
        </div>
        {said}
      </div>
    );
  }

  // Several controls to one question: a group, not a <label>, on which a press
  // would go to the first of them.
  if (props.kind === 'several' || props.kind === 'other') {
    return (
      <div role="group" aria-labelledby={id} aria-describedby={described} data-field={name} className="flex min-w-0 flex-col gap-150">
        <span id={id} className="break-words text-sm text-text-default">
          {words}
        </span>
        {props.kind === 'other' ? (
          <div className="rounded-input border-(length:--border-width-hairline) border-border-strong bg-surface-default">{props.children}</div>
        ) : props.choices.length ? (
          <ToggleGroup aria-labelledby={id} multiple value={props.value} onValueChange={(next) => props.onChange(next as string[])} className="flex flex-wrap gap-100">
            {props.choices.map((c) => (
              <Toggle key={c.value} value={c.value} className={chip({ finger })}>
                {props.value.includes(c.value) && TICK}
                <span className="min-w-0 break-words">{c.label}</span>
              </Toggle>
            ))}
          </ToggleGroup>
        ) : (
          <p className="m-0 text-sm text-text-muted">{props.empty}</p>
        )}
        {said}
      </div>
    );
  }

  const shared = { id, name, 'aria-invalid': invalid, 'aria-describedby': described, className: control({ finger }) };
  return (
    <div className="flex min-w-0 flex-col gap-150">
      <label htmlFor={id} className="break-words text-sm text-text-default">
        {words}
      </label>
      {props.kind === 'one' ? (
        // The device's own list: on a phone nothing beats it, and there it is
        // what a visitor knows.
        // Its closed look is ours: browsers indent its text further than an
        // input's, and the fields share one left edge.
        <span className="relative flex">
          <select {...shared} className={`${shared.className} appearance-none pr-600 text-ellipsis`} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
            <option value="">{props.none}</option>
            {grouped(props.choices)}
          </select>
          <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-input-padding-x text-text-muted">{ARROW}</span>
        </span>
      ) : (
        <Line {...shared} kind={props.kind} hint={hint} required={!!required} value={props.value} onChange={props.onChange} />
      )}
      {said}
    </div>
  );
}

function grouped(choices: readonly FormChoice[]): ReactNode {
  const option = (c: FormChoice) => (
    <option key={c.value} value={c.value}>
      {c.label}
    </option>
  );
  const groups = [...new Set(choices.map((c) => c.group))];
  return groups.map((g) => {
    const own = choices.filter((c) => c.group === g).map(option);
    return g ? (
      <optgroup key={g} label={g}>
        {own}
      </optgroup>
    ) : (
      own
    );
  });
}

type LineProps = { id: string; name: string; 'aria-invalid'?: true; 'aria-describedby'?: string; className: string; kind: 'text' | 'number' | 'date'; hint?: string; required: boolean; value: string; onChange: (text: string) => void };

function Line({ kind, hint, required, value, onChange, ...shared }: LineProps) {
  return (
    <input
      {...shared}
      type={kind}
      placeholder={hint}
      aria-required={required || undefined}
      autoComplete="off"
      inputMode={kind === 'number' ? 'decimal' : undefined}
      step={kind === 'number' ? 'any' : undefined}
      max={kind === 'date' ? LAST_DAY : undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** The first field that holds half a number or half a date: it reads as empty,
 *  and sent like that the answer would be gone without a word. */
export const halfTyped = (form: HTMLFormElement): string | undefined => [...form.elements].find((el): el is HTMLInputElement => el instanceof HTMLInputElement && el.validity.badInput)?.name;

/** Puts the focus on a field, by its name. */
export const focusField = (form: HTMLFormElement, name: string) => ([...form.elements].find((el) => el instanceof HTMLInputElement && el.name === name) as HTMLInputElement | undefined)?.focus();

// ---- Sent ----

export type FormSentProps = {
  title: string;
  body: string;
  /** "Send another answer". */
  again?: string;
  onAgain?: () => void;
  finger?: boolean;
  /** 1 where it is the whole page. */
  level: 1 | 2;
  /** It took the place of what had the focus: read out from here on. */
  focus?: boolean;
};

/** In the form's place: that it was sent, or that there is no form. */
export function FormSent({ title, body, again, onAgain, finger = false, level, focus }: FormSentProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <div className={inset({ finger })}>
      <div className="flex flex-col gap-150">
        <Title ref={heading} tabIndex={-1} className={`${titleLook} outline-none`}>
          {title}
        </Title>
        <p className={descriptionLook}>{body}</p>
      </div>
      {again && (
        <span className="flex">
          <Button emphasis="medium" size={finger ? 'finger' : 'md'} onClick={onAgain}>
            {again}
          </Button>
        </span>
      )}
    </div>
  );
}
