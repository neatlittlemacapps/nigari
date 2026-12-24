import { useEffect, useRef, useState } from 'react';
import type { Comment, CommentVersion } from '../api';
import { commentApi as api } from '../comments/commentApi';
import { plural, t } from '../i18n';
import { formatRelative } from '../format';
import { Avatar, toneFor } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Menu, MenuItem } from '../ui/Menu';
import { SidePanel } from '../ui/SidePanel';
import { TextArea } from '../ui/TextArea';
import { groupComments, type OutlineEntry } from '../comments/outline';
import { COMMENT_REACTIONS, reactionGlyph, reactionName } from '../comments/reactions';
import { IS_MAC } from '../platform';
import { MenuIcon } from '../editor/menuIcons';

// A page's comments in the new screen (spec 033 slice 6, T070; mockup
// approved 2026-12-15, C1–C5): a panel beside the page, a sheet on a phone,
// with the comments on the page first and then one group per block, in page
// order. The routes are spec 017's: list, add, resolve, edit, delete,
// versions and reactions, as web/'s panel uses them. There are no replies:
// neither web/ nor the server has them (C5). Its own chunk, loaded when
// the panel first opens: its menu and dialog would otherwise weigh on every
// first load (the bundle cap). The list and the marks' counts are
// comments/useComments.ts, which the page loads at once.

type User = { id: string; name: string; avatar: string };

const SEND_CHORD = IS_MAC ? '⌘↵' : 'Ctrl+↵'; // i18n-ok: key glyphs, the same in every language

