import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, type PageMeta } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import { compareText } from '../format';
import { plural, t } from '../i18n';
import { tagOf } from '../pages/tagHue';
import { useTagColours } from '../pages/tagColours';
import { useNarrow, usePhone, useTouch } from '../router';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FullScreen } from '../ui/FullScreen';
import { PanelInput } from '../ui/PanelParts';
import { PlainText } from '../ui/PlainText';
import { Tabs } from '../ui/Tabs';
import { TemplateList } from '../ui/TemplateList';
import { templateGlyph } from './pageGlyph';
import { templateGone, type PageCommands, type Tell } from './usePageCommands';

// The template gallery (spec 037, T028), as web/ has it: the workspace's
// templates at the left, found by typing or by a tag, and what is in the
// chosen one beside it, so that somebody sees what they copy before they do.
// On a phone the two are two steps.
//
// What is in it is its Markdown export, as text: web/'s choice, and for a
// database a table of its first rows. Somebody else may trash or change a
// template while this is open: the list comes from the shell, which hears of
// it, and the text is read again with the page's own time of change.

export type TemplateGalleryProps = {
  templates: readonly PageMeta[];
  workspace: string;
  commands: PageCommands;
  onClose: () => void;
  returnTo: () => HTMLElement | null | undefined;
};

/** How many rows of a database are shown. */
const ROWS = 50;

/** A database's Markdown with at most `most` rows, and whether some were left
 *  out. Two lines of its table are the head. */
function firstRows(md: string, most: number): { text: string; cut: boolean } {
  const lines = md.split('\n');
  let rows = -2;
  const end = lines.findIndex((l) => l.startsWith('| ') && ++rows > most);
  return end < 0 ? { text: md, cut: false } : { text: lines.slice(0, end).join('\n'), cut: true };
}

type Said = { text: string; failed?: boolean; action?: { label: string; run: () => void } };
type Shown = { text: string; cut: boolean } | 'failed';

const titleOf = (p: PageMeta) => p.title || t('Untitled');
const versionOf = (p: PageMeta) => `${p.id} ${p.updatedAt}`;

