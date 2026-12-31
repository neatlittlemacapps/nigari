import { useMemo } from 'react';
import { COVER_GRADIENTS } from '../../../web/src/covers';
import { collectTags, suggestTags } from '../../../web/src/tagSuggest';
import { TAG_PALETTE } from '../../../web/src/tags';
import { api } from '../api';
import { pickerLabels } from '../editor/blocks/pickerLabels';
import { formatNumber } from '../format';
import { t } from '../i18n';
import { useTouch } from '../router';
import { Button } from '../ui/Button';
import { CoverPicker } from '../ui/CoverPicker';
import { IconPicker } from '../ui/IconPicker';
import type { Tag } from '../ui/TagChips';
import { TagField } from '../ui/TagField';
import { hueOf } from './tagHue';
import { usePageHost } from './pageHost';
import type { PageHead } from './usePageHead';

// The parts of a page's head that change it (spec 037, T004): the pickers for
// icon and cover, the row that offers what is missing, and the tag field.
// Loaded on demand (PageHead.tsx): they bring menus and popovers, which the
// first load does without.

type Part = { head: PageHead };

const glyph = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-md">
    <path d={d} />
  </svg>
);
const SMILE = glyph('M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01');
const PICTURE = glyph('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01');
const LINES = glyph('M4 6h16M4 12h10M4 18h13');

/** Sends a picture and hands on where it is, or says why not. */
const sending = (head: PageHead, use: (url: string) => void) => async (file: File) => {
  head.say('');
  try {
    use((await api.upload(file, () => {})).url);
  } catch (e) {
    head.say((e instanceof Error && e.message) || t('Upload failed'));
  }
};

const pageIcon = (onUpload: (file: File) => Promise<void>) => ({
  onUpload,
  labels: {
    upload: t('Upload'),
    pick: t('Upload picture'),
    uploading: t('Loading…'),
    hint: t('PNG, JPG, GIF or SVG. Shown square, as an icon.'),
    style: t('Icon style'),
    outline: t('Lucide'),
    material: t('Material'),
    loading: t('Loading Material icons…'),
  },
});

export function IconPart({ head, finger }: Part & { finger: boolean }) {
  return (
    <IconPicker
      trigger="page"
      page={pageIcon(sending(head, (icon) => head.change({ icon })))}
      finger={finger}
      autoFocus={head.moved === 'icon'}
      value={head.icon}
      onPick={(icon) => head.change({ icon })}
      onRemove={() => {
        head.move('icon');
        head.change({ icon: '' });
      }}
      labels={{ ...pickerLabels(), open: t('Change icon') }}
    />
  );
}

const coverLabels = () => ({ panel: t('Cover'), upload: t('Upload image'), uploading: t('Loading…'), gradient: (n: number) => t('Gradient {n}', { n }) });

export function CoverPart({ head }: Part) {
  const touch = useTouch();
  return (
    <>
      <CoverPicker
        label={t('Change cover')}
        autoFocus={head.moved === 'cover'}
        finger={touch}
        value={head.cover}
        gradients={COVER_GRADIENTS}
        onPick={(cover) => head.change({ cover })}
        onUpload={sending(head, (cover) => head.change({ cover }))}
        labels={coverLabels()}
      />
      <Button emphasis="low" size={touch ? 'finger' : 'sm'} onClick={() => {
          head.move('cover');
          head.change({ cover: '' });
        }}>
        {t('Remove')}
      </Button>
    </>
  );
}

type AddersProps = Part & {
  finger: boolean;
  describing: boolean;
  onDescribe: () => void;
};

/** What the page does not have yet, each a button that adds it. */
export function Adders({ head, finger, describing, onDescribe }: AddersProps) {
  const setIcon = (icon: string) => {
    head.move('icon');
    head.change({ icon });
  };
  const setCover = (cover: string) => {
    head.move('cover');
    head.change({ cover });
  };
  return (
    <div className="flex min-h-button-height-sm flex-wrap items-center gap-50">
      {!head.icon && (
        <IconPicker
          trigger={{ label: t('Emoji'), icon: SMILE }}
          page={pageIcon(sending(head, setIcon))}
          finger={finger}
          autoFocus={head.moved === 'icon'}
          value=""
          onPick={setIcon}
          labels={pickerLabels()}
        />
      )}
      {!head.cover && (
        <CoverPicker label={t('Cover')} icon={PICTURE} autoFocus={head.moved === 'cover'} finger={finger} value="" gradients={COVER_GRADIENTS} onPick={setCover} onUpload={sending(head, setCover)} labels={coverLabels()} />
      )}
      {!head.description && !describing && (
        <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={LINES} onClick={onDescribe}>
          {t('Description')}
        </Button>
      )}
    </div>
  );
}

/** As the server writes them (normalizeTags): no "#", no spaces, each once. */
function clean(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  return tags.flatMap((raw) => {
    const tag = raw.trim().replace(/^#/, '').replace(/\s+/g, '-');
    if (!tag || seen.has(tag.toLowerCase())) return [];
    seen.add(tag.toLowerCase());
    return [tag];
  });
}

const colourName = (colour: string) =>
  ({ gray: t('Grey'), brown: t('Brown'), orange: t('Orange'), yellow: t('Yellow'), green: t('Green'), blue: t('Blue'), purple: t('Purple'), pink: t('Pink'), red: t('Red') })[colour] ?? colour;

export function TagsPart({ head, tags, finger, onColour }: { head: PageHead; tags: readonly Tag[]; finger: boolean; onColour: (tag: string, colour: string) => void }) {
  const host = usePageHost();
  const used = useMemo(() => collectTags(host.pages as Parameters<typeof collectTags>[0]), [host.pages]);
  const suggest = (draft: string) => {
    // One typed in full comes first, or Enter would take a longer one that
    // starts like it ("project" gave "project-a"): suggestTags leaves it out.
    const typed = clean([draft])[0]?.toLowerCase();
    const exact = used.filter((u) => u.tag.toLowerCase() === typed && !head.tags.some((x) => x.toLowerCase() === typed));
    return [...exact, ...suggestTags(used, draft, head.tags)].map((s) => ({ tag: s.tag, hint: 'similar' in s && s.similar ? t('similar') : formatNumber(s.count) }));
  };
  return (
    <TagField
      tags={tags}
      finger={finger}
      suggest={suggest}
      onAdd={(tag) => {
        const next = clean([...head.tags, tag]);
        if (next.length !== head.tags.length) head.change({ tags: next });
      }}
      onRemove={(tag) => head.change({ tags: head.tags.filter((x) => x !== tag) })}
      colours={[{ key: '', name: t('Default'), hue: null }, ...TAG_PALETTE.map((c) => ({ key: c, name: colourName(c), hue: hueOf(c) }))]}
      onColour={onColour}
      labels={{
        field: t('Add a tag'),
        placeholder: head.tags.length ? t('+ Tag') : t('+ Add a tag'),
        suggestions: t('Tags'),
        colour: t('Colour'),
        changeColour: t('Change colour'),
        remove: (tag) => t('Remove tag {tag}', { tag }),
        back: t('Back'),
      }}
    />
  );
}
