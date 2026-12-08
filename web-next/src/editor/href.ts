// Which stored addresses a page may link to (spec 033). Used where a link is
// made (TextToolbar.tsx) and where one is drawn (nodes.tsx): a stored body
// can come from anyone who may write it, an agent over MCP included, so the
// renderer checks again rather than trust the toolbar.

/** Only an address a reader can follow safely: a web page, mail, or a path
 *  on this instance. A bare domain gets https://. Anything else, such as
 *  `javascript:` or a protocol-relative `//host`, is refused (null). */
export function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:\/\/|mailto:|\/(?!\/))/i.test(url)) return url;
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(url)) return `https://${url}`;
  return null;
}

/** A stored address as it may be drawn: the same rule, without the bare
 *  domain guess (what is stored is drawn as it is, or not at all). */
export function storedHref(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const url = raw.trim();
  return /^(https?:\/\/|mailto:|\/(?!\/))/i.test(url) ? url : undefined;
}
