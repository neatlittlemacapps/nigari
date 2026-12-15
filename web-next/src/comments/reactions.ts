import { t } from '../i18n';

// The six reactions a comment takes (spec 017, R2), as web/src/commentReactions.ts
// lists them: stored by key, shown by glyph, read out by name. A third copy
// beside web/'s and the server's (server/comments.go): web/'s module loads
// web/'s own translations, which this frontend does not. check-comment-reactions.mjs
// holds all three equal.
export const COMMENT_REACTIONS = [
  { key: 'thumbs_up', glyph: '👍' }, // i18n-ok: an emoji, the same in every language
  { key: 'heart', glyph: '❤️' }, // i18n-ok: an emoji
  { key: 'tada', glyph: '🎉' }, // i18n-ok: an emoji
  { key: 'smile', glyph: '😄' }, // i18n-ok: an emoji
  { key: 'eyes', glyph: '👀' }, // i18n-ok: an emoji
  { key: 'check', glyph: '✅' }, // i18n-ok: an emoji
] as const;

export function reactionGlyph(key: string): string {
  return COMMENT_REACTIONS.find((r) => r.key === key)?.glyph ?? '';
}

/** The reaction's name, for a screen reader: a glyph alone is read out
 *  differently by every reader, or not at all. */
export function reactionName(key: string): string {
  switch (key) {
    case 'thumbs_up':
      return t('Thumbs up');
    case 'heart':
      return t('Heart');
    case 'tada':
      return t('Celebrate');
    case 'smile':
      return t('Smile');
    case 'eyes':
      return t('Eyes');
    case 'check':
      return t('Done');
  }
  return key;
}
