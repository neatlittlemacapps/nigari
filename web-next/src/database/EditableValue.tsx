import { useRef, useState } from 'react';
import { checklistItems, checklistProgress, findPerson, idList } from '../../../web/src/cellValue';
import { addFiles, fileListItems, moveFile, readFiles, removeFile, type FileItem } from '../../../web/src/filesValue';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import type { ChecklistItem, PropDef, StatusGroup } from '../../../web/src/types';
import { api } from '../api';
import { compareText, formatNumber } from '../format';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { OptionChip } from '../ui/OptionChip';
import { SymbolGlyph } from '../ui/SymbolGlyph';
import { ChecklistEditor, ChoiceEditor, EditorPanel, EditTrigger, FilesEditor, LineEditor, type ChoiceGroup, type Upload } from '../ui/ValueEditor';
import { optionHue } from './optionHue';
import type { LoadedNames } from './useNames';
import { hasValue, Value } from './Value';

// A property's value and its editor (spec 035, T013 to T015): what is pressed,
// what opens, and what is stored. The stored values are web/'s, type by type
// (FR-002), so a row reads the same in both frontends: '' for a text or a
// choice taken away, null for a number, a date, a person or an empty
// checklist, [] for several choices.

/** Computed, or written by the server: shown and never edited. */
const COMPUTED = new Set(['rollup', 'formula', 'backrelation', 'lastActivity']);
export const isEditable = (prop: PropDef) => !COMPUTED.has(prop.type);

export type EditableValueProps = {
  prop: PropDef;
  value: unknown;
  names: LoadedNames;
  /** Absent for someone who may only read. */
  onChange?: (value: unknown) => void;
  /** Adds an option to the property; answers its id. */
  onNewOption: (propId: string, name: string) => Promise<string>;
  onError: (why: string) => void;
  /** One line, for a table's cell. */
  line?: boolean;
  /** On a phone: 44px controls, and panels as sheets. */
  finger?: boolean;
  align?: 'start' | 'end';
  /** An editor opened or closed. */
  onEditing?: (open: boolean) => void;
};

const Pencil = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm text-text-muted">
    <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
  </svg>
);

export function EditableValue(props: EditableValueProps) {
  const { prop, value, names, onChange, line = false, finger = false, align, onEditing } = props;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pointer = useRef(false);
  const files = useFiles(value, onChange);
  const show = (on: boolean) => {
    setOpen(on);
    onEditing?.(on);
  };
  const drawn = <Value prop={prop} value={value} names={names} line={line} finger={finger} />;
  if (!onChange || !isEditable(prop)) return drawn;
  if (prop.type === 'checkbox') return <Checkbox size={finger ? 'finger' : 'md'} checked={value === true} onCheckedChange={onChange} label={prop.name} />;

  const label = t('Edit {name}', { name: prop.name });
  const filled = hasValue(prop, value);
  const kind = prop.type === 'text' || prop.type === 'number' || prop.type === 'date' || prop.type === 'url' ? prop.type : null;

  if (kind && open) {
    const stored = value === null || value === undefined ? '' : String(value);
    return (
      <LineEditor
        kind={kind}
        label={prop.name}
        value={kind === 'date' ? stored.slice(0, 10) : stored}
        finger={finger}
        align={align}
        calendar={pointer.current}
        onSave={(typed) => {
          if (kind === 'number') onChange(typed === '' ? null : Number(typed));
          else if (kind === 'date') onChange(typed || null);
          else onChange(kind === 'url' ? typed.trim() : typed);
        }}
        onClose={(key) => {
          show(false);
          // Back on the value once it is drawn again, for the arrow keys.
          if (key) requestAnimationFrame(() => button.current?.focus());
        }}
      />
    );
  }

  // A link and a file are pressed to be opened, so what edits them is a
  // button of its own beside them.
  const beside = filled && (prop.type === 'url' || prop.type === 'files');
  const pressed = (byPointer = false) => {
    pointer.current = byPointer;
    if (prop.type === 'relation' && prop.relationCollection) names.refresh(prop.relationCollection);
    show(true);
  };
  return (
    <>
      {beside ? (
        <span className="flex w-full min-w-0 items-center gap-100">
          {drawn}
          <span className="ml-auto flex shrink-0">
            <Button ref={button} emphasis="low" size={finger ? 'finger' : 'xs'} icon={<Pencil />} label={label} onClick={() => pressed()} />
          </span>
        </span>
      ) : (
        <EditTrigger buttonRef={button} label={label} expanded={kind ? undefined : open} finger={finger} align={align} onOpen={pressed}>
          {filled ? drawn : null}
        </EditTrigger>
      )}
      {!kind && (
        <EditorPanel open={open} onClose={() => show(false)} from={button} sheet={finger} label={prop.name} doneLabel={t('Done')}>
          {prop.type === 'files' ? (
            <FilesEditor
              label={prop.name}
              files={fileListItems(files.list)}
              uploads={files.uploads}
              finger={finger}
              labels={{ ...listLabels(), add: t('Add files'), uploading: (name) => t('Uploading {name}', { name }), dismiss: (name) => `${t('Dismiss')}: ${name}` }}
              onAdd={files.add}
              onMove={(from, to) => files.write(moveFile(files.list, from, to))}
              onRemove={(i) => files.write(removeFile(files.list, i))}
              onDismiss={files.dismiss}
            />
          ) : prop.type === 'checklist' ? (
            <Checklist value={value} onChange={onChange} finger={finger} />
          ) : (
            <Choose {...props} onChange={onChange} close={() => show(false)} />
          )}
        </EditorPanel>
      )}
    </>
  );
}

