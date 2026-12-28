import { useCallback, useMemo, type MouseEvent, type MutableRefObject } from 'react';
import { cva } from 'class-variance-authority';
import { cardImageFor, type CardImage } from '../../../web/src/cardImage';
import { isOptionType, type PropDef, type ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import type { CardPicture } from '../ui/Card';
import { Gallery } from '../ui/Gallery';
import type { RowNaming, TableProps } from '../ui/Table';
import { contentOf } from './cardContent';
import { EditableValue } from './EditableValue';
import type { DrawnRow } from './rowOrder';
import type { Config } from './useDatabase';
import type { Groups } from './useGroups';
import type { LoadedNames } from './useNames';

// A view as a gallery (spec 036, T025): its own chunk. Each row a card with
// its picture, from where the view says (web/'s cardImage.ts, spec 028). Its
// options are changed on the card, also those without a value; the rest is
// there to be read. As in web/ all of it shows, and groups do not.

export type GalleryViewProps = {
  /** The database's name. */
  name: string;
  view: ViewDef;
  /** Every property: a hidden one can hold the picture. */
  schema: PropDef[];
  names: LoadedNames;
  /** In the view's order. */
  rows: readonly DrawnRow[];
  phone: boolean;
  /** In a document. */
  flush: boolean;
  canEdit: boolean;
  groupsNow: MutableRefObject<Groups | null>;
  change: (row: string, prop: string, value: unknown) => void;
  amend: (row: string, prop: string, next: (current: unknown) => unknown) => void;
  addOption: Config['addOption'];
  onSay: (text: string) => void;
  onOpen: (row: Row, e: MouseEvent<HTMLAnchorElement>) => void;
  menu: TableProps<DrawnRow>['menu'];
  naming: RowNaming | undefined;
  /** The row that is open beside it. */
  current: string | undefined;
  empty: string;
};

export default function GalleryView({ name, view, schema, names, rows, phone, flush, canEdit, groupsNow, change, amend, addOption, onSay, onOpen, menu, naming, current, empty }: GalleryViewProps) {
  const { hidden, cardImage } = view;
  const [options, others] = useMemo(() => {
    const shown = schema.filter((p) => !hidden?.includes(p.id));
    return canEdit ? [shown.filter((p) => isOptionType(p.type)), shown.filter((p) => !isOptionType(p.type))] : [[], shown];
  }, [schema, hidden, canEdit]);
  const card = useCallback(
    (row: Row) => {
      const content = contentOf(row, others, names, { whole: true });
      const image = cardImageFor({ icon: row.icon, cover: row.cover ?? '', props: row.props, firstImage: row.firstImage }, cardImage, schema);
      return {
        ...content,
        // It is the picture already.
        icon: image.kind === 'icon' ? undefined : content.icon,
        picture: pictureOf(image),
        fields: options.map((p) => ({
          key: p.id,
          label: p.name,
          value: (
            <EditableValue
              place={`${row.id} ${p.id}`}
              prop={p}
              value={row.props[p.id]}
              names={names}
              onChange={(next) => change(row.id, p.id, next)}
              onAmend={(next) => amend(row.id, p.id, next)}
              onNewOption={addOption}
              onError={onSay}
              line
              finger={phone}
              empty={p.name}
              onEditing={(open) => groupsNow.current?.onEditing(row, p.id, open)}
            />
          ),
        })),
      };
    },
    [others, options, names, cardImage, schema, change, amend, addOption, onSay, phone, groupsNow],
  );
  if (!rows.length) return <p className={note({ inset: phone && !flush })}>{empty}</p>;
  return (
    <div className={box({ inset: phone && !flush })}>
      <Gallery<DrawnRow>
        // Each view its own: a card in use belongs to one of them.
        key={view.id}
        label={`${name}: ${view.name}`}
        rows={rows}
        cardKey={idOf}
        card={card}
        onOpen={onOpen}
        menu={menu}
        naming={naming && { card: naming.row, label: naming.label, value: naming.value, onSave: naming.onSave, onClose: naming.onClose }}
        current={current}
        finger={phone}
      />
    </div>
  );
}

const idOf = (r: Row) => r.id;
const box = cva('py-200', { variants: { inset: { true: 'px-400', false: '' } } });
const note = cva('m-0 py-300 text-sm text-text-muted', { variants: { inset: { true: 'px-400', false: '' } } });

function pictureOf(image: CardImage): CardPicture | undefined {
  switch (image.kind) {
    case 'image':
      return image.url;
    case 'gradient':
      return { gradient: image.css };
    case 'icon':
      return { symbol: image.icon };
    case 'placeholder':
      return { symbol: '' };
    case 'none':
      return undefined;
  }
}
