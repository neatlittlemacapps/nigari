import type { ReactNode } from 'react';

// The shell's page (spec 032): one centred column with a heading and its
// content, the spacing between them from the tokens, so a screen needs no
// layout classes of its own yet. Owns its look: no className or style.
// Later screens bring their own layouts (#1211).

export type PageProps = {
  /** The page's one heading, already translated. */
  heading: string;
  children: ReactNode;
};

export function Page({ heading, children }: PageProps) {
  return (
    <main className="mx-auto flex max-w-dialog-width-sm flex-col gap-300 px-400 py-600">
      <h1 className="text-xl font-button text-text-default">{heading}</h1>
      {children}
    </main>
  );
}
