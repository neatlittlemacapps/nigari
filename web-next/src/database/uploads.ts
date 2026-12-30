import { useSyncExternalStore } from 'react';
import type { FileItem } from '../../../web/src/filesValue';
import { api, type Uploaded } from '../api';
import { t } from '../i18n';
import type { Upload } from '../ui/ValueEditor';

// Files on their way to a value (spec 035, T015), by the cell they were added
// in. Outside the cell: another view, a scroll or another page takes the cell
// off the screen while the file is still being sent, and its progress, or why
// it failed, must be there on coming back.

const NONE: readonly Upload[] = [];
const byCell = new Map<string, readonly Upload[]>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const write = (cell: string, change: (all: readonly Upload[]) => readonly Upload[]) => {
  const next = change(byCell.get(cell) ?? NONE);
  if (next.length) byCell.set(cell, next);
  else byCell.delete(cell);
  listeners.forEach((l) => l());
};

export const useUploads = (cell: string) => useSyncExternalStore(subscribe, () => byCell.get(cell) ?? NONE);
export const dismissUpload = (cell: string, key: string) => write(cell, (all) => all.filter((u) => u.key !== key));
/** Whether a file is still being sent there. */
export const isUploading = (cell: string) => (byCell.get(cell) ?? NONE).some((u) => !u.error);
/** The files that did not arrive there are no longer told of. */
export const forgetFailed = (cell: string) => write(cell, (all) => all.filter((u) => !u.error));

/** How a file is sent: a signed-in person's way, or a public form's. */
export type SendFile = (file: File, onProgress: (share: number) => void) => Promise<Uploaded>;

/** Sends files and answers those that arrived, in the order they were chosen,
 *  once all are done: a write for each could arrive out of order and lose one
 *  (web/'s FilesValue). */
export async function sendFiles(cell: string, chosen: File[], onFailed: (why: string) => void, send: SendFile = api.upload): Promise<FileItem[]> {
  const sent = chosen.map(async (file): Promise<FileItem | null> => {
    const key = Math.random().toString(36).slice(2);
    const patch = (p: Partial<Upload>) => write(cell, (all) => all.map((u) => (u.key === key ? { ...u, ...p } : u)));
    write(cell, (all) => [...all, { key, name: file.name, share: 0 }]);
    try {
      const { url, claim } = await send(file, (share) => patch({ share }));
      dismissUpload(cell, key);
      return { url, name: file.name, ...(claim && { claim }) };
    } catch (err) {
      const why = err instanceof Error && err.message ? err.message : t('Upload failed');
      patch({ error: why });
      onFailed(`${file.name}: ${why}`);
      return null;
    }
  });
  return (await Promise.all(sent)).filter((f): f is FileItem => f !== null);
}
