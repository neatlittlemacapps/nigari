import { useState, type ReactNode } from 'react';
import { setOn } from './setOn';
import { useReadOnly, type PlateElementProps, type PlateLeafProps, type RenderNodeWrapper } from 'platejs/react';
import { useTodoListElement, useTodoListElementState } from '@platejs/list/react';
import { useToggleButton, useToggleButtonState } from '@platejs/toggle/react';
import { cva } from 'class-variance-authority';
import { t } from '../i18n';
import { Checkbox } from '../ui/Checkbox';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { ChevronDown, ChevronRight } from './icons';
import { storedHref } from './href';

// How each block of the new shape is drawn (spec 033, T034; data-model.md
// names the types). Plain elements with token classes, as check-ui.mjs holds
// every screen to: the look of a block is set here once, and the editor's
// content reads the same type scale as web/'s editor (titles in the mono
// face, body text in the sans at text-lg).
//
// Fields a block does not draw stay on its element (research R7): nothing
// here removes one. Custom blocks (callout, columns, …) come in slice 3; until
// then Plate draws them as a plain block with their text.

type El = PlateElementProps;

export function Paragraph({ attributes, children }: El) {
  return (
    <p {...attributes} className="my-50 text-lg leading-body">
      {children}
    </p>
  );
}

export function H1({ attributes, children }: El) {
  return (
    <h1 {...attributes} className="mt-400 mb-100 font-mono text-display font-button leading-none">
      {children}
    </h1>
  );
}

export function H2({ attributes, children }: El) {
  return (
    <h2 {...attributes} className="mt-400 mb-100 font-mono text-xl font-button leading-none">
      {children}
    </h2>
  );
}

export function H3({ attributes, children }: El) {
  return (
    <h3 {...attributes} className="mt-300 mb-50 font-mono text-lg font-button leading-none">
      {children}
    </h3>
  );
}

export function Blockquote({ attributes, children }: El) {
  return (
    <blockquote
      {...attributes}
      className="my-100 border-l-(length:--focus-width) border-border-strong pl-200 text-lg leading-body text-text-muted"
    >
      {children}
    </blockquote>
  );
}

export function CodeBlock({ attributes, children }: El) {
  return (
    <pre
      {...attributes}
      className="my-150 overflow-x-auto rounded-lg border-(length:--border-width-hairline) border-border-default bg-surface-raised px-200 py-150 font-mono text-sm leading-body"
    >
      <code>{children}</code>
    </pre>
  );
}

export function CodeLine({ attributes, children }: El) {
  return <div {...attributes}>{children}</div>;
}

export function Divider({ attributes, children }: El) {
  return (
    <div {...attributes} className="py-150">
      <div contentEditable={false} className="h-(--border-width-hairline) bg-border-default" />
      {children}
    </div>
  );
}

export function Link({ attributes, children, element }: El) {
  // A refused address (javascript:, //host) is drawn as text with no href.
  const href = storedHref(element.url);
  return (
    <a {...attributes} href={href} className="text-accent-default underline">
      {children}
    </a>
  );
}

// ---- tables ----------------------------------------------------------------

