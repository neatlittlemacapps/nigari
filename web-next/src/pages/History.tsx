import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Revision } from '../api';
import { MenuIcon } from '../editor/menuIcons';
import VersionBody from '../editor/VersionBody';
import { formatDayAndTime, formatMoment } from '../format';
import { t } from '../i18n';
import { usePhone, useTouch } from '../router';
import { Alert } from '../ui/Alert';
import { toneFor } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { FullScreen } from '../ui/FullScreen';
import { HeadField } from '../ui/HeadField';
import { VersionList, type VersionListProps } from '../ui/VersionList';

// A page's versions (spec 037, T018 and T019; mockup frames 4 to 6): the list
// by day at the left, and the page as it was in the chosen one beside it, so
// that somebody sees what they get before they put it back. web/ lists them
// and shows none. On a phone the two are two steps.
//
// It says when a version was saved and by whom, and no more: one that an
// agent's rewrite left holds the text from before it, one from the browser the
// text as it was saved (R5).

export type HistoryProps = {
  page: { id: string; title: string };
  canEdit: boolean;
  onClose: () => void;
  /** A restore that failed after the screen was left. */
  onFailed: (why: string) => void;
  /** Its text is the page's again. */
  onRestored: () => void;
  returnTo: () => HTMLElement | null | undefined;
};

type Shown = { title: string; content: unknown } | 'gone' | 'failed';

const nameOf = (v: Revision) => (v.by === 'agent' ? t('Agent') : v.authorName || t('unknown'));
/** Text an agent added at the end names no account but "agent". */
const forWhom = (v: Revision) => (v.by === 'agent' && v.authorId ? v.authorName : '');
const byLine = (v: Revision, whom: string | undefined) => {
  if (whom) return t('by an agent, for {name}', { name: whom });
  if (v.by === 'agent') return t('by an agent');
  if (!v.authorName) return t('unknown');
  // From before versions kept it: whose account, and no more than that.
  return v.by === 'unknown' ? t('by {name} or an agent', { name: v.authorName }) : t('by {name}', { name: v.authorName });
};
const gone = (e: unknown) => e instanceof ApiError && e.status === 404;