export default function TemplateGallery({ templates, workspace, commands, onClose, returnTo }: TemplateGalleryProps) {
  const phone = usePhone();
  const narrow = useNarrow();
  const touch = useTouch() || phone;
  const size = touch ? 'finger' : 'md';
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const [chosen, setChosen] = useState('');
  /** On a phone: the chosen one has taken the list's place. */
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [said, setSaid] = useState<Said | null>(null);
  const [making, setMaking] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const tell: Tell = (text, failed, action) => setSaid(text ? { text, failed, action } : null);
  const [colours] = useTagColours(workspace, (why) => tell(why, true));

  const tags = useMemo(() => [...new Set(templates.flatMap((p) => p.tags ?? []))].sort(compareText), [templates]);
  // The last template with the tag may have gone.
  const category = tags.includes(picked) ? picked : '';
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const has = (text: string | undefined) => !!text?.toLowerCase().includes(q);
    return templates
      .filter((p) => !category || p.tags?.includes(category))
      .filter((p) => !q || has(titleOf(p)) || has(p.description) || !!p.tags?.some((tag) => has(`#${tag}`)))
      .sort((a, b) => compareText(titleOf(a), titleOf(b)));
  }, [templates, query, category]);
  // What is shown is always one the list offers. Once the one on the screen
  // went, none is until somebody picks: another one under the same Delete would
  // take the second press of a double one (code review).
  const [emptied, setEmptied] = useState(false);
  const current = list.find((p) => p.id === chosen) ?? (emptied || (phone && opened) ? undefined : list[0]);

  const last = useRef<PageMeta>();
  /** What went, or is on its way, by somebody's own doing here. */
  const mine = useRef(new Set<string>());
  useLayoutEffect(() => {
    const was = last.current;
    if (!was || templates.some((p) => p.id === was.id)) return;
    // Once: brought back by Undo, it may go again by somebody else.
    if (!mine.current.delete(was.id)) setSaid({ text: templateGone(was.title), failed: true });
    // Undo has it on the screen again.
    setChosen(was.id);
    setEmptied(true);
    setOpened(false);
  }, [templates]);
  // The button that had the focus went with it.
  useEffect(() => {
    if (emptied && !touch && document.activeElement === document.body) input.current?.focus();
  }, [emptied, touch]);
  useEffect(() => {
    last.current = !phone || opened ? current : undefined;
  });

  const visible = !phone || opened;
  const version = current && versionOf(current);
  const view = version ? shown[version] : undefined;
  const wanted = visible && current && !view ? current : undefined;
  const wantedVersion = wanted && versionOf(wanted);
  useEffect(() => {
    if (!wanted || !wantedVersion) return;
    const put = (what: Shown) => setShown((s) => ({ ...s, [wantedVersion]: what }));
    // One more than is shown, to know whether there are more.
    api.exportText(wanted.id, ROWS + 1).then(
      (md) => put(wanted.type === 'collection' ? firstRows(md, ROWS) : { text: md, cut: false }),
      () => put('failed'),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedVersion]);

  // Typing finds one at once. Not under a finger: the keyboard would rise over
  // the list. As the field comes, which is after the gallery itself: the
  // dialog draws what is in it a step later.
  const field = useCallback(
    (el: HTMLInputElement | null) => {
      input.current = el;
      if (!touch) el?.focus();
    },
    [touch],
  );

  const use = () => {
    if (!current || making) return;
    setMaking(true);
    void commands.fromTemplate(current.id, tell).then((made) => {
      setMaking(false);
      if (made) onClose();
    });
  };
  /** Something that takes the template out of the list. */
  const away = (what: (p: PageMeta) => Promise<boolean>) => () => {
    if (!current || mine.current.has(current.id)) return;
    const { id } = current;
    mine.current.add(id);
    void what(current).then((went) => void (!went && mine.current.delete(id)));
  };
  const removeFlag = away((p) => commands.removeTemplateFlag(p.id, tell));
  const trash = away((p) => commands.trash(p, (why) => tell(why, true), tell));

  const message = said && (
    <div className="flex flex-wrap items-center gap-100">
      <Alert tone={said.failed ? 'danger' : 'note'}>{said.text}</Alert>
      {said.action && (
        <Button size={touch ? 'finger' : 'sm'} onClick={said.action.run}>
          {said.action.label}
        </Button>
      )}
    </div>
  );

  const cards = list.length ? (
    <TemplateList
      label={t('Templates')}
      templates={list.map((p) => ({ id: p.id, title: titleOf(p), icon: templateGlyph(p), description: p.description, tags: (p.tags ?? []).map((tag) => tagOf(tag, colours)) }))}
      current={visible ? current?.id : undefined}
      follow={!phone}
      touch={touch}
      onPick={(id) => {
        setSaid(null);
        setChosen(id);
        setEmptied(false);
        setOpened(true);
        // What did not load is asked for again.
        setShown((s) => Object.fromEntries(Object.entries(s).filter(([, what]) => what !== 'failed')));
      }}
    />
  ) : (
    <p className="m-0 px-100 py-100 text-sm text-text-muted">{templates.length ? t('No template matches') : t('No templates yet.')}</p>
  );
  /** Another list: its first one is shown again. */
  const narrowTo = (change: () => void) => {
    change();
    setEmptied(false);
  };
  const chooser = (
    <div className="flex flex-col gap-150">
      {message}
      <PanelInput inputRef={field} label={t('Search templates…')} placeholder={t('Search templates…')} value={query} finger={touch} onChange={(text) => narrowTo(() => setQuery(text))} />
      {tags.length > 0 ? (
        <Tabs label={t('Tags')} finger={touch} value={category} onValueChange={(tag) => narrowTo(() => setPicked(tag))} items={[{ value: '', label: t('All') }, ...tags.map((tag) => ({ value: tag, label: tag }))]}>
          {cards}
        </Tabs>
      ) : (
        cards
      )}
    </div>
  );

  const main = (
    <Button emphasis="high" tone="primary" size={size} disabled={!current || making} focusableWhenDisabled onClick={use}>
      {t('Use template')}
    </Button>
  );
  return (
    <FullScreen
      title={t('Templates')}
      closeLabel={t('Close')}
      onClose={onClose}
      back={phone && opened ? { label: t('Back to the templates'), onBack: () => setOpened(false) } : undefined}
      returnTo={returnTo}
      touch={touch}
      aside={phone && opened ? undefined : chooser}
      asideLabel={t('Templates')}
      asideFoot={
        <>
          {plural(templates.length, '{n} template', '{n} templates')}
          {' · '}
          {t('A template is a snapshot: using one copies it, and from then on the two have nothing to do with each other.')}
        </>
      }
      bodyLabel={current ? titleOf(current) : t('Templates')}
      shows={current?.id}
      bar={
        current && (
          <>
            <span className="mr-auto flex min-w-0 items-baseline gap-150">
              <h2 className="m-0 truncate text-md font-button text-text-default">{titleOf(current)}</h2>
              {current.type === 'collection' && <span className="shrink-0 text-sm text-text-muted">{t('Collection')}</span>}
            </span>
            {/* A long title is cut, never a button. */}
            <span className="flex shrink-0 items-center gap-100">
              {narrow ? (
                <>
                  <Button emphasis="low" size={size} icon={<MenuIcon fn="removeTemplateFlag" />} label={t('Remove template flag')} onClick={removeFlag} />
                  <Button emphasis="low" tone="destructive" size={size} icon={<MenuIcon fn="delete" />} label={t('Delete')} onClick={trash} />
                </>
              ) : (
                <>
                  <Button size={size} onClick={removeFlag}>
                    {t('Remove template flag')}
                  </Button>
                  <Button tone="destructive" size={size} onClick={trash}>
                    {t('Delete')}
                  </Button>
                </>
              )}
              {!phone && main}
            </span>
          </>
        )
      }
      foot={phone && main}
    >
      {visible && (
        <>
          {phone && message}
          {!templates.length && <p className="m-0 text-sm text-text-muted">{t('Save any page as a template from its ⋯ menu. The page itself stays untouched.')}</p>}
          {current && !view && <p className="m-0 text-sm text-text-muted">{t('Loading…')}</p>}
          {view === 'failed' && <p className="m-0 text-sm text-text-muted">{t('No preview available.')}</p>}
          {view && view !== 'failed' && (
            <>
              <PlainText text={view.text} />
              {view.cut && <p className="m-0 text-sm text-text-muted">{t('Only the first {n} rows are shown here.', { n: ROWS })}</p>}
            </>
          )}
        </>
      )}
    </FullScreen>
  );
}