export function Table({ attributes, children }: El) {
  return (
    <div className="my-150 overflow-x-auto">
      <table {...attributes} className="border-collapse">
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function TableRow({ attributes, children }: El) {
  return <tr {...attributes}>{children}</tr>;
}

export function TableCell({ attributes, children }: El) {
  return (
    <td {...attributes} className="min-w-editor-table-cell-min-width border-(length:--border-width-hairline) border-border-default px-150 py-50 align-top">
      {children}
    </td>
  );
}

export function TableHeaderCell({ attributes, children }: El) {
  return (
    <th {...attributes} className="min-w-editor-table-cell-min-width border-(length:--border-width-hairline) border-border-default bg-surface-sidebar px-150 py-50 text-left font-button">
      {children}
    </th>
  );
}

// ---- media -----------------------------------------------------------------

/** What a media block is called, for its empty state. */
// Whole sentences, not "Link to the {name}": the article changes with the
// noun in German, Spanish and Dutch.
const MEDIA_LABELS: Record<string, () => string> = {
  img: () => t('Link to the image'),
  video: () => t('Link to the video'),
  audio: () => t('Link to the audio'),
  file: () => t('Link to the file'),
};

/** A block without an address yet asks for one, in the block: a media
 *  block (upload comes with the screens, #1211; a link works today, as the
 *  stored blocks' `url` is a link either way) and a bookmark. `clean` turns
 *  what was typed into the address to store, or null to refuse it. */
export function AddressField({ id, label, clean, onSave }: { id: string; label: string; clean: (typed: string) => string | null; onSave: (url: string) => void }) {
  const [url, setUrl] = useState('');
  const save = () => {
    const ok = clean(url.trim());
    if (ok) onSave(ok);
  };
  return (
    <div className="flex items-end gap-200 rounded-lg border-(length:--border-width-hairline) border-border-default p-200">
      <div className="w-popover-width">
        <Field
          name={`address-${id}`}
          label={label}
          placeholder="https://"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            }
          }}
        />
      </div>
      <Button onClick={save}>{t('Add')}</Button>
    </div>
  );
}

function MediaLink({ element, editor }: El) {
  const label = (MEDIA_LABELS[element.type] ?? MEDIA_LABELS.file)();
  return (
    <AddressField
      id={element.id as string}
      label={label}
      clean={(u) => (storedHref(u) && !u.startsWith('mailto:') ? u : null)}
      onSave={(url) => setOn(editor, element, { url })}
    />
  );
}

export function Media(props: El) {
  const { attributes, children, element } = props;
  // Checked as a link is (href.ts): a file block is a link a reader clicks.
  const stored = typeof element.url === 'string' ? element.url : '';
  const url = storedHref(stored) ?? '';
  const readOnly = useReadOnly();
  const caption = typeof element.caption === 'string' ? element.caption : '';
  const name = typeof element.name === 'string' ? element.name : '';
  let body: ReactNode;
  if (!url && stored) body = <p className="text-sm text-text-muted">{t('This address cannot be shown.')}</p>;
  else if (!url && readOnly) body = <p className="text-sm text-text-muted">{t('Nothing added yet.')}</p>;
  else if (!url) body = <MediaLink {...props} />;
  else if (element.type === 'img') body = <img src={url} alt={caption || name} className="max-w-full rounded-lg" />;
  else if (element.type === 'video') body = <video src={url} controls className="max-w-full rounded-lg" />;
  else if (element.type === 'audio') body = <audio src={url} controls className="w-full" />;
  else
    body = (
      <a href={url} className="text-accent-default underline">
        {name || url}
      </a>
    );
  return (
    <figure {...attributes} className="my-150">
      <div contentEditable={false}>
        {body}
        {caption && <figcaption className="pt-50 text-sm text-text-muted">{caption}</figcaption>}
      </div>
      {children}
    </figure>
  );
}

// ---- lists and to-dos --------------------------------------------------------

// Plate's list is a paragraph (or heading…) with listStyleType and indent
// (data-model.md); the marker is drawn around it here. disc and decimal are
// BlockNote's two; any other style the stored blocks carry keeps its field and
// is drawn as the nearest of those until the block menu offers more (slice 4).
// The marker's gutter is the same for all three, 24px: a bullet's or a
// number's padding, and a to-do's 16px box with its 8px gap, so the texts of
// a mixed list start in one line (they were 10px apart).
//
// The indent moves the whole item, marker and all (#1395). IndentPlugin put
// it on the block inside as a margin, 24px a level, which moved the text away
// from a bullet that stayed in the first column: three levels read as one list
// with odd gaps. Now IndentPlugin leaves list blocks alone (kit.ts), and the
// marker's wrapper sits in one gutter (ml-600, the marker's own 24px) for
// each level past the first (a list item's indent is 1 at the top). Nested
// rather than one margin of n gutters, because a class names one token and the
// depth has no upper bound.
const listLook = cva('pl-600', {
  variants: { ordered: { true: 'list-decimal', false: 'list-disc' } },
});

