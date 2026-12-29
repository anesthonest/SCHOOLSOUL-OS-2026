import { getAuthHeaders } from './api';

export async function downloadAuthenticatedPdf(
  url: string,
  fallbackFileName: string,
  options?: { method?: 'GET' | 'POST'; body?: Record<string, any> }
): Promise<void> {
  const method = options?.method || 'GET';
  const headers: Record<string, string> = { ...getAuthHeaders() };
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    method,
    headers,
    ...(method === 'POST' && options?.body ? { body: JSON.stringify(options.body) } : {}),
  });

  if (!res.ok) {
    let message = `Failed to download PDF (HTTP ${res.status}).`;
    try {
      const err = await res.json();
      if (err?.error) message = err.error;
    } catch {}
    throw new Error(message);
  }

  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objUrl;
  link.download = fallbackFileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
}
