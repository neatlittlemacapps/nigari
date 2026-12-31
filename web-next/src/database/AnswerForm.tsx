import { useRef, useState, type ReactNode } from 'react';
import { idList } from '../../../web/src/cellValue';
import { addFiles, fileListItems, moveFile, readFiles, removeFile } from '../../../web/src/filesValue';
import { STATUS_GROUPS } from '../../../web/src/statusPick';
import type { PropDef } from '../../../web/src/types';
import { formatNumber } from '../format';
import { t } from '../i18n';
import { Alert } from '../ui/Alert';
import { focusField, FormCard, FormField, FormSent, halfTyped } from '../ui/Form';
import { FilesEditor } from '../ui/ValueEditor';
import { answersOf, isTitleTooLong, MAX_TITLE, NO_ANSWERS, type Answers } from './formAnswers';
import { dismissUpload, forgetFailed, isUploading, sendFiles, useUploads, type SendFile } from './uploads';
import { fileLabels, groupName } from './valueWords';

// A database's form, filled in and sent (spec 036, T046 and T047): the same in
// the database (FormView.tsx) and for a visitor (forms/PublicForm.tsx), who
// differ in where the answers go. What is typed is the caller's to keep
// (`answers`), so a failed send, another tab or a turned phone loses none of
// it. It brings nothing of the database screens with it: a visitor's page
// loads this and little else.

export type AnswerFormProps = {
  /** Names it among the places that files are sent from. */
  place: string;
  label: string;
  top?: ReactNode;
  heading: ReactNode;
  foot?: ReactNode;
  fields: readonly PropDef[];
  submit: string;
  /** For who may only read the database: it is shown, and says so. */
  disabled?: boolean;
  answers: Answers;
  /** Given whatever was filled in by then: a file arrives later. */
  onAnswers: (change: (now: Answers) => Answers) => void;
  /** Stores them; throws why not. */
  send: (title: string, props: Record<string, unknown>) => Promise<unknown>;
  /** Words a refusal. */
  why: (err: unknown) => string;
  sent: { title: string; body: string };
  /** How its files are sent; a signed-in person's way without it. */
  upload?: SendFile;
  finger: boolean;
  level: 1 | 2;
};

const TITLE = '__title';