const listLabels = () => ({
  moveUp: (name: string) => t('Move {name} up', { name }),
  moveDown: (name: string) => t('Move {name} down', { name }),
  remove: (name: string) => t('Remove {name}', { name }),
});

// ---- Options, people, rows ----

const groupName = (g: StatusGroup) => (g === 'todo' ? t('To-do') : g === 'in_progress' ? t('In progress') : t('Complete'));

function Choose({ prop, value, names, onChange, onNewOption, onError, finger, close }: EditableValueProps & { onChange: (value: unknown) => void; close: () => void }) {
  // What was linked when it opened stands first, and stays there: a list that
  // moved under each press would be picked from wrongly.
  const [first] = useState(() => new Set(idList(value)));
  const shared = { label: prop.name, finger, more: (n: number) => t('{n} more. Type to find one.', { n: formatNumber(n) }) };

  if (prop.type === 'relation') {
    const target = prop.relationCollection;
    const rows = target ? names.rows(target) : null;
    const held = idList(value);
    const choices = [...(rows ?? [])]
      .map(([key, r]) => ({
        key,
        text: r.title || t('Untitled'),
        checked: held.includes(key),
        content: <OptionChip kind="row" label={r.title || t('Untitled')} symbol={r.icon ? <SymbolGlyph value={r.icon} /> : undefined} />,
      }))
      .sort((a, b) => Number(first.has(b.key)) - Number(first.has(a.key)));
    return (
      <ChoiceEditor
        {...shared}
        multiple
        groups={[{ choices }]}
        searchLabel={t('Search…')}
        empty={!target ? t('No target') : rows ? t('No rows') : t('Loading…')}
        onPick={(id) => onChange(held.includes(id) ? held.filter((x) => x !== id) : [...held, id])}
      />
    );
  }

  if (prop.type === 'person') {
    const held = (Array.isArray(value) ? value : [value]).map((v) => String(v ?? '').trim()).filter(Boolean);
    const pool = prop.personPool?.length ? new Set(prop.personPool) : null;
    const several = !!prop.personMultiple;
    const write = (next: string[]) => onChange(several ? (next.length ? next : null) : (next[0] ?? null));
    const choices = names.people
      .filter((p) => !pool || pool.has(p.userId))
      .map((p) => ({
        key: p.userId,
        text: p.name,
        checked: held.some((h) => h === p.userId || findPerson(h, [p])),
        content: <OptionChip kind="person" id={p.userId} label={p.name} picture={p.avatar || undefined} />,
      }))
      .sort((a, b) => compareText(a.text, b.text));
    // Names typed for people without an account are choices too, or a value
    // of several could only be emptied whole.
    for (const h of held) {
      if (!findPerson(h, names.people)) choices.unshift({ key: h, text: h, checked: true, content: <OptionChip kind="person" id={h} label={h} /> });
    }
    const pick = (key: string) => {
      const on = choices.find((c) => c.key === key)?.checked;
      const others = held.filter((h) => h !== key && findPerson(h, names.people)?.userId !== key);
      write(several ? (on ? others : [...others, key]) : [key]);
      if (!several) close();
    };
    return (
      <ChoiceEditor
        {...shared}
        multiple={several}
        groups={[{ choices }]}
        searchLabel={pool ? t('Search…') : t('Search or type a name…')}
        empty={t('No members')}
        onPick={pick}
        create={pool ? undefined : { label: (name) => t('Use “{name}”', { name }), onCreate: pick, first: false }}
        clear={
          held.length
            ? {
                label: t('Remove'),
                onClear: () => {
                  write([]);
                  close();
                },
              }
            : undefined
        }
      />
    );
  }

  const several = prop.type === 'multiselect';
  const options = prop.options ?? [];
  const held = several ? idList(value) : (Array.isArray(value) ? idList(value).slice(0, 1) : [value]).map((v) => String(v ?? '')).filter(Boolean);
  const choice = (o: (typeof options)[number]) => ({ key: o.id, text: o.name, checked: held.includes(o.id), content: <OptionChip kind="option" label={o.name} hue={optionHue(o.color)} /> });
  const groups: ChoiceGroup[] =
    prop.type === 'status'
      ? [
          ...STATUS_GROUPS.map((g) => ({ label: groupName(g), choices: options.filter((o) => o.group === g).map(choice) })),
          { choices: options.filter((o) => !o.group || !STATUS_GROUPS.includes(o.group)).map(choice) },
        ]
      : [{ choices: options.map(choice) }];
  const pick = (id: string) => {
    const on = held.includes(id);
    if (several) return onChange(on ? held.filter((x) => x !== id) : [...held, id]);
    // Picked again, the one it holds is taken away.
    onChange(on ? '' : id);
    close();
  };
  return (
    <ChoiceEditor
      {...shared}
      multiple={several}
      groups={groups}
      searchLabel={t('Search or create…')}
      empty={t('No options. Type to create one.')}
      onPick={pick}
      create={{
        label: (name) => t('Create “{name}”', { name }),
        first: true,
        onCreate: (name) => {
          onNewOption(prop.id, name).then(
            (id) => {
              if (!held.includes(id)) onChange(several ? [...held, id] : id);
            },
            (err) => onError(err instanceof Error && err.message ? err.message : t('Something went wrong. Try again.')),
          );
          if (!several) close();
        },
      }}
    />
  );
}

