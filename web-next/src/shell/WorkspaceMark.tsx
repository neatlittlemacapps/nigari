import type { Workspace } from '../api';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { parseSymbol } from '../ui/symbol';
import { Avatar, toneFor } from '../ui/Avatar';

/** A workspace's symbol, or its first letter on a tone of its own. */
export function WorkspaceMark({ ws }: { ws: Workspace }) {
  return parseSymbol(ws.icon).kind === 'none' ? <Avatar name={ws.name} tone={toneFor(ws.id)} /> : <SymbolGlyph value={ws.icon ?? ''} />;
}
