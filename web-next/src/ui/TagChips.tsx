import { cva } from 'class-variance-authority';
import { inkClass, tintClass, type Hue } from './hues';

// A page's tags, each on its colour's wash (spec 037, T003). With `edit`, a
// chip's name is a button for its colour and an × takes it off (TagField);
// without, they are read. Apart from TagField so that a reader, and the page
// before its editing part arrived, load no menu. Owns its look: no className
// or style from where it is used.

export type Tag = { name: string; hue: Hue; /** The colour chosen, as the caller stores it. */ colour: string };

export type TagChipsProps = {
  tags: readonly Tag[];
  finger?: boolean;
  edit?: { remove: (tag: string) => string; changeColour: string; onRemove: (tag: string) => void; onColour: (tag: Tag, at: HTMLElement) => void };
};

const chip = cva('inline-flex min-w-0 max-w-full items-center rounded-full font-button', {
  variants: { finger: { true: 'h-button-height-finger text-md', false: 'h-button-height-xs text-sm' }, edit: { true: 'pl-50', false: 'px-200' } },
});
const ring = 'cursor-pointer rounded-full focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';
const cross = cva(`flex h-full shrink-0 items-center justify-center hover:bg-hover ${ring}`, {
  variants: { finger: { true: 'w-button-height-finger', false: 'w-button-height-xs' } },
});

export function TagChips({ tags, finger = false, edit }: TagChipsProps) {
  return (
    <>
      {tags.map((tag) => (
        <span key={tag.name} data-tag={tag.name} className={[chip({ finger, edit: !!edit }), tintClass[tag.hue], inkClass[tag.hue]].join(' ')}>
          {edit ? (
            <>
              <button type="button" title={edit.changeColour} aria-description={edit.changeColour} aria-haspopup="menu" className={`h-full min-w-0 truncate pl-150 ${ring}`} onClick={(e) => edit.onColour(tag, e.currentTarget)}>
                #{tag.name}
              </button>
              <button type="button" aria-label={edit.remove(tag.name)} className={cross({ finger })} onClick={() => edit.onRemove(tag.name)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
                  <path d="M7 7l10 10M17 7L7 17" />
                </svg>
              </button>
            </>
          ) : (
            <span title={`#${tag.name}`} className="truncate">
              #{tag.name}
            </span>
          )}
        </span>
      ))}
    </>
  );
}
