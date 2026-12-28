/** Talks to the JustTell server. Every failure becomes an ApiError with a code the app can explain. */

export class ApiError extends Error {
  constructor(code, status = 0, details = {}) { super(code); this.code = code; this.status = status; this.details = details; }
  /** No usable answer from the server: keep working offline and try again later. */
  get offline() { return this.status === 0 || this.status >= 500; }
}

export function createApi({ baseUrl, getToken = () => null, fetch = globalThis.fetch, timeout = 10_000 }) {
  async function request(method, path, body, { ms = timeout } = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), ms);
    try {
      const token = getToken();
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        signal: abort.signal,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(data?.error || (res.status >= 500 ? 'server' : 'unknown'), res.status, data || {});
      if (data === null) throw new ApiError('server', 502);
      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError('offline');
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    config: () => request('GET', '/v1/config'),
    startCode: (to, language) => request('POST', '/v1/auth/start', { to, language }),
    verifyCode: (challengeId, code, device) => request('POST', '/v1/auth/verify', { challengeId, code, device }),
    google: (idToken, device) => request('POST', '/v1/auth/google', { idToken, device }),
    me: () => request('GET', '/v1/me'),
    updateMe: (changes) => request('PATCH', '/v1/me', changes),
    signOut: () => request('POST', '/v1/auth/sign-out', {}),
    deleteAccount: () => request('DELETE', '/v1/me'),
    exportData: () => request('GET', '/v1/export'),
    sync: (body) => request('POST', '/v1/sync', body, { ms: 20_000 }),
    // A model may take a while to answer: a long message that was spoken can take it ten seconds and more.
    // The server gives up on it after AI_TIMEOUT_MS (20 seconds unless set) and answers by its rules, so this is longer.
    message: (body) => request('POST', '/v1/messages', body, { ms: 30_000 }),
    plan: (body) => request('POST', '/v1/plan', body, { ms: 30_000 }),
    // A recording or a picture takes longer to send, and to work out.
    voice: (body) => request('POST', '/v1/voice', body, { ms: 45_000 }),
    read: (body) => request('POST', '/v1/read', body, { ms: 45_000 }),
  };
}
