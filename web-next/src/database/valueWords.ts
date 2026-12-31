import type { StatusGroup } from '../../../web/src/types';
import { t } from '../i18n';

// Words of the value editors that a form uses too. Apart from
// EditableValue.tsx, so the public form (forms/PublicForm.tsx) does not load
// what a table's cells need.

export const groupName = (g: StatusGroup) => (g === 'todo' ? t('To-do') : g === 'in_progress' ? t('In progress') : t('Complete'));

export const listLabels = () => ({
  moveUp: (name: string) => t('Move {name} up', { name }),
  moveDown: (name: string) => t('Move {name} down', { name }),
  remove: (name: string) => t('Remove {name}', { name }),
});

export const fileLabels = () => ({ ...listLabels(), add: t('Add files'), uploading: (name: string) => t('Uploading {name}', { name }), dismiss: (name: string) => `${t('Dismiss')}: ${name}` });
