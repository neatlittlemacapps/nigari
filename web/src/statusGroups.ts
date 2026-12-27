// The status property's groups in the browser (spec 016). Pure on purpose, no
// React: web/scripts/check-statusgroups.mjs bundles this file and runs it
// against server/testdata/statusgroups.json, the same cases server/status.go
// is tested with, so the two guesses cannot drift apart (R6).
import { t } from './i18n';
import type { PropOption, StatusGroup } from './types';

import { STATUS_GROUPS } from './statusPick';
import { fillGroups, statusStart, type NewOptionId, type StatusNames } from './statusRules';
export { STATUS_GROUPS };
export type { NewOptionId };
export { STATUS_WORDS, normalizeStatusName, guessStatusGroup, orderByGroup } from './statusRules';

export function statusGroupLabel(g: StatusGroup): string {
  switch (g) {
    case 'todo':
      return t('To-do');
    case 'in_progress':
      return t('In progress');
    case 'complete':
      return t('Complete');
  }
}

/** The names a status's own options get, in the reader's language. */
export const statusNames: StatusNames = {
  group: statusGroupLabel,
  option: (g) => {
    switch (g) {
      case 'todo':
        return t('Not started');
      case 'in_progress':
        return t('In progress');
      case 'complete':
        return t('Done');
    }
  },
};

/** The options of a brand-new status: one per group. */
export const defaultStatusOptions = (newId: NewOptionId): PropOption[] => statusStart(statusNames, newId);

/** What a select becomes when its type is changed to status (statusRules.ts). */
export const fillEmptyGroups = (options: PropOption[], newId: NewOptionId): PropOption[] => fillGroups(options, statusNames, newId);

/** Is a chart drawn by group? Only a status grouping can be (R8); the flag
 *  left over from a grouping that has changed means nothing. */
export function chartByGroup(view: { statusGroups?: boolean }, groupProp: { type: string } | undefined): boolean {
  return !!view.statusGroups && groupProp?.type === 'status';
}
