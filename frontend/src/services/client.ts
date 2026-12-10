import { notify } from '@/lib/toast';

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const body = await response.json().catch(() => ({ error: 'The server returned an unexpected response.' }));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body as T;
}
export const send = (method: string, data?: unknown): RequestInit => ({
  method,
  body: data === undefined ? undefined : JSON.stringify(data),
});

/**
 * Downloads a PDF. By default reports loading/success/error through the global
 * toast host. Callers inside native <dialog> modals (top layer hides toasts)
 * can pass `{ toast: false }` to handle the rejection inline instead.
 */
export async function downloadPdf(path: string, filename: string, options: { toast?: boolean } = {}) {
  const useToast = options.toast !== false;
  if (useToast) notify.loading('Preparing your PDF…', 'export');
  try {
    const response = await fetch(`/api${path}`, { credentials: 'same-origin' });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || 'The PDF could not be downloaded.');
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (useToast) notify.success('PDF downloaded.', 'export');
  } catch (cause) {
    if (useToast) notify.error((cause as Error).message, 'export');
    else throw cause;
  }
}

/**
 * Full page reload into `path` so login/logout never keep the previous
 * session's React state (chat, filters, role-specific UI) in memory.
 */
export function resetSessionTo(path: string) {
  window.location.replace(path);
}
