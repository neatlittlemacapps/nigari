import { plural, t } from './i18n';

// The answers the server marks with a code, in the reader's language,
// worded as web/src/serverErrors.ts words them. Any other code keeps the
// server's English sentence, which is correct if not translated.
export function serverMessage(code: string, status: number, fallback: string, data: Record<string, unknown> = {}): string {
  switch (code) {
    case 'bad_credentials':
      return t('Wrong email or wrong password.');
    case 'account_disabled':
      return t('This account has been deactivated. Talk to an admin.');
    case '2fa_required':
      return t('Please enter the 6-digit code from your authenticator app.');
    case '2fa_invalid':
      return t('Wrong code. Try again.');
    // Spec 033: a save from a tab opened in the other editor, on a copy whose
    // pages were converted (or the reverse). Reloading opens the right one.
    case 'body_shape_mismatch':
      return t('This page was opened in the other version of nigari. Reload it to edit it here.');
    // The trash (#1143): a page whose parent is still there comes back after
    // it, and the reader is told which page that is.
    case 'parent_in_trash':
      return t('Restore “{title}” first: this page belongs inside it, and it is still in the trash.', {
        title: (typeof data.parent === 'string' && data.parent) || t('Untitled'),
      });
    // Somebody else's page (#1693): its button is not offered, but the role
    // may have changed since the page was opened.
    case 'private_not_yours':
      return t('Only the page’s owner or a workspace admin can make it private.');
    // A table's calculation per column (spec 035).
    case 'invalid_view_calculation':
      return t('This calculation cannot be used: a table can sum, average or show the minimum or maximum of a number, formula or rollup, and show the earliest or latest of a date, so the view was not saved.');
    // A timeline's scale (spec 036).
    case 'invalid_view_scale':
      return t('This scale cannot be used: a timeline shows days, weeks or months, so the view was not saved.');
    // A database's screen (spec 035): a value, a row or an option refused.
    case 'views_locked':
      return t("This database's views are locked. Unlock them to change a view.");
    case 'invalid_status_options':
      return t('These status options cannot be saved: every option needs a group, every group at least one option, and each name can be used once.');
    // A database's properties (spec 035, T041), each refusal saying which view
    // or how many rows stand in the way.
    case 'property_in_locked_view':
      return t('The view “{view}” uses “{property}”, and the views are locked. Unlock them to remove the property.', {
        view: String(data.view ?? ''),
        property: String(data.property ?? ''),
      });
    case 'status_rows_hold_several':
      return t('{rows} hold more than one value. A status holds one: leave one value in each, then change the type.', {
        rows: plural(typeof data.rows === 'number' ? data.rows : 0, '{n} row', '{n} rows'),
      });
    case 'invalid_property_visibility':
      return t('This property could not be saved: it can be shown, hidden while empty, or always hidden on a row’s page.');
    case 'invalid_group_filter':
      return t('A group condition works only on a status property.');
    case 'invalid_view_group':
    case 'invalid_view_sub_group':
      return t('The groups of this view could not be saved: the property they come from may have changed. Reload the page and try again.');
    case 'invalid_files_value':
      return t('These files could not be saved: a file is no longer there, or it belongs to another workspace.');
    // A public form's files (spec 036, T047).
    case 'form_upload_limit':
      return t('Too many files were sent from here. Wait a minute, then try again.');
    case 'form_upload_full':
      return t('This form takes no more files for now. Try again later.');
    case 'form_upload_unclaimed':
      return t('A file of this form is no longer waiting to be sent. Remove it, add it again, then send the form.');
    case 'view_not_in_database':
      return t('This view does not belong to this database, so the row was not created.');
    case 'workspace_read_only':
      return t('You can only read this workspace, so nothing can be created or reordered in it.');
    case 'query_timeout':
      return t('The query took longer than 5 seconds and was stopped. Narrow the filter or ask for fewer rows.');
  }
  // The login limiter answers 429 without a code.
  if (status === 429) return t('Too many sign-in attempts. Wait a minute, then try again.');
  return fallback || t('Something went wrong. Try again.');
}
