import type { ReactNode } from 'react';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { parseSymbol } from '../ui/symbol';
import { DatabaseIcon } from '../editor/icons';
import { PageIcon, TemplateIcon } from './icons';

/** A page's icon in a list (the tree, search): its own symbol, else a
 *  database's or a document's. */
export const pageGlyph = (p: { icon: string; type: string }): ReactNode => glyphOr(p, <PageIcon />);

/** The same of a template. */
export const templateGlyph = (p: { icon: string; type: string }): ReactNode => glyphOr(p, <TemplateIcon />);

const glyphOr = (p: { icon: string; type: string }, doc: ReactNode): ReactNode =>
  parseSymbol(p.icon).kind !== 'none' ? <SymbolGlyph value={p.icon} /> : p.type === 'collection' ? <DatabaseIcon /> : doc;
