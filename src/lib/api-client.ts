/** Browser-side helper for calling this app's own JSON API. */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { message?: string; details?: unknown };
}

export async function apiRequest<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }
  const data = (await response.json().catch(() => ({}))) as ErrorBody & T;
  if (!response.ok) {
    const fieldErrors: Record<string, string> = {};
    if (Array.isArray(data.error?.details)) {
      for (const d of data.error.details as { path?: string; message?: string }[]) if (d.path && d.message) fieldErrors[d.path] ??= d.message;
    }
    throw new ApiError(data.error?.message ?? `Request failed (${response.status})`, response.status, fieldErrors);
  }
  return data;
}
