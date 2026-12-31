import type { MouseEvent, ReactNode } from 'react';

// Where a page is (spec 037, T005): the pages above it, each a link, and its
// own title last. On one line: what does not fit gives way, the longest most,
// ending in "…" with the whole name as its tooltip. A page
// above keeps room for a letter or two; what then still does not fit is cut
// at the end, where the page's own title is also its heading.
//
// The last is no link and marked as the page on screen. Not a heading: the
// page's heading is its title, below. Owns its look: no className or style
// from where it is used.

export type Crumb = { key: string; title: string; icon?: ReactNode; href: string };

export type BreadcrumbsProps = {
  /** The landmark's name, already translated. */
  label: string;
  above: readonly Crumb[];
  current: { title: string; icon?: ReactNode };
  onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void;
};

const Inside = ({ icon, title }: { icon?: ReactNode; title: string }) => (
  <>
    {icon && (
      <span aria-hidden="true" className="flex shrink-0">
        {icon}
      </span>
    )}
    <span className="truncate">{title}</span>
  </>
);

export function Breadcrumbs({ label, above, current, onOpen }: BreadcrumbsProps) {
  return (
    <nav aria-label={label} className="mr-auto flex min-w-0 overflow-hidden p-50">
      <ol className="m-0 flex min-w-0 list-none items-center p-0 text-md">
        {above.map((c) => (
          <li key={c.key} className="flex min-w-button-height-finger max-w-editor-table-cell-min-width items-center">
            <a
              href={c.href}
              title={c.title}
              onClick={onOpen}
              className="flex h-button-height-sm min-w-0 items-center gap-100 rounded-sm px-100 text-text-muted hover:bg-hover hover:text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
            >
              <Inside {...c} />
            </a>
            <span aria-hidden="true" className="shrink-0 text-text-muted">
              /
            </span>
          </li>
        ))}
        <li aria-current="page" title={current.title} className="flex min-w-0 items-center gap-100 px-100 text-text-default">
          <Inside {...current} />
        </li>
      </ol>
    </nav>
  );
}