export default function History({ page, canEdit, onClose, onFailed, onRestored, returnTo }: HistoryProps) {
  const phone = usePhone();
  const touch = useTouch() || phone;
  const [list, setList] = useState<Revision[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  /** On a phone: the chosen one has taken the list's place. */
  const [opened, setOpened] = useState(false);
  const [shown, setShown] = useState<Record<string, Shown>>({});
  const [asking, setAsking] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    api.revisions(page.id).then(
      (got) => {
        setList(got);
        // The newest that differs from the page: there is nothing to see or
        // to put back in the one that is the page.
        setChosen((was) => was ?? (got.find((v) => !v.current) ?? got[0])?.id ?? null);
      },
      () => setFailed(true),
    );
  }, [page.id]);
  useEffect(load, [load]);

  const version = list?.find((v) => v.id === chosen);
  const view = chosen ? shown[chosen] : undefined;
  const visible = !phone || opened;
  const wanted = visible && chosen && !view ? chosen : null;
  useEffect(() => {
    if (!wanted) return;
    const put = (what: Shown) => setShown((s) => ({ ...s, [wanted]: what }));
    api.revision(page.id, wanted).then(put, (e) => put(gone(e) ? 'gone' : 'failed'));
  }, [page.id, wanted]);

  const days = useMemo(() => {
    const out: VersionListProps['days'] = [];
    for (const v of list ?? []) {
      const { day, time } = formatDayAndTime(v.createdAt);
      if (out[out.length - 1]?.label !== day) out.push({ label: day, versions: [] });
      const whom = forWhom(v);
      out[out.length - 1].versions.push({ id: v.id, time, who: nameOf(v), tone: toneFor(v.authorId || v.authorName), hint: v.current ? t('The page now') : whom ? t('for {name}', { name: whom }) : undefined });
    }
    return out;
  }, [list]);

  const choose = (id: string) => {
    setError('');
    setChosen(id);
  };
  const step = (by: -1 | 1) => list?.[list.findIndex((v) => v.id === chosen) + by];
  const restore = () => {
    if (!version || restoring) return;
    setAsking(false);
    setRestoring(true);
    setError('');
    api.restoreRevision(page.id, version.id).then(onRestored, (e) => {
      const why = `${t('Restoring failed')}: ${(e instanceof Error && e.message) || t('Something went wrong. Try again.')}`;
      // Somebody who left meanwhile is told where they are now.
      if (!here.current) return onFailed(why);
      setRestoring(false);
      // Back to the one it was about, if another was chosen meanwhile.
      setChosen(version.id);
      if (gone(e)) setShown((s) => ({ ...s, [version.id]: 'gone' }));
      else setError(why);
    });
  };

  const size = touch ? 'finger' : 'md';
  const when = version && formatDayAndTime(version.createdAt);
  const heading = when ? `${when.day}, ${when.time}` : '';
  const whom = version && forWhom(version);
  const by = version && byLine(version, whom);
  const ready = view && typeof view === 'object';
  const restoreButton = version && canEdit && !version.current && ready && (
    <Button emphasis="high" tone="primary" size={size} disabled={restoring} focusableWhenDisabled onClick={() => setAsking(true)}>
      {t('Restore this version')}
    </Button>
  );

  const empty = list?.length === 0;
  const chooser = failed ? (
    <div className="flex flex-col items-start gap-150 p-100">
      <Alert>{t('The versions could not be loaded.')}</Alert>
      <Button size={size} onClick={load}>
        {t('Try again')}
      </Button>
    </div>
  ) : empty ? (
    <p className="m-0 px-100 py-100 text-sm text-text-muted">{t('No versions yet.')}</p>
  ) : (
    list && (
      <VersionList
        days={days}
        current={chosen ?? undefined}
        follow={!phone}
        autoFocus
        touch={touch}
        onPick={(id) => {
          choose(id);
          setOpened(true);
        }}
      />
    )
  );

  return (
    <>
      <FullScreen
        title={t('Version history')}
        note={page.title || t('Untitled')}
        closeLabel={t('Close')}
        onClose={onClose}
        back={phone && opened ? { label: t('Back to the versions'), onBack: () => setOpened(false) } : undefined}
        returnTo={returnTo}
        touch={touch}
        aside={phone && opened ? undefined : chooser || <span />}
        asideLabel={t('Versions')}
        asideFoot={empty ? t('A version is kept when the page is saved, at most every 2 minutes.') : t('nigari keeps the newest 50 versions of a page.')}
        bodyLabel={heading}
        shows={chosen ?? undefined}
        bar={
          version && (
            <>
              <span className="mr-auto flex min-w-0 flex-wrap items-baseline gap-x-150">
                <h2 className="m-0 text-md font-button text-text-default">{heading}</h2>
                <span className="truncate text-sm text-text-muted">{by}</span>
              </span>
              {version.current && <span className="text-sm whitespace-nowrap text-text-muted">{t('The page now')}</span>}
              <Button emphasis="low" size={size} icon={<MenuIcon fn="moveUp" />} label={t('Newer version')} disabled={!step(-1)} focusableWhenDisabled onClick={() => choose(step(-1)!.id)} />
              <Button emphasis="low" size={size} icon={<MenuIcon fn="moveDown" />} label={t('Older version')} disabled={!step(1)} focusableWhenDisabled onClick={() => choose(step(1)!.id)} />
              {!phone && restoreButton}
            </>
          )
        }
        foot={phone && restoreButton}
      >
        {visible && version && (
          <>
            {error && <Alert>{error}</Alert>}
            {view === 'gone' && <Alert>{t('This version is no longer kept. Newer ones took its place.')}</Alert>}
            {view === 'failed' && (
              <div className="flex flex-col items-start gap-150">
                <Alert>{t('This version could not be loaded.')}</Alert>
                <Button size={size} onClick={() => setShown(({ [version.id]: _, ...rest }) => rest)}>
                  {t('Try again')}
                </Button>
              </div>
            )}
            {ready && (
              <>
                <HeadField kind="title" level={2} readOnly label={t('Title')} value={view.title} placeholder={t('Untitled')} />
                <VersionBody key={version.id} pageId={page.id} content={view.content} />
              </>
            )}
          </>
        )}
      </FullScreen>
      <ConfirmDialog
        open={asking}
        title={version ? t('Restore the version from {when}?', { when: formatMoment(version.createdAt) }) : ''}
        // The title is not part of it (the server's restore), which shows
        // only where the version had another.
        body={[t('The text as it is now is kept as a version first.'), ready && view.title !== page.title && t('The title stays “{title}”.', { title: page.title || t('Untitled') })].filter(Boolean).join(' ')}
        confirmLabel={t('Restore')}
        cancelLabel={t('Cancel')}
        touch={touch}
        onConfirm={restore}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
