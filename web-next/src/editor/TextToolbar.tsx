import { useEffect, useState, type ReactNode } from 'react';
import { KEYS, type SlateEditor, type TRange } from 'platejs';
import { useEditorRef, useEditorSelector } from 'platejs/react';
import { upsertLink, unwrapLink } from '@platejs/link';
import { t } from '../i18n';
import { Floating } from '../ui/Floating';
import { Toolbar, ToolbarButton, ToolbarSeparator, ToolbarSpacer, type ToolbarSize } from '../ui/Toolbar';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import * as I from './icons';

// The text toolbar (spec 033, T037). On a computer it floats over a
// selection: the marks, and a link. On a phone (mockup frame 5, owner's C3)
// it is a bar under the page that stays while the keyboard is up: add a
// block, the marks, a link, and closing the keyboard, at touch size, since a
// floating bar over a selection is where the phone's own menu already is.

type Mark = { key: string; label: () => string; icon: ReactNode };
const MARKS: Mark[] = [
  { key: KEYS.bold, label: () => t('Bold'), icon: <I.BoldIcon /> },
  { key: KEYS.italic, label: () => t('Italic'), icon: <I.ItalicIcon /> },
  { key: KEYS.underline, label: () => t('Underline'), icon: <I.UnderlineIcon /> },
  { key: KEYS.strikethrough, label: () => t('Strikethrough'), icon: <I.StrikeIcon /> },
  { key: KEYS.code, label: () => t('Code'), icon: <I.InlineCodeIcon /> },
];
const PHONE_MARKS = new Set<string>([KEYS.bold, KEYS.italic, KEYS.strikethrough]);

function selectionRect(): DOMRect | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  return sel.getRangeAt(0).getBoundingClientRect();
}

/** Only an address a reader can follow safely: a web page, mail, or a path
 *  on this instance. A `javascript:` link is refused here as the link
 *  renderer refuses it (nodes.tsx). */
export function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:\/\/|mailto:|\/)/i.test(url)) return url;
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(url)) return `https://${url}`;
  return null;
}

/** A link field for the selection it was opened on. The field takes focus
 *  from the editor, so the selection is saved when it opens and put back
 *  before the link is made. */
function LinkForm({ editor, at, onDone }: { editor: SlateEditor; at: TRange; onDone: () => void }) {
  const current = editor.api.some({ at, match: { type: KEYS.link } });
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const save = () => {
    const href = safeHref(url);
    if (!href) {
      setError(t('Enter a web address, such as https://example.org'));
      return;
    }
    editor.tf.select(at);
    upsertLink(editor, { url: href });
    editor.tf.focus();
    onDone();
  };
  const remove = () => {
    editor.tf.select(at);
    unwrapLink(editor);
    editor.tf.focus();
    onDone();
  };
  return (
    <div className="flex w-popover-width flex-col gap-150 p-150">
      <Field
        name="link-url"
        label={t('Link')}
        placeholder="https://"
        autoFocus
        value={url}
        error={error}
        onChange={(e) => {
          setUrl(e.target.value);
          setError('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            editor.tf.select(at);
            editor.tf.focus();
            onDone();
          }
        }}
      />
      <div className="flex justify-end gap-100">
        {current && (
          <Button emphasis="low" size="sm" onClick={remove}>
            {t('Remove link')}
          </Button>
        )}
        <Button emphasis="high" tone="primary" size="sm" onClick={save}>
          {t('Add link')}
        </Button>
      </div>
    </div>
  );
}

function MarkButtons({ editor, size, only }: { editor: SlateEditor; size: ToolbarSize; only?: Set<string> }) {
  // Read on every selection change, so pressed follows the caret.
  const marks = useEditorSelector((e) => e.api.marks() ?? {}, []);
  return (
    <>
      {MARKS.filter((m) => !only || only.has(m.key)).map((m) => (
        <ToolbarButton
          key={m.key}
          label={m.label()}
          size={size}
          pressed={!!(marks as Record<string, unknown>)[m.key]}
          onPress={() => editor.tf.toggleMark(m.key)}
        >
          {m.icon}
        </ToolbarButton>
      ))}
    </>
  );
}

/** The id the floating toolbar carries, for Alt+F10. */
const TOOLBAR_ID = 'text-toolbar';

/** Over a selection, on a computer. Alt+F10 moves focus into it (the usual
 *  key for an editor's toolbar), the arrows move along it, and Escape puts
 *  focus back in the text, on the same selection. */
export function FloatingToolbar({ focused }: { focused: boolean }) {
  const editor = useEditorRef();
  const expanded = useEditorSelector((e) => !!e.selection && e.api.isExpanded(), []);
  const [linkAt, setLinkAt] = useState<TRange | null>(null);
  const [dismissed, setDismissed] = useState<TRange | null>(null);
  const selection = useEditorSelector((e) => e.selection, []);

  // Open while the text has focus and a selection, and still open while
  // focus is inside it (the text has lost focus to it then).
  const [inside, setInside] = useState(false);
  const open = linkAt !== null || ((focused || inside) && expanded && selection !== dismissed);

  // Focus back in the text: it is the text's toolbar again.
  useEffect(() => {
    if (focused) setInside(false);
  }, [focused]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'F10') {
        e.preventDefault();
        setInside(true);
        document.getElementById(TOOLBAR_ID)?.querySelector<HTMLElement>('button')?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <Floating
      open={open}
      anchor={() => selectionRect() ?? (linkAt ? editor.api.toDOMRange(linkAt)?.getBoundingClientRect() ?? null : null)}
      side="top"
      onDismiss={(by) => {
        setLinkAt(null);
        setInside(false);
        if (by === 'escape') {
          // Back to the text, the selection as it was.
          editor.tf.focus();
          return;
        }
        setDismissed(editor.selection);
      }}
    >
      {linkAt ? (
        <LinkForm editor={editor} at={linkAt} onDone={() => setLinkAt(null)} />
      ) : (
        <Toolbar id={TOOLBAR_ID} label={t('Text')} surface="floating">
          <MarkButtons editor={editor} size="sm" />
          <ToolbarSeparator />
          <ToolbarButton label={t('Link')} onPress={() => editor.selection && setLinkAt(editor.selection)}>
            <I.LinkIcon />
          </ToolbarButton>
        </Toolbar>
      )}
    </Floating>
  );
}

/** Under the page, on a phone, while the editor has the keyboard. */
export function PhoneBar({ shown, onAddBlock }: { shown: boolean; onAddBlock: () => void }) {
  const editor = useEditorRef();
  const [linkAt, setLinkAt] = useState<TRange | null>(null);
  if (!shown && !linkAt) return null;
  if (linkAt) return <LinkForm editor={editor} at={linkAt} onDone={() => setLinkAt(null)} />;
  return (
    <Toolbar label={t('Text')} surface="bar">
      <ToolbarButton label={t('Add a block')} size="touch" onPress={onAddBlock}>
        <I.Plus />
      </ToolbarButton>
      <ToolbarSeparator />
      <MarkButtons editor={editor} size="touch" only={PHONE_MARKS} />
      <ToolbarButton
        label={t('Link')}
        size="touch"
        onPress={() => editor.selection && editor.api.isExpanded() && setLinkAt(editor.selection)}
      >
        <I.LinkIcon />
      </ToolbarButton>
      <ToolbarSpacer />
      <ToolbarButton label={t('Close the keyboard')} size="touch" onPress={() => editor.tf.blur()}>
        <I.KeyboardDown />
      </ToolbarButton>
    </Toolbar>
  );
}