export function AnswerForm({ place, label, top, heading, foot, fields, submit, disabled, answers, onAnswers, send, why, sent, upload, finger, level }: AnswerFormProps) {
  const busy = answers.step === 'sending';
  const refused = answers.refused;
  /** A field that cannot be sent as it is, and why. */
  const [wrong, setWrong] = useState<{ field: string; text: string } | null>(null);
  // Two presses in one go: the second comes before anything is drawn.
  const sending = useRef(false);
  /** Sent from here, and not before this was opened again: only then does what
   *  says so take the focus. */
  const justSent = useRef(false);
  const cell = (field: string) => `form ${place} ${field}`;

  if (answers.step === 'sent') {
    return (
      <FormSent
        {...sent}
        level={level}
        finger={finger}
        focus={justSent.current}
        again={t('Send another answer')}
        onAgain={() => {
          onAnswers(() => NO_ANSWERS);
          // Drawn again: its first field is where the next one starts.
          requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`form input[name="${TITLE}"]`)?.focus());
        }}
      />
    );
  }

  /** Changes what is filled in. Not while it is on its way: that would be in
   *  neither this answer nor the next. */
  const fill = (change: (now: Answers) => Answers) => onAnswers((now) => (now.step ? now : change(now)));
  const setRefused = (text?: string) => onAnswers((now) => ({ ...now, step: undefined, refused: text }));
  const set = (field: string, value: unknown) => {
    if (busy) return;
    if (wrong?.field === field) setWrong(null);
    fill((now) => ({ ...now, values: { ...now.values, [field]: value } }));
  };
  const press = async (form: HTMLFormElement) => {
    if (busy || sending.current) return;
    setRefused();
    const half = halfTyped(form);
    const title = !answers.title.trim() ? t('Fill in the title.') : isTitleTooLong(answers.title) ? t('This is too long: at most {n} characters.', { n: formatNumber(MAX_TITLE) }) : undefined;
    const stop = title ? { field: TITLE, text: title } : half ? { field: half, text: t('This is not complete. Finish it, or empty it.') } : null;
    setWrong(stop);
    if (stop) return focusField(form, stop.field);
    const files = fields.filter((f) => f.type === 'files');
    if (files.some((f) => isUploading(cell(f.id)))) return setRefused(t('A file is still being sent. Submit the form once it has arrived.'));
    sending.current = true;
    onAnswers((now) => ({ ...now, step: 'sending' }));
    try {
      await send(answers.title.trim(), answersOf(fields, answers.values));
      files.forEach((f) => forgetFailed(cell(f.id)));
      justSent.current = true;
      onAnswers(() => ({ ...NO_ANSWERS, step: 'sent' }));
    } catch (err) {
      setRefused(why(err));
    } finally {
      sending.current = false;
    }
  };
  const errorOf = (field: string) => (wrong?.field === field ? wrong.text : undefined);

  return (
    <FormCard label={label} top={top} heading={heading} submit={submit} busy={busy} disabled={disabled} finger={finger} message={refused ? <Alert>{refused}</Alert> : disabled && <Alert tone="note">{t('You can read this database but not add to it, so you cannot send this form.')}</Alert>} foot={foot} onSubmit={(form) => void press(form)}>
      <FormField
        kind="text"
        name={TITLE}
        label={t('Title')}
        required={t('Required')}
        hint={t('Name of the entry')}
        error={errorOf(TITLE)}
        finger={finger}
        value={answers.title}
        onChange={(title) => {
          if (busy) return;
          if (wrong?.field === TITLE) setWrong(null);
          fill((now) => ({ ...now, title }));
        }}
      />
      {fields.map((f) => {
        const value = answers.values[f.id];
        const shared = { name: f.id, label: f.name, error: errorOf(f.id), finger };
        const options = f.options ?? [];
        const named = options.map((o) => ({ value: o.id, label: o.name }));
        if (f.type === 'files') {
          return (
            <FormField key={f.id} {...shared} kind="other">
              <Files cell={cell(f.id)} name={f.name} value={value} upload={upload} finger={finger} busy={busy} onChange={(next) => fill((now) => ({ ...now, values: { ...now.values, [f.id]: next(now.values[f.id]) } }))} />
            </FormField>
          );
        }
        if (f.type === 'checkbox') return <FormField key={f.id} {...shared} kind="tick" value={value === true} onChange={(on) => set(f.id, on)} />;
        if (f.type === 'multiselect') return <FormField key={f.id} {...shared} kind="several" choices={named} empty={t('No options defined')} value={idList(value)} onChange={(ids) => set(f.id, ids)} />;
        if (f.type === 'select' || f.type === 'status') {
          const choices =
            f.type === 'status'
              ? [...options].sort((a, b) => groupAt(a.group) - groupAt(b.group)).map((o) => ({ value: o.id, label: o.name, group: o.group && groupName(o.group) }))
              : named;
          return <FormField key={f.id} {...shared} kind="one" choices={choices} none={t('No choice')} value={String(value ?? '')} onChange={(id) => set(f.id, id)} />;
        }
        return <FormField key={f.id} {...shared} kind={f.type === 'number' || f.type === 'date' ? f.type : 'text'} value={String(value ?? '')} onChange={(text: string) => set(f.id, text)} />;
      })}
    </FormCard>
  );
}

/** The groups of a status in their order, options without one last. */
const groupAt = (group: (typeof STATUS_GROUPS)[number] | undefined) => (group ? STATUS_GROUPS.indexOf(group) : STATUS_GROUPS.length);

function Files({ cell, name, value, upload, finger, busy, onChange }: { cell: string; name: string; value: unknown; upload?: SendFile; finger: boolean; busy: boolean; onChange: (next: (now: unknown) => unknown) => void }) {
  const uploads = useUploads(cell);
  return (
    <FilesEditor
      label={name}
      files={fileListItems(readFiles(value))}
      uploads={uploads}
      finger={finger}
      // Held apart until the form is sent: nobody can open a visitor's file.
      closed={!!upload}
      labels={fileLabels()}
      onAdd={(chosen) =>
        // Why one did not arrive stands beside its name.
        !busy &&
        void sendFiles(cell, chosen, () => {}, upload).then((arrived) => {
          if (arrived.length) onChange((now) => addFiles(readFiles(now), arrived));
        })
      }
      onMove={(from, to) => onChange((now) => moveFile(readFiles(now), from, to))}
      onRemove={(i) => onChange((now) => removeFile(readFiles(now), i))}
      onDismiss={(key) => dismissUpload(cell, key)}
    />
  );
}
