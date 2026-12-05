import { serverMessage } from './serverErrors';

// The three existing routes the step-1 shell uses (spec 031, FR-005). No
// route is added for it.

export type Me = {
  setupRequired: boolean;
  authenticated: boolean;
  user: { name: string; email: string } | null;
  prefs: { language?: string };
  version: string;
};

/** A refused request: the reader's sentence and the server's code. */
export class ApiError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

async function send<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = '';
    let code = '';
    try {
      const b = (await res.json()) as { error?: string; code?: string };
      msg = b.error ?? '';
      code = b.code ?? '';
    } catch {
      // Not JSON: a proxy's page. The generic sentence follows.
    }
    throw new ApiError(serverMessage(code, res.status, msg), code);
  }
  return (await res.json()) as T;
}

export const api = {
  me: () => send<Me>('GET', '/api/me'),
  login: (email: string, password: string, code?: string) =>
    send<unknown>('POST', '/api/login', code ? { email, password, code } : { email, password }),
  logout: () => send<unknown>('POST', '/api/logout'),
};
