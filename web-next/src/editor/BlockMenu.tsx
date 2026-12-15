import { Fragment, useContext, useRef, type ReactNode } from 'react';
import { useEditorRef } from 'platejs/react';
import type { TElement } from 'platejs';
import { plural, t } from '../i18n';
import { Menu, MenuItem, MenuSeparator, MenuSubmenu } from '../ui/Menu';
import { blockMenuSections, type BlockAction } from '../actions/block';
import { MenuIcon } from './menuIcons';
import { blockName, textEntry } from './blocks';
import { blockLink, blocksById, canMove, deleteBlocks, duplicateBlocks, moveBlocks, turnBlocks, turnChoices } from './blockOps';
import { isKind, TEXT_KINDS } from './turnInto';
import { IS_MAC } from '../platform';
import { CommentsContext } from './commentsContext';

// The block menu (spec 033, T060; mockup C2, C3): drawn from the list in
// actions/block.ts for the blocks it was opened on, one or several. An
// action that cannot run now is left out at that moment (Move up on the
// first block, Turn into on an image, Comment where the page screen shows no
// comments): that is availability, not the list's decision.

export type BlockMenuTarget = {
  ids: string[];
  /** The handle it was opened from, or the block itself for ⌘/. */
  anchor: () => DOMRect | null;
};

/** A chord as the person's keyboard writes it: ⌘⇧↑ on a Mac, Ctrl+Shift+↑
 *  elsewhere. */
export function chordLabel(keys: string, mac = IS_MAC): string {
  const parts = keys.split('+').map((k) => {
    switch (k) {
      case 'mod':
        return mac ? '⌘' : 'Ctrl';
      case 'shift':
        return mac ? '⇧' : 'Shift';
      case 'ArrowUp':
        return '↑';
      case 'ArrowDown':
        return '↓';
      case 'Delete':
        return mac ? '⌦' : 'Del';
      default:
        return k.length === 1 ? k.toUpperCase() : k;
    }
  });
  return mac ? parts.join('') : parts.join('+');
}

export function BlockMenu({ target, sheet, onClose, onClosed }: { target: BlockMenuTarget | null; sheet: boolean; onClose: (by: 'escape' | 'outside' | 'other') => void; onClosed: () => void }) {
  const editor = useEditorRef();
  const comments = useContext(CommentsContext);
  // While it closes it still shows what it was opened on, not "0 blocks".
  const last = useRef<BlockMenuTarget | null>(null);
  if (target) last.current = target;
  const shownTarget = target ?? last.current;
  const ids = shownTarget?.ids ?? [];
  const blocks = shownTarget ? blocksById(editor, ids).map(([n]) => n) : [];
  const done = () => onClose('other');
  // For several blocks the title counts them; for one it names it.
  const title = blocks.length === 1 ? blockName(blocks[0]) : plural(blocks.length, '{n} block', '{n} blocks');

  const item = (a: BlockAction): ReactNode => {
    const hint = sheet || !a.keys ? undefined : chordLabel(a.keys);
    switch (a.id) {
      case 'turnInto': {
        // One block: every kind, its own ticked. Several: the kinds any of
        // them can become.
        const kinds = blocks.length === 1 ? TEXT_KINDS.filter((k) => isKind(blocks[0], k) || turnChoices(blocks).includes(k)) : turnChoices(blocks);
        if (kinds.length === 0) return null;
        return (
          <MenuSubmenu id="turnInto" icon={<MenuIcon fn="turnInto" />} label={t('Turn into')}>
            {kinds.map((k) => {
              const e = textEntry(k);
              const own = blocks.length === 1 && isKind(blocks[0], k);
              return (
                <MenuItem
                  key={k}
                  icon={e.icon}
                  label={e.label}
                  checked={own}
                  onClick={() => {
                    if (!own) turnBlocks(editor, ids, k);
                    done();
                  }}
                />
              );
            })}
          </MenuSubmenu>
        );
      }
      case 'duplicate':
        return (
          <MenuItem
            icon={<MenuIcon fn="duplicate" />}
            label={t('Duplicate')}
            hint={hint}
            onClick={() => {
              duplicateBlocks(editor, ids);
              done();
            }}
          />
        );
      case 'copyLink':
        return (
          <MenuItem
            icon={<MenuIcon fn="copyLink" />}
            label={t('Copy link')}
            onClick={() => {
              void navigator.clipboard?.writeText(blockLink(ids[0])).catch(() => {});
              done();
            }}
          />
        );
      case 'comment':
        // Opens the panel at the block, its box focused (slice 6, C4). The
        // menu closes without giving the caret back: focus is the box's.
        if (!comments) return null;
        return (
          <MenuItem
            icon={<MenuIcon fn="comment" />}
            label={t('Comment')}
            onClick={() => {
              comments.open(ids[0]);
              onClose('outside');
            }}
          />
        );
      case 'moveUp':
      case 'moveDown': {
        const dir = a.id === 'moveUp' ? -1 : 1;
        if (!canMove(editor, ids, dir)) return null;
        return (
          <MenuItem
            icon={<MenuIcon fn={a.fn} />}
            label={a.id === 'moveUp' ? t('Move up') : t('Move down')}
            hint={hint}
            onClick={() => {
              moveBlocks(editor, ids, dir);
              done();
            }}
          />
        );
      }
      case 'delete':
        return (
          <MenuItem
            icon={<MenuIcon fn="delete" />}
            label={t('Delete')}
            danger
            onClick={() => {
              deleteBlocks(editor, ids);
              done();
            }}
          />
        );
    }
  };

  // Groups with nothing to offer now are dropped before separators are
  // placed, so the menu never starts, ends or doubles up on one.
  const sections = blockMenuSections(blocks.length)
    .map((s) => s.map((a) => [a.id, item(a)] as const).filter(([, n]) => n !== null))
    .filter((s) => s.length > 0);

  return (
    <Menu
      open={target !== null && blocks.length > 0}
      onClose={onClose}
      onClosed={onClosed}
      anchor={shownTarget?.anchor ?? (() => null)}
      sheet={sheet}
      label={blocks.length === 1 ? t('Block menu') : plural(blocks.length, 'Menu for {n} block', 'Menu for {n} blocks')}
      title={title}
      backLabel={t('Back')}
    >
      {sections.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && <MenuSeparator />}
          {s.map(([id, node]) => (
            <Fragment key={id}>{node}</Fragment>
          ))}
        </Fragment>
      ))}
    </Menu>
  );
}
