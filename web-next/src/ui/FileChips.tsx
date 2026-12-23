import { cva } from 'class-variance-authority';

// The files of a value, small (spec 035, T009): each a thumbnail of itself or
// a page glyph, and its name, opening the file in a new tab. On one line with
// "+N" in a cell; wrapping, all of them, on a row's page. The editor for files
// comes with the cell editors (T015). Owns its look: no className or style
// from where it is used.

export type FileChipsProps = {
  /** The list's name, already translated: the property's. */
  label: string;
  files: { url: string; name: string; image: boolean }[];
  /** Files left out after these, already translated ("+2"). */
  more?: string;
  wrap?: boolean;
  /** finger: 44px high, for a phone. */
  size?: 'xs' | 'finger';
};

const chip = cva(
  'inline-flex min-w-0 max-w-file-list-chip-max items-center gap-100 rounded-sm bg-hover px-100 text-sm text-text-default hover:bg-active focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { size: { xs: 'h-button-height-xs', finger: 'h-button-height-finger' } } },
);

export function FileChips({ label, files, more, wrap, size = 'xs' }: FileChipsProps) {
  return (
    <span role="group" aria-label={label} className={`inline-flex min-w-0 max-w-full items-center gap-(--file-list-gap) ${wrap ? 'flex-wrap' : ''}`}>
      {files.map((f, i) => (
        <a
          key={`${i} ${f.url}`}
          href={f.url}
          target="_blank"
          rel="noopener noreferrer"
          title={f.name}
          className={chip({ size })}
        >
          {f.image ? (
            <img src={f.url} alt="" loading="lazy" draggable={false} className="size-file-list-thumb-compact shrink-0 rounded-xs object-cover" />
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm shrink-0 text-text-muted">
              <path d="M14 3H6v18h12V7zM14 3v4h4" />
            </svg>
          )}
          <span className="truncate">{f.name}</span>
        </a>
      ))}
      {more && <span className="shrink-0 text-xs text-text-muted">{more}</span>}
    </span>
  );
}