export default function CommentsPanel({
  pageId,
  me,
  list,
  reload,
  blocks,
  canWrite,
  open,
  sheet,
  within,
  focus,
  onFocus,
  onClose,
}: {
  pageId: string;
  me: User;
  list: Comment[];
  reload: () => Promise<void>;
  blocks: OutlineEntry[];
  /** Whether the person may write on the page: comment, resolve, react. */
  canWrite: boolean;
  open: boolean;
  sheet: boolean;
  /** Within a row's peek (ui/SidePanel). */
  within?: 'beside' | 'over';
  /** The block the box is on (C4), '' for the page's own box, null for none. */
  focus: string | null;
  onFocus: (blockId: string | null) => void;
  onClose: () => void;
}) {
  const [showResolved, setShowResolved] = useState(false);
  // What is being written, per box ('' the page's): a box leaves the panel
  // when focus moves to another block, and its text must not go with it
  // (code review). A block with a draft keeps its group and its box.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setDraft = (key: string, text: string) => setDrafts((d) => ({ ...d, [key]: text }));
  const boxes = useRef(new Map<string, HTMLTextAreaElement>());
  const groupsEl = useRef(new Map<string, HTMLElement>());
  const openOnes = list.filter((c) => !c.resolvedAt);
  const resolved = list.length - openOnes.length;
  const shown = showResolved ? list : openOnes;
  const blockFocus = focus && focus !== '' ? focus : null;
  const writing = Object.keys(drafts).filter((k) => k !== '' && drafts[k].trim());
  const groups = groupComments(shown, blocks, canWrite ? [...(blockFocus ? [blockFocus] : []), ...writing] : []);

  // The box the panel was opened for takes focus, and its group comes into
  // view (C4); opened from the top bar, the page's own box (web/'s rule:
  // whoever opens it mostly wants to write).
  useEffect(() => {
    if (!open || focus === null) return;
    const id = requestAnimationFrame(() => {
      groupsEl.current.get(focus)?.scrollIntoView({ block: 'nearest' });
      boxes.current.get(focus)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [open, focus]);

  const add = async (blockId: string, body: string) => {
    await api.addComment(pageId, body, blockId);
    await reload();
  };

  return (
    <SidePanel
      open={open}
      sheet={sheet}
      within={within}
      title={t('Comments')}
      count={openOnes.length > 0 ? String(openOnes.length) : undefined}
      closeLabel={t('Close comments')}
      onClose={onClose}
      bar={
        resolved > 0 ? (
          // A toggle that says what it does: the Checkbox has no visible
          // label, and a bare box above the list read as nothing (audit).
          <Button emphasis="low" size="xs" pressed={showResolved} onClick={() => setShowResolved((v) => !v)}>
            {plural(resolved, 'Show {n} resolved', 'Show {n} resolved')}
          </Button>
        ) : undefined
      }
      foot={
        canWrite ? (
          <Compose
            label={t('Comment on the page')}
            placeholder={t('Comment on the page…')}
            boxRef={(el) => setBox(boxes.current, '', el)}
            body={drafts[''] ?? ''}
            onBody={(text) => setDraft('', text)}
            onFocus={() => onFocus('')}
            onSend={(body) => add('', body)}
          />
        ) : undefined
      }
    >
      {groups.length === 0 ? (
        <p className="px-100 py-200 text-sm text-text-muted">{canWrite ? t('No comments yet. Write the first one.') : t('No comments yet.')}</p>
      ) : (
        groups.map((g) => {
          const active = g.blockId !== '' && g.blockId === focus;
          // The quotes through t(): languages quote differently (code review).
          const heading = g.blockId === '' ? t('On the page') : g.blockId === '?' ? t('On a removed block') : t('“{text}”', { text: g.text || t('An empty block') });
          return (
            <section
              key={g.blockId}
              ref={(el) => {
                if (el) groupsEl.current.set(g.blockId, el);
                else groupsEl.current.delete(g.blockId);
              }}
              aria-label={heading}
              data-active={active || undefined}
              className="mb-100 flex flex-col gap-100 rounded-lg p-150 data-active:bg-accent-soft"
            >
              {g.blockId === '' || g.blockId === '?' ? (
                <h3 className="m-0 truncate text-xs text-text-muted">{heading}</h3>
              ) : (
                // The block's first line: a press takes the page to it and
                // puts the box on it.
                <Button
                  emphasis="low"
                  size="xs"
                  // The whole first line, where the head cuts it (audit).
                  title={g.text || undefined}
                  onClick={() => {
                    document.querySelector(`[data-comment-block="${CSS.escape(g.blockId)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                    onFocus(g.blockId);
                  }}
                >
                  <span className="truncate text-xs">{heading}</span>
                </Button>
              )}
              {g.comments.map((c) => (
                <CommentItem key={c.id} comment={c} me={me} canWrite={canWrite} sheet={sheet} onChanged={reload} />
              ))}
              {(active || writing.includes(g.blockId)) && canWrite && (
                <Compose
                  label={t('Comment on this block')}
                  placeholder={t('Comment on this block…')}
                  boxRef={(el) => setBox(boxes.current, g.blockId, el)}
                  body={drafts[g.blockId] ?? ''}
                  onBody={(text) => setDraft(g.blockId, text)}
                  onSend={(body) => add(g.blockId, body)}
                />
              )}
            </section>
          );
        })
      )}
    </SidePanel>
  );
}

function setBox(map: Map<string, HTMLTextAreaElement>, key: string, el: HTMLTextAreaElement | null) {
  if (el) map.set(key, el);
  else map.delete(key);
}

/** A box and its Send button. ⌘/Ctrl+Enter sends and Enter starts a new
 *  line, as in web/: people write more than one line here. What failed to
 *  send stays in the box. */
function Compose({
  label,
  placeholder,
  boxRef,
  body,
  onBody: setBody,
  onFocus,
  onSend,
}: {
  label: string;
  placeholder: string;
  boxRef: (el: HTMLTextAreaElement | null) => void;
  /** The text, kept by the panel (its drafts). */
  body: string;
  onBody: (text: string) => void;
  onFocus?: () => void;
  onSend: (body: string) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const send = async () => {
    const text = body.trim();
    if (!text) return;
    setBody('');
    setError('');
    try {
      await onSend(text);
    } catch (e) {
      setBody(text);
      setError((e as Error).message || t('Could not post the comment'));
    }
  };
  return (
    <form
      className="flex flex-col gap-100"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <TextArea
        ref={boxRef}
        label={label}
        placeholder={placeholder}
        value={body}
        onFocus={onFocus}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void send();
          }
        }}
      />
      {error && (
        <p role="alert" className="m-0 text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-100">
        <span className="mr-auto text-xs text-text-muted">{t('{chord} to send', { chord: SEND_CHORD })}</span>
        <Button emphasis="high" tone="primary" size="sm" type="submit" disabled={!body.trim()}>
          {t('Send')}
        </Button>
      </div>
    </form>
  );
}

/** One comment (C5): who and when, the text, which its author can edit in
 *  place, "edited" for its earlier texts, its reactions, and the commands:
 *  react, resolve, and for its author edit and delete. The commands are
 *  always there, not on hover: a phone has none, and a keyboard reaches
 *  them in order. */
function CommentItem({ comment: c, me, canWrite, sheet, onChanged }: { comment: Comment; me: User; canWrite: boolean; sheet: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body);
  const [versions, setVersions] = useState<CommentVersion[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [error, setError] = useState('');
  const reactButton = useRef<HTMLButtonElement>(null);
  const mine = c.authorId === me.id;
  // A refusal is said, not swallowed (code review): the server's own
  // message, under the comment. The list is read again either way.
  const run = (p: Promise<unknown>) => {
    setError('');
    void p.catch((e: Error) => setError(e.message || t('That did not work. Try again.'))).then(onChanged);
  };

  return (
    <article data-comment={c.id} data-resolved={c.resolvedAt ? true : undefined} className="flex gap-150 data-resolved:opacity-(--button-disabled-opacity)">
      <Avatar name={c.authorName} picture={c.authorAvatar} tone={toneFor(c.authorId)} />
      <div className="flex min-w-0 flex-col gap-50">
        <div className="flex flex-wrap items-center gap-100">
          <span className="text-sm font-button text-text-default">{c.authorName}</span>
          <span className="text-xs text-text-muted">{formatRelative(c.createdAt)}</span>
          {c.editedAt && (
            <Button
              emphasis="low"
              size="xs"
              pressed={versions !== null}
              onClick={() => {
                if (versions) setVersions(null);
                else void api.commentVersions(c.id).then(setVersions, () => setVersions([]));
              }}
            >
              {t('edited')}
            </Button>
          )}
        </div>
        {editing ? (
          <form
            className="flex flex-col gap-100"
            onSubmit={(e) => {
              e.preventDefault();
              const text = draft.trim();
              if (!text) return;
              // Closed only once saved: on a refusal the new text stays in
              // the box with the reason (web/'s rule; code review).
              setError('');
              api.editComment(c.id, text).then(
                () => {
                  setEditing(false);
                  void onChanged();
                },
                (e: Error) => setError(e.message || t('That did not work. Try again.')),
              );
            }}
          >
            <TextArea
              label={t('Edit the comment')}
              value={draft}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditing(false);
                  setDraft(c.body);
                }
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="flex gap-100">
              <Button emphasis="high" tone="primary" size="sm" type="submit" disabled={!draft.trim()}>
                {t('Save')}
              </Button>
              <Button
                emphasis="low"
                size="sm"
                onClick={() => {
                  setEditing(false);
                  setDraft(c.body);
                }}
              >
                {t('Cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="m-0 text-md break-words whitespace-pre-wrap text-text-default">{c.body}</p>
        )}
        {versions && (
          <ol aria-label={t('Earlier texts')} className="m-0 flex list-none flex-col gap-50 p-0">
            {versions.length === 0 ? (
              <li className="text-xs text-text-muted">{t('No earlier texts.')}</li>
            ) : (
              // Index too: two edits in one second share a time.
              versions.map((v, i) => (
                <li key={`${i}-${v.replacedAt}`} className="text-xs text-text-muted">
                  {t('Until {when}: {text}', { when: formatRelative(v.replacedAt), text: v.body })}
                </li>
              ))
            )}
          </ol>
        )}
        {error && (
          <p role="alert" className="m-0 text-xs text-danger">
            {error}
          </p>
        )}
        {(c.reactions.length > 0 || canWrite) && (
          <div className="flex flex-wrap items-center gap-50">
            {c.reactions.map((r) => (
              <Button
                key={r.reaction}
                emphasis="low"
                size="xs"
                pressed={r.mine}
                disabled={!canWrite}
                aria-label={t('{reaction}: {n}', { reaction: reactionName(r.reaction), n: r.count })}
                title={r.users.map((u) => u.name).join(', ')}
                onClick={() => run(api.setReaction(c.id, r.reaction, !r.mine))}
              >
                {`${reactionGlyph(r.reaction)} ${r.count}`}
              </Button>
            ))}
            {canWrite && (
              <>
                <Button ref={reactButton} emphasis="low" size="xs" icon={<MenuIcon fn="react" />} label={t('React')} aria-haspopup="menu" onClick={() => setPicker(true)} />
                <Button
                  emphasis="low"
                  size="xs"
                  icon={c.resolvedAt ? <MenuIcon fn="reopen" /> : <MenuIcon fn="resolve" />}
                  label={c.resolvedAt ? t('Reopen') : t('Resolve')}
                  onClick={() => run(api.resolveComment(c.id, !c.resolvedAt))}
                />
                {mine && !editing && (
                  <Button
                    emphasis="low"
                    size="xs"
                    icon={<MenuIcon fn="edit" />}
                    label={t('Edit')}
                    onClick={() => {
                      setDraft(c.body);
                      setEditing(true);
                    }}
                  />
                )}
                {mine && <Button emphasis="low" size="xs" tone="destructive" icon={<MenuIcon fn="delete" />} label={t('Delete')} onClick={() => run(api.deleteComment(c.id))} />}
              </>
            )}
          </div>
        )}
        <Menu
          open={picker}
          onClose={() => setPicker(false)}
          onClosed={() => reactButton.current?.focus()}
          anchor={() => reactButton.current?.getBoundingClientRect() ?? null}
          sheet={sheet}
          label={t('React')}
          backLabel={t('Back')}
        >
          {COMMENT_REACTIONS.map((r) => {
            const had = c.reactions.find((x) => x.reaction === r.key)?.mine ?? false;
            return (
              <MenuItem
                key={r.key}
                icon={<span aria-hidden="true">{r.glyph}</span>}
                label={reactionName(r.key)}
                checked={had}
                multiple
                onClick={() => {
                  setPicker(false);
                  run(api.setReaction(c.id, r.key, !had));
                }}
              />
            );
          })}
        </Menu>
      </div>
    </article>
  );
}
