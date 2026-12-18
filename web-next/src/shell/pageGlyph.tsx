import type { ReactNode } from 'react';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { parseSymbol } from '../ui/symbol';
import { DatabaseIcon } from '../editor/icons';
import { PageIcon } from './icons';

/** A page's icon in a list (the tree, search): its own symbol, else a
 *  database's or a document's. */
export const pageGlyph = (p: { icon: string; type: string }): ReactNode =>
  parseSymbol(p.icon).kind !== 'none' ? <SymbolGlyph value={p.icon} /> : p.type === 'collection' ? <DatabaseIcon /> : <PageIcon />;
