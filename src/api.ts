export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message)
  }
}

export async function api<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json'
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers,
  })
  const contentType = res.headers.get('content-type') ?? ''
  const data = contentType.includes('application/json') ? await res.json() : await res.text()
  if (!res.ok) {
    const message = typeof data === 'object' && data && 'error' in data
      ? String((data as { error: unknown }).error)
      : `Erro ${res.status}`
    throw new ApiError(res.status, message, typeof data === 'object' && data && 'details' in data ? (data as { details: unknown }).details : undefined)
  }
  return data as T
}

export const get = <T>(url: string) => api<T>(url)
export const post = <T>(url: string, body?: unknown) =>
  api<T>(url, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
export const patch = <T>(url: string, body?: unknown) =>
  api<T>(url, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) })
export const del = <T>(url: string) => api<T>(url, { method: 'DELETE' })

export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : 'Ocorreu um erro. Tente novamente.'
