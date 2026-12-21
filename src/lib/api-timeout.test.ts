import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, ApiError, NetworkError } from './api';

/** A fetch that never resolves on its own, only rejects when its signal aborts. */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      if (init?.signal?.aborted) {
        reject(init.signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return;
      }
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError')));
    }),
  ) as unknown as typeof fetch;
}

describe('apiFetch timeout & cancellation (#54)', () => {
  const originalFetch = global.fetch;
  const originalAbortSignalAnyDescriptor = Object.getOwnPropertyDescriptor(AbortSignal, 'any');

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalAbortSignalAnyDescriptor) {
      Object.defineProperty(AbortSignal, 'any', originalAbortSignalAnyDescriptor);
    } else {
      delete (AbortSignal as unknown as Record<string, unknown>).any;
    }
    vi.restoreAllMocks();
  });

  it('fails with a friendly NetworkError when the backend stalls past the timeout', async () => {
    global.fetch = hangingFetch();
    const err = await apiFetch('/events', { auth: false, timeoutMs: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/took too long/);
  });

  it('wraps a network failure in a NetworkError', async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;
    const err = await apiFetch('/events', { auth: false }).catch((e) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect(err.message).toMatch(/Could not reach the server/);
  });

  it('rethrows the AbortError when the caller cancels', async () => {
    global.fetch = hangingFetch();
    const controller = new AbortController();
    const pending = apiFetch('/events', { auth: false, signal: controller.signal });
    controller.abort();
    const err = await pending.catch((e) => e);
    expect(err).not.toBeInstanceOf(NetworkError);
    expect(err.name).toBe('AbortError');
  });

  it('passes an AbortSignal to fetch by default', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({}) });
    global.fetch = fetchMock as unknown as typeof fetch;
    await apiFetch('/events', { auth: false });
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('disables the timeout signal when timeoutMs is 0', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) });
    global.fetch = fetchMock as unknown as typeof fetch;
    await apiFetch('/events', { auth: false, timeoutMs: 0 });
    expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
  });

  describe('AbortSignal.any polyfill fallback (#436, #594)', () => {
    it('throws NetworkError when timeout fires with AbortSignal.any unavailable', async () => {
      Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
      global.fetch = hangingFetch();
      const caller = new AbortController();

      const err = await apiFetch('/events', {
        auth: false,
        signal: caller.signal,
        timeoutMs: 1,
      }).catch((e) => e);

      expect(err).toBeInstanceOf(NetworkError);
      expect(err.status).toBe(0);
      expect(err.message).toMatch(/took too long/);
    });

    it('rethrows AbortError when caller aborts with AbortSignal.any unavailable', async () => {
      Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
      global.fetch = hangingFetch();
      const caller = new AbortController();

      const pending = apiFetch('/events', {
        auth: false,
        signal: caller.signal,
        timeoutMs: 10_000,
      });
      caller.abort();

      const err = await pending.catch((e) => e);
      expect(err).not.toBeInstanceOf(NetworkError);
      expect(err.name).toBe('AbortError');
    });

    it('aborts immediately when caller signal is already aborted and AbortSignal.any is unavailable', async () => {
      Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
      global.fetch = hangingFetch();
      const caller = new AbortController();
      caller.abort();

      const err = await apiFetch('/events', {
        auth: false,
        signal: caller.signal,
        timeoutMs: 10_000,
      }).catch((e) => e);

      expect(err).not.toBeInstanceOf(NetworkError);
      expect(err.name).toBe('AbortError');
    });
  });
});
