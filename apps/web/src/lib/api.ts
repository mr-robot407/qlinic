import { config } from '../config';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function api<T>(
  method: string,
  path: string,
  opts: { token?: string | null; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(config.apiUrl + path, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'Can’t reach Qlinic. Check your internet connection.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } & Record<string, unknown> };
  if (!res.ok) {
    const { code = 'error', message = 'Something went wrong. Try again.', ...rest } = data.error ?? {};
    throw new ApiError(res.status, code, message, rest);
  }
  return data as T;
}
