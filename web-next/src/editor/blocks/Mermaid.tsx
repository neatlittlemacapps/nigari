import { useEffect, useState } from 'react';
import type { TElement } from 'platejs';
import { useEditorRef, useReadOnly, useSelected, type PlateElementProps } from 'platejs/react';
import { MERMAID_REV, renderMermaid } from '../../../../web/src/mermaidLoader';
import { t } from '../../i18n';
import { Button } from '../../ui/Button';
import { CodeField } from '../../ui/CodeField';
import { svgDataURI, svgSize } from './mermaid';

// A diagram written as text (spec 033, T052): "A --> B" rather than
// coordinates, which an agent can write. The block keeps the SOURCE (`code`),
// which is the truth, and the drawn picture (`svg`, with the renderer's `rev`),
// which is derived and stored because the print view is built by the server
// and cannot draw one. Mermaid is web/'s loader, imported when a diagram is
// drawn: a page without one never loads it.
//
// The picture is an <img>, not the SVG markup, for the reason web/ gives
// (web/src/blocks.tsx): an image is one element the editor leaves alone, and
// an SVG inside an <img> cannot run anything.

type MermaidElement = TElement & { code?: string; svg?: string; rev?: number };

export function Mermaid({ attributes, children, element }: PlateElementProps) {
  const editor = useEditorRef();
  const readOnly = useReadOnly();
  const selected = useSelected();
  const { code = '', svg = '', rev = 0 } = element as MermaidElement;
  const stale = !!svg && rev !== MERMAID_REV;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(code);
  const [error, setError] = useState('');
  // Drawn here when the stored picture is missing or old and this person
  // cannot write it back (a reader): shown, never stored.
  const [shown, setShown] = useState('');

  const write = (fields: Partial<MermaidElement>) => {
    const at = editor.api.findPath(element);
    if (at) editor.tf.setNodes(fields, { at });
  };

  // Drawn again when the source changes or the picture is from an older
  // renderer, and written back only when it differs: a diagram that has not
  // changed does not rewrite the page each time it is opened.
  useEffect(() => {
    if (!code.trim()) {
      setError('');
      return;
    }
    // A fresh stored picture: any error drawn here before is out of date (a
    // collaborator fixed the source and wrote the picture; review).
    if (svg && !stale) {
      setError('');
      return;
    }
    let live = true;
    void renderMermaid('mmd-' + String(element.id ?? 'x').replace(/[^\w-]/g, ''), code).then((r) => {
      if (!live) return;
      setError(r.error);
      if (!r.svg) return;
      if (readOnly) setShown(r.svg);
      else if (r.svg !== svg || rev !== MERMAID_REV) write({ svg: r.svg, rev: MERMAID_REV });
    });
    return () => {
      live = false;
    };
    // `write` reads the element's path when it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, svg, rev, readOnly]);

  const open = () => {
    setDraft(code);
    setEditing(true);
  };
  const save = () => {
    setEditing(false);
    // The old picture goes with the old source: the effect draws the new one.
    if (draft !== code) write({ code: draft, svg: '', rev: 0 });
  };

  // A stale picture is replaced by the one drawn here: a reader never
  // writes the new revision, so `stale` stays true for them, and the
  // drawing must still show (review: it read "Drawing…" for good).
  const picture = error ? '' : stale ? shown : svg || shown;
  const size = picture ? svgSize(picture) : null;
  const id = String(element.id ?? 'diagram');

  return (
    <div {...attributes} className="my-150">
      <div contentEditable={false} className="flex flex-col items-start gap-100 select-none">
        {editing ? (
          <div className="w-full">
            <CodeField
              name={`mermaid-${id}`}
              label={t('Diagram (Mermaid)')}
              hint={t('Leave the box to draw it. Escape discards.')}
              placeholder={'graph TD\n  A[Start] --> B[Done]'} // i18n-ok: Mermaid source, not prose
              value={draft}
              autoFocus
              rows={Math.max(4, draft.split('\n').length + 1)}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraft(code);
                  setEditing(false);
                  editor.tf.focus();
                }
                // Enter is a new line here, and no key reaches the editor.
                e.stopPropagation();
              }}
            />
          </div>
        ) : picture ? (
          <img
            src={svgDataURI(picture)}
            alt={t('Diagram')}
            width={size?.width}
            height={size?.height}
            onDoubleClick={readOnly ? undefined : open}
            className="h-auto max-w-full rounded-lg invert-(--diagram-screen-invert) hue-rotate-(--diagram-screen-turn)"
          />
        ) : (
          <span className="text-sm text-text-muted">
            {error ? problem(error) : code.trim() ? t('Drawing…') : t('Empty diagram')}
          </span>
        )}
        {!readOnly && !editing && (selected || !picture) && (
          <Button emphasis="low" size="xs" onClick={open}>
            {code.trim() ? t('Edit diagram') : t('Write the diagram')}
          </Button>
        )}
      </div>
      {children}
    </div>
  );
}

/** What a person is told when the source is not a diagram: the line, if the
 *  parser named one, never its token list ("Expecting 'AMP', 'COLON', …
 *  got 'EOF'"), which means nothing to someone who is not writing a parser
 *  (ux-ui-audit of slice 3). The editor shows the source to fix it in. */
function problem(error: string): string {
  const line = /\bline (\d+)/i.exec(error)?.[1];
  return line ? t('This diagram has a mistake on line {line}.', { line }) : t('This diagram cannot be drawn.');
}