// ---- A checklist ----

function Checklist({ value, onChange, finger }: { value: unknown; onChange: (value: unknown) => void; finger: boolean }) {
  const items = checklistItems(value);
  // Two changes in one go (a line left by pressing another's box) both count,
  // though the second was drawn before the first.
  const latest = useRef(items);
  latest.current = items;
  const write = (next: ChecklistItem[]) => {
    latest.current = next;
    onChange(next.length ? next : null);
  };
  const change = (id: string, patch: Partial<ChecklistItem>) => write(latest.current.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const { done, total } = checklistProgress(items);
  return (
    <ChecklistEditor
      items={items}
      finger={finger}
      labels={{ ...listLabels(), item: t('Sub-task'), add: t('Add sub-task'), progress: `${formatNumber(done)} / ${formatNumber(total)}` }}
      onTick={(id, on) => change(id, { done: on })}
      onRename={(id, text) => change(id, { text })}
      onRemove={(id) => write(latest.current.filter((i) => i.id !== id))}
      onAdd={(text) => write([...latest.current, { id: 'i' + Date.now().toString(36) + latest.current.length, text, done: false }])}
      onMove={(id, to) => {
        const next = [...latest.current];
        const [moved] = next.splice(next.findIndex((i) => i.id === id), 1);
        next.splice(to, 0, moved);
        write(next);
      }}
    />
  );
}

// ---- Files ----

/** A value's files and those on their way. Kept with the value, not with its
 *  panel: closing the panel does not stop what is being sent. */
function useFiles(value: unknown, onChange?: (value: unknown) => void) {
  const list = readFiles(value);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const now = useRef({ list, onChange });
  now.current = { list, onChange };
  const write = (next: FileItem[]) => {
    now.current.list = next;
    now.current.onChange?.(next);
  };
  const add = (chosen: File[]) => {
    // One write for all of them, in the order they were chosen: a write for
    // each can arrive out of order and lose one (web/'s FilesValue).
    const sent = chosen.map(async (file): Promise<FileItem | null> => {
      const key = Math.random().toString(36).slice(2);
      const patch = (p: Partial<Upload>) => setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...p } : u)));
      setUploads((all) => [...all, { key, name: file.name, share: 0 }]);
      try {
        const url = await api.upload(file, (share) => patch({ share }));
        setUploads((all) => all.filter((u) => u.key !== key));
        return { url, name: file.name };
      } catch (err) {
        patch({ error: err instanceof Error ? err.message : t('Upload failed') });
        return null;
      }
    });
    void Promise.all(sent).then((done) => {
      const arrived = done.filter((f): f is FileItem => f !== null);
      if (arrived.length) write(addFiles(now.current.list, arrived));
    });
  };
  return { list, uploads, add, write, dismiss: (key: string) => setUploads((all) => all.filter((u) => u.key !== key)) };
}
