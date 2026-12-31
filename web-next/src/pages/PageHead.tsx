import { lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { usePhone, useTouch } from '../router';
import { Alert } from '../ui/Alert';
import { Cover } from '../ui/Cover';
import { HeadField } from '../ui/HeadField';
import { OnDemand } from '../ui/OnDemand';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { TagChips } from '../ui/TagChips';
import { tagOf } from './tagHue';
import { usePageHost } from './pageHost';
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

const parts = () => import('./HeadParts');
const IconPart = lazy(() => parts().then((m) => ({ default: m.IconPart })));
const CoverPart = lazy(() => parts().then((m) => ({ default: m.CoverPart })));
const Adders = lazy(() => parts().then((m) => ({ default: m.Adders })));
const TagsPart = lazy(() => parts().then((m) => ({ default: m.TagsPart })));

/** What the server keeps of either (server/ops.go). */
const MOST = 2000;

/** Across the whole width, above the page's column. */
export function PageCover({ head, canEdit }: { head: Head; canEdit: boolean }) {
  const finger = usePhone();
  // Shown for a page that has one. The part that adds one is in the head.
  if (!head.cover) return null;
  return (
    <Cover value={head.cover} finger={finger}>
      {canEdit && (
        <OnDemand>
          <CoverPart head={head} />
        </OnDemand>
      )}
    </Cover>
  );
}

export type PageHeadProps = {
  head: Head;
  canEdit: boolean;
  /** 2 beside another page, whose title is the screen's heading. */
  level: 1 | 2;
  /** The title takes the focus: a page just made. */
  naming?: boolean;
  onNamed?: () => void;
  /** Enter in the title: on to what is under the head. */
  onEnter: () => void;
};

export function PageHead({ head, canEdit, level, naming, onNamed, onEnter }: PageHeadProps) {
  const { tagColours } = usePageHost();
  const touch = useTouch();
  const phone = usePhone();
  const finger = touch || phone;
  const title = useRef<HTMLTextAreaElement>(null);
  // Asked for, and nothing written yet.
  const [describing, setDescribing] = useState(false);
  // What was just put there or taken away, whose button had the focus and is
  // gone: what stands in its place takes it.
  const [moved, setMoved] = useState<'icon' | 'cover' | null>(null);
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
            {canEdit ? (
              <OnDemand loading={<StillIcon value={icon} />} failed={<StillIcon value={icon} />}>
                <IconPart head={head} finger={finger} autoFocus={moved === 'icon'} onMoved={() => setMoved('icon')} />
              </OnDemand>
            ) : (
              <StillIcon value={icon} />
            )}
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
      {canEdit && missing && (
        <OnDemand loading={kept(null)}>
          <Adders
            head={head}
            finger={finger}
            focus={moved}
            describing={describing}
            onDescribe={() => setDescribing(true)}
            onMoved={setMoved}
          />
        </OnDemand>
      )}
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
      {canEdit ? (
        <OnDemand loading={kept(chips)} failed={kept(chips)}>
          <TagsPart head={head} tags={tags} finger={finger} />
        </OnDemand>
      ) : (
        tags.length > 0 && kept(chips)
      )}
      {said && <Alert>{said}</Alert>}
    </div>
  );
}

const StillIcon = ({ value }: { value: string }) => (
  <span aria-hidden="true" className="flex p-50">
    <SymbolGlyph value={value} large="page" />
  </span>
);
