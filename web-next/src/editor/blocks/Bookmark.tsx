import { useReadOnly, type PlateElementProps } from 'platejs/react';
import { setOn } from '../setOn';
import { t } from '../../i18n';
import { safeHref, storedHref } from '../href';
import { AddressField } from '../nodes';
import { LinkIcon } from '../icons';
import { embedSrc, siteOf } from './bookmark';

// A bookmark (spec 033, T049; mockup D2): a link card, the address and the
// site's name. A YouTube or Vimeo address plays in the page, as in web/. The
// block stores `url` and nothing else (data-model.md, web/'s field): the
// server has no route that fetches a page's title or picture, so the card
// shows what is stored. A writer adds the address in the block; a reader of
// an empty one sees a note.

export function Bookmark({ attributes, children, element, editor }: PlateElementProps) {
  const readOnly = useReadOnly();
  const stored = typeof element.url === 'string' ? element.url : '';
  // Drawn as a link is: http, https or a path (href.ts); a stored
  // javascript: address is not a link.
  const url = storedHref(stored);
  const player = url ? embedSrc(url) : null;
  let body;
  if (player) {
    body = (
      <iframe
        src={player}
        title={url}
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="h-embed-height w-full rounded-lg border-(length:--border-width-hairline) border-border-default"
      />
    );
  } else if (url) {
    body = (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-200 rounded-lg border-(length:--border-width-hairline) border-border-default px-200 py-150 text-text-default hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
      >
        <span aria-hidden="true" className="flex size-button-height-sm items-center justify-center rounded-button bg-hover text-text-muted">
          <LinkIcon />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-md">{url}</span>
          <span className="text-xs text-text-muted">{siteOf(url)}</span>
        </span>
      </a>
    );
  } else if (stored) {
    body = <p className="text-sm text-text-muted">{t('This address cannot be shown.')}</p>;
  } else if (readOnly) {
    body = <p className="text-sm text-text-muted">{t('Nothing added yet.')}</p>;
  } else {
    body = (
      <AddressField
        id={element.id as string}
        label={t('Link address')}
        clean={(typed) => {
          const u = safeHref(typed);
          return u && /^https?:\/\//i.test(u) ? u : null;
        }}
        onSave={(u) => setOn(editor, element, { url: u })}
      />
    );
  }
  return (
    <div {...attributes} className="my-150">
      <div contentEditable={false}>{body}</div>
      {children}
    </div>
  );
}
