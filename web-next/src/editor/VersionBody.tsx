import { useMemo } from 'react';
import { KEYS } from 'platejs';
import { Plate, createPlateEditor } from 'platejs/react';
import { t } from '../i18n';
import { Alert } from '../ui/Alert';
import { TextSurface } from '../ui/TextSurface';
import { shortcutsInTextOnly } from './blocks/embedEvents';
import { PageInfoProvider } from './blocks/pageContext';
import { readBody } from './body';
import { editorPlugins } from './kit';
import { Paragraph } from './nodes';

// A page's text as it was (spec 037, T017, R4): the editor's own blocks, read
// only, from a body that is given. Not the editor (Editor.tsx), whose text is
// the live document's: this one has no connection, saves nothing and knows no
// comments, so looking at a version can never change the page.

export default function VersionBody({ pageId, content }: { pageId: string; content: unknown }) {
  const body = useMemo(() => readBody(content), [content]);
  const editor = useMemo(() => {
    const e = createPlateEditor({
      plugins: editorPlugins,
      components: { [KEYS.p]: Paragraph },
      value: body.shape === 'plate' ? body.blocks : undefined,
      // As the live document is when it opens: the numbers of a list are
      // worked out then (listStart.ts). A converted list read 1, 1, 1 (#1704).
      shouldNormalizeEditor: true,
    });
    shortcutsInTextOnly(e);
    return e;
  }, [body]);
  // An instance not converted hands out the old editor's shape (PageScreen says
  // the same of the page itself). That version has text; never call it empty.
  if (body.shape === 'blocknote') return <Alert>{t('This version is stored for the current editor and cannot be shown here.')}</Alert>;
  if (body.shape === 'empty') return <p className="m-0 text-sm text-text-muted">{t('The page was empty then.')}</p>;
  return (
    <Plate editor={editor} readOnly>
      <PageInfoProvider pageId={pageId} version>
        <TextSurface aria-label={t('Text of this version')} />
      </PageInfoProvider>
    </Plate>
  );
}
