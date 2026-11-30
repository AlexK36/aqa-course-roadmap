type FetchError = {
  status: number | string;
  data?: unknown;
};

function isFetchError(error: unknown): error is FetchError {
  return typeof error === 'object' && error !== null && 'status' in error;
}

export function apiErrorMessage(error: unknown, fallback = 'Ошибка запроса'): string {
  if (isFetchError(error)) {
    const data = error.data;
    if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
      return data.error;
    }
    if (typeof data === 'string') return data;
    if (typeof error.status === 'number') return `HTTP ${error.status}`;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function isUnauthorized(error: unknown): boolean {
  return isFetchError(error) && error.status === 401;
}
