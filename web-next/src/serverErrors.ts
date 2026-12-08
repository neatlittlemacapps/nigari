import { t } from './i18n';

// The answers the server marks with a code, in the reader's language,
// worded as web/src/serverErrors.ts words them. Any other code keeps the
// server's English sentence, which is correct if not translated.
export function serverMessage(code: string, status: number, fallback: string): string {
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
  }
  // The login limiter answers 429 without a code.
  if (status === 429) return t('Too many sign-in attempts. Wait a minute, then try again.');
  return fallback || t('Something went wrong. Try again.');
}
