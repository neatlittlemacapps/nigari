import { useRef, useState, type KeyboardEvent } from 'react';
import { useEditorRef, useEditorSelector } from 'platejs/react';
import { api } from '../api';
import { t } from '../i18n';
import { Floating } from '../ui/Floating';
import { SymbolGlyph } from '../ui/IconPicker';
import { OptionList, optionId, type OptionGroup } from '../ui/OptionList';
import { linkQuery } from './linkQuery';
import { forgetPages, usePageId, usePages } from './blocks/pageContext';
import { caretRect, textBeforeCaret } from './SlashMenu';
import { PageLinkIcon } from './icons';

// The page-link menu (spec 033, T053): "[[" lists the person's pages, what
// follows filters them by title, and a last choice makes a new page of that
// title, as in web/. Picking one replaces "[[query" with a link to the page.
// Keyboard and announcement as the slash menu's: the caret stays in the text.

const LIST_ID = 'link-menu';
/** As many as web/ lists; the filter narrows a long list. */
const MAX = 12;
const CREATE = 'create';

export function useLinkMenu(enabled: boolean) {
  const editor = useEditorRef();
  const pageId = usePageId();
  const query = useEditorSelector((e) => (enabled ? linkQuery(textBeforeCaret(e) ?? '') : null), [enabled]);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const open = query !== null && query !== dismissed;
  // Asked again each time the menu opens, so a page made meanwhile is there.
  const pages = usePages(open);
  if (query === null && dismissed !== null) setDismissed(null);

  const q = (query ?? '').trim().toLowerCase();
  const here = pages?.find((p) => p.id === pageId);
  const matches = (pages ?? [])
    .filter((p) => !p.trashed && !p.isTemplate && p.id !== pageId)
    .filter((p) => (p.title || t('Untitled')).toLowerCase().includes(q))
    .slice(0, MAX);
  const groups: OptionGroup[] = [
    {
      label: t('Pages'),
      options: matches.map((p) => ({ key: p.id, label: p.title || t('Untitled'), icon: <SymbolGlyph value={p.icon || '📄'} /> })),
    },
  ];
  // Made in the workspace of the page being written, at its top.
  if (q && here) {
    groups.push({
      label: t('New page'),
      options: [{ key: CREATE, label: t('Create “{title}”', { title: (query ?? '').trim() }), icon: <PageLinkIcon /> }],
    });
  }
  const order = groups.flatMap((g) => g.options.map((o) => o.key));
  const current = active && order.includes(active) ? active : (order[0] ?? null);

  const insert = (target: string, label: string) => {
    const sel = editor.selection;
    // The query as the text holds it now, not as it was drawn: text typed
    // while a new page was being made moved the caret (review).
    const now = linkQuery(textBeforeCaret(editor) ?? '');
    if (!sel || now === null) return;
    // "[[query" out, counted in characters back from the caret across the
    // block's leaves: the caret's own leaf can be shorter, when part of the
    // query is bold, and the link was then silently not made (review).
    const from = editor.api.before(sel.anchor, { distance: now.length + 2, unit: 'character' });
    if (!from) return;
    // Then the link and a space after it, so the person types on outside it.
    editor.tf.delete({ at: { anchor: from, focus: sel.anchor } });
    editor.tf.insertNodes([{ type: 'page_link', pageId: target, label, children: [{ text: '' }] }], { select: true });
    editor.tf.move({ unit: 'offset' });
    editor.tf.insertText(' ');
    setActive(null);
    editor.tf.focus();
  };

  // A page is being made: a second Enter while it is would make another.
  const making = useRef(false);
  const pick = async (key: string) => {
    if (making.current) return;
    if (key !== CREATE) {
      const p = matches.find((m) => m.id === key);
      if (p) insert(p.id, p.title);
      return;
    }
    const title = (query ?? '').trim();
    if (!here || !title) return;
    making.current = true;
    try {
      const made = await api.createPage(here.workspaceId, title);
      forgetPages();
      insert(made.id, made.title || title);
    } catch (e) {
      // The menu stays open on the text, so the person can try again.
      console.error('nigari: the page-link menu could not make a page', e);
    } finally {
      making.current = false;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissed(query);
      return;
    }
    if (order.length === 0) return;
    const i = current ? order.indexOf(current) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(order[(i + step + order.length) % order.length]);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      if (current) void pick(current);
    }
  };

  const menu = (
    <Floating open={open} anchor={() => caretRect(editor)} side="bottom" onDismiss={() => setDismissed(query)}>
      <OptionList
        id={LIST_ID}
        label={t('Link to a page')}
        groups={groups}
        active={current}
        onActivate={setActive}
        onPick={(k) => void pick(k)}
        empty={pages ? t('No page matches “{query}”', { query: query ?? '' }) : t('Loading…')}
      />
    </Floating>
  );

  return {
    open,
    menu,
    onKeyDown,
    editableProps: open
      ? {
          'aria-controls': LIST_ID,
          'aria-expanded': true,
          'aria-activedescendant': current ? optionId(LIST_ID, current) : undefined,
        }
      : {},
  };
}
