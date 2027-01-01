import { useEffect, useReducer, useRef, type ReactNode } from 'react';
import { LockIcon } from '../editor/icons';
import { t } from '../i18n';
import { usePhone, useTouch } from '../router';
import { Alert } from '../ui/Alert';
import { Cover } from '../ui/Cover';
import { HeadField } from '../ui/HeadField';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { TagChips } from '../ui/TagChips';
import { tagOf } from './tagHue';
import { useTagColours } from './tagColours';
import type { PageHead as Head } from './usePageHead';

// The head of a page (spec 037, T004), as web/ has it: cover, icon, title, a
// row that offers what is missing, description, tags. The same on a document,
// a database's row and a database, on a screen of its own and beside another.
//
// In the first load: what a reader sees, and the fields for title and
// description. The pickers and the tag field are HeadParts, loaded beside the
// editor; until they are there the icon, the cover and the tags show without
// them, in the same place. If they do not arrive, that is how they stay, and
// the page can still be read and written.

// Not React.lazy: here they wait for an idle moment, so the text comes first,
// and what stands in their place is this file's own until they are there.

type Parts = typeof import('./HeadParts');
let loaded: Parts | null = null;

/** HeadParts once it is there, null before and where nothing can be changed. */
function useParts(canEdit: boolean): Parts | null {
  const [, again] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!canEdit || loaded) return;
    let alive = true;
    const load = () =>
      void import('./HeadParts').then(
      (m) => {
        loaded = m;
        if (alive) again();
      },
      (e: unknown) => console.warn("The parts of a page's head did not load:", e),
    );
    // Safari has no idle callback.
    const idle = 'requestIdleCallback' in window;
    const wait = idle ? requestIdleCallback(load, { timeout: 1000 }) : setTimeout(load, 200);
    return () => {
      alive = false;
      if (idle) cancelIdleCallback(wait as number);
      else clearTimeout(wait);
    };
  }, [canEdit]);
  return canEdit ? loaded : null;
}

/** What the server keeps of either (server/ops.go). */
const MOST = 2000;

/** Across the whole width, above the page's column. */
export function PageCover({ head, canEdit }: { head: Head; canEdit: boolean }) {
  const finger = usePhone();
  const touch = useTouch();
  const parts = useParts(canEdit);
  // Shown for a page that has one. The part that adds one is in the head.
  if (!head.cover) return null;
  return (
    <Cover value={head.cover} finger={finger} touch={touch}>
      {parts && <parts.CoverPart head={head} />}
    </Cover>
  );
}

export type PageHeadProps = {
  head: Head;
  canEdit: boolean;
  /** 2 beside another page, whose title is the screen's heading. */
  level: 1 | 2;
  /** Only its owner and the workspace's admins see it: said under the title, to
   *  whoever reads it, as a phone's top bar has no lock. */
  isPrivate: boolean;
  /** It has a public link, which being private does not end: said with it. */
  shared: boolean;
  /** The title takes the focus: a page just made. */
  naming?: boolean;
  onNamed?: () => void;
  /** Enter in the title: on to what is under the head. */
  onEnter: () => void;
};

export function PageHead({ head, canEdit, level, isPrivate, shared, naming, onNamed, onEnter }: PageHeadProps) {
  const [tagColours, onTagColour] = useTagColours(head.workspaceId, head.say);
  const parts = useParts(canEdit);
  const touch = useTouch();
  const phone = usePhone();
  const finger = touch || phone;
  const title = useRef<HTMLTextAreaElement>(null);
  const { describing, setDescribing } = head;
  // A field that goes while it is typed in says no goodbye (blur).
  const { typing } = head;
  useEffect(() => () => typing(null), [typing]);
  useEffect(() => {
    if (!naming || !title.current) return;
    title.current.focus();
    onNamed?.();
    // Once for each time it is asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [naming]);

  const { icon, cover, description } = head;
  const tags = head.tags.map((name) => tagOf(name, tagColours));
  const said = head.error || (head.why && `${t('Not saved')}: ${head.why}`) || (head.stuck && t('Not saved. It is sent again as soon as the server can be reached.'));
  const chips = <TagChips tags={tags} finger={false} />;
  const kept = (what: ReactNode) => <div className="flex min-h-button-height-sm flex-wrap items-center gap-100">{what}</div>;
  const missing = !icon || !cover || (!description && !describing);
  return (
    <div className="flex flex-col gap-200">
      {icon && (
        // Half over the cover, where there is one.
        <div data-docked={!!cover || undefined} className="relative flex data-docked:h-400">
          <div data-docked={!!cover || undefined} className="flex data-docked:absolute data-docked:bottom-0">
            {parts ? <parts.IconPart head={head} finger={finger} /> : <StillIcon value={icon} />}
          </div>
        </div>
      )}
      <HeadField
        ref={title}
        kind="title"
        level={level}
        label={t('Title')}
        value={head.title}
        placeholder={t('Untitled')}
        readOnly={!canEdit}
        most={MOST}
        onChange={(value) => head.change({ title: value })}
        onEnter={onEnter}
        onFocus={() => head.typing('title')}
        onBlur={() => head.typing(null)}
      />
      {isPrivate && (
        <p className="m-0 flex items-center gap-100 text-sm text-text-muted">
          <span className="flex shrink-0">
            <LockIcon />
          </span>
          {shared ? t('Private in this workspace, but shared to the web: anyone with the link can still read it.') : t('Private: only its owner and this workspace’s admins can see it.')}
        </p>
      )}
      {canEdit &&
        missing &&
        (parts ? <parts.Adders head={head} finger={finger} describing={describing} onDescribe={() => head.describe(true)} /> : kept(null))}
      {(description || (canEdit && describing)) && (
        <HeadField
          kind="description"
          label={t('Description')}
          value={description}
          placeholder={t('Add a description…')}
          readOnly={!canEdit}
          most={MOST}
          autoFocus={describing && !description}
          onChange={(value) => {
            // Emptied, it stays until it is left.
            setDescribing(true);
            head.change({ description: value });
          }}
          onFocus={() => head.typing('description')}
          onBlur={() => {
            head.typing(null);
            setDescribing(false);
          }}
        />
      )}
      {parts ? <parts.TagsPart head={head} tags={tags} finger={finger} onColour={onTagColour} /> : (canEdit || tags.length > 0) && kept(chips)}
      {said ? <Alert>{said}</Alert> : head.note && <Alert tone="note">{head.note}</Alert>}
    </div>
  );
}

const StillIcon = ({ value }: { value: string }) => (
  <span aria-hidden="true" className="flex p-50">
    <SymbolGlyph value={value} large="page" />
  </span>
);