/** The item's level below the first (0 at the top), from its indent. */
function depthOf(element: El['element']): number {
  return typeof element.indent === 'number' && element.indent > 1 ? element.indent - 1 : 0;
}

/** `children` moved in by `depth` marker gutters. */
function Indented({ depth, children }: { depth: number; children: ReactNode }) {
  if (depth <= 0) return children;
  return (
    <div className="ml-600">
      <Indented depth={depth - 1}>{children}</Indented>
    </div>
  );
}

function TodoMarker({ element }: El) {
  const state = useTodoListElementState({ element });
  const { checkboxProps } = useTodoListElement(state);
  const readOnly = state.readOnly as boolean | undefined;
  return (
    <span contentEditable={false} className="flex pt-100">
      <Checkbox
        checked={checkboxProps.checked}
        onCheckedChange={checkboxProps.onCheckedChange}
        onMouseDown={checkboxProps.onMouseDown}
        disabled={readOnly}
        label={t('Done')}
      />
    </span>
  );
}

function ListItem(props: El & { children: ReactNode }) {
  const { element, children } = props;
  const type = element.listStyleType as string;
  let marked: ReactNode;
  if (type === 'todo') {
    const done = element.checked === true;
    marked = (
      <div className="flex gap-200">
        <TodoMarker {...props} />
        <div className={done ? 'text-text-muted line-through' : ''}>{children}</div>
      </div>
    );
  } else {
    const ordered = type === 'decimal' || type === 'lower-alpha' || type === 'upper-alpha' || type === 'lower-roman' || type === 'upper-roman';
    const start = typeof element.listStart === 'number' ? element.listStart : undefined;
    marked = ordered ? (
      <ol className={listLook({ ordered })} start={start}>
        <li value={start}>{children}</li>
      </ol>
    ) : (
      <ul className={listLook({ ordered })}>
        <li>{children}</li>
      </ul>
    );
  }
  return <Indented depth={depthOf(element)}>{marked}</Indented>;
}

/** ListPlugin's `render.aboveNodes`: the marker around a block in a list,
 *  outside the block's own element (`belowNodes` drew a <ul> inside its <p>,
 *  which HTML does not allow). */
export const ListWrapper: RenderNodeWrapper = (props) => {
  if (!props.element.listStyleType) return;
  return function Listed(inner) {
    return <ListItem {...inner} />;
  };
};

// ---- toggles -----------------------------------------------------------------

export function Toggle({ attributes, children, element }: El) {
  const state = useToggleButtonState(element.id as string);
  const { buttonProps, open } = useToggleButton(state);
  return (
    <div {...attributes} className="my-50 flex gap-100 text-lg leading-body">
      <span contentEditable={false} className="flex">
        <Button
          emphasis="low"
          size="xs"
          keepFocus
          icon={open ? <ChevronDown /> : <ChevronRight />}
          label={open ? t('Close the toggle') : t('Open the toggle')}
          aria-expanded={open}
          onClick={() => buttonProps.onClick({ preventDefault() {} } as never)}
          onMouseDown={buttonProps.onMouseDown}
        />
      </span>
      {children}
    </div>
  );
}

// ---- marks ---------------------------------------------------------------------

export function Bold({ attributes, children }: PlateLeafProps) {
  return (
    <strong {...attributes} className="font-button">
      {children}
    </strong>
  );
}

export function Italic({ attributes, children }: PlateLeafProps) {
  return (
    <em {...attributes} className="italic">
      {children}
    </em>
  );
}

export function Underline({ attributes, children }: PlateLeafProps) {
  return (
    <u {...attributes} className="underline">
      {children}
    </u>
  );
}

export function Strike({ attributes, children }: PlateLeafProps) {
  return (
    <s {...attributes} className="line-through">
      {children}
    </s>
  );
}

export function InlineCode({ attributes, children }: PlateLeafProps) {
  return (
    <code {...attributes} className="rounded-sm bg-hover px-50 font-mono text-sm">
      {children}
    </code>
  );
}
