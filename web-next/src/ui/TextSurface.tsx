import { forwardRef } from 'react';
import { PlateContent, useEditorReadOnly, type PlateContentProps } from 'platejs/react';

// The text you write in (spec 033, T034): Plate's editable area with the
// page's text look. The page itself is the editing surface, so it shows no
// focus ring of its own (the caret is the focus), and it keeps room under the
// last line so the last block is never typed at the very bottom edge.
//
// Owns its look: no className or style from where it is used. Its blocks are
// drawn by the editor's own renderers (editor/nodes.tsx).

export type TextSurfaceProps = Omit<PlateContentProps, 'className' | 'style' | 'renderPlaceholder'> & {
  /** What the text is, read out: "Page text". */
  'aria-label': string;
};

// The empty page's hint ("Type / for blocks") is drawn here, not by Slate.
// Slate's own draws it at opacity 0.333 on top of the colour it inherits, so
// the muted text colour was faded a second time and fell under 4.5:1 on the
// page in light and dark (#1459): the only hint on an empty page of how to
// add a block could not be read. This keeps Slate's attributes (its marker,
// ref and aria-hidden) and puts its placement in token classes instead of
// its inline style, at the muted colour's full strength. Slate's
// Safari-only `-webkit-user-modify: inherit` is carried over as a marker
// that styles.css answers (#1461): Safari otherwise cannot Tab into an empty
// editor, because the hint is `contenteditable=false` and Safari then skips
// the whole editable (plate#2315, slate#5383). Like Slate's, it is Safari
// alone: in Chromium the same rule would make the hint itself editable.
// Like Slate's, it sets no left edge, so in an empty list item or quote it
// starts where the caret does, and it ends in a line break on Android, which
// Slate needs there while typing is composed.
// Unlike Slate's it is only as wide as its text needs: as wide as the line,
// it stuck out by the line's indent and the page scrolled sideways (#1546).
const ANDROID = typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent);
// Slate's own test for Safari (slate-dom's IS_WEBKIT): WebKit but not Chrome.
const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit(?!.*Chrome)/i.test(navigator.userAgent);

type PlaceholderProps = Parameters<NonNullable<PlateContentProps['renderPlaceholder']>>[0];

function Placeholder({ attributes, children }: PlaceholderProps) {
  const { style: _faded, ...rest } = attributes;
  return (
    <span {...rest} data-webkit-editable={WEBKIT || undefined} className="pointer-events-none absolute top-0 block max-w-full select-none text-text-muted">
      {children}
      {ANDROID && <br />}
    </span>
  );
}

export const TextSurface = forwardRef<HTMLDivElement, TextSurfaceProps>(function TextSurface(props, ref) {
  // Slate makes it a textbox only where it can be typed in. To read, it was a
  // plain element, whose name assistive technology ignores (#1703).
  const role = useEditorReadOnly() ? { role: 'group' } : {};
  return <PlateContent ref={ref} {...role} {...props} renderPlaceholder={Placeholder} className="pb-600 font-sans text-text-default outline-none" />;
});
