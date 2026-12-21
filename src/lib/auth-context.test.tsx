import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const api = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  clearToken: vi.fn(),
  getToken: vi.fn((): string | null => null),
  realApiFetch: null as unknown as typeof import('./api').apiFetch,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/',
}));

vi.mock('./api', async (importOriginal) => {
  const original = await importOriginal<typeof import('./api')>();
  api.realApiFetch = original.apiFetch;
  return {
    ...original,
    apiFetch: api.apiFetch,
    clearToken: api.clearToken,
    getToken: api.getToken,
    setToken: vi.fn(),
  };
});

import { ApiError, TOKEN_KEY } from './api';
import { AuthProvider, useAuth } from './auth-context';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  vi.clearAllMocks();
  api.apiFetch.mockReset();
  api.getToken.mockReturnValue(null);
});

const seen: unknown[] = [];

function Consumer() {
  seen.push(useAuth());
  return null;
}

function Parent() {
  const [n, setN] = useState(0);
  return (
    <AuthProvider>
      <button onClick={() => setN(n + 1)}>{n}</button>
      <Consumer />
    </AuthProvider>
  );
}

let root: Root;
afterEach(() => act(() => root.unmount()));

describe('AuthProvider (#306)', () => {
  it('keeps the context value stable when an unrelated parent state changes', async () => {
    const container = document.createElement('div');
    root = createRoot(container);
    await act(async () => root.render(<Parent />));
    const before = seen.at(-1);

    await act(async () => container.querySelector('button')!.click());
    expect(container.textContent).toBe('1');

    expect(seen.at(-1)).toBe(before);
  });
});

// ── Issue #223 & #596: cross-tab auth sync via StorageEvent ──────────────────

describe('AuthProvider cross-tab storage sync (#223, #596)', () => {
  const ME = { id: 'u1', email: 'ada@example.com', name: 'Ada', role: 'ORGANIZER', stellarPublicKey: null, createdAt: '2026-01-01T00:00:00.000Z' };
  const OTHER_ME = { id: 'u2', email: 'grace@example.com', name: 'Grace', role: 'ATTENDEE', stellarPublicKey: null, createdAt: '2026-01-02T00:00:00.000Z' };

  function fireStorage(key: string, newValue: string | null) {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key,
        newValue,
        oldValue: null,
        storageArea: localStorage,
      }),
    );
  }

  it('clears the user when a StorageEvent removes TOKEN_KEY (newValue === null)', async () => {
    api.getToken.mockReturnValue('tok');
    api.apiFetch.mockResolvedValue(ME);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    expect(seen.at(-1)).toMatchObject({ user: ME });

    // Simulate another tab calling clearToken() / localStorage.removeItem(TOKEN_KEY)
    await act(async () => fireStorage(TOKEN_KEY, null));

    expect(seen.at(-1)).toMatchObject({ user: null });
  });

  it('triggers refresh and updates user when a StorageEvent sets a non-null TOKEN_KEY value', async () => {
    api.getToken.mockReturnValue(null);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    expect(seen.at(-1)).toMatchObject({ user: null });

    api.getToken.mockReturnValue('new-tok');
    api.apiFetch.mockResolvedValue(ME);
    const callsBefore = api.apiFetch.mock.calls.length;

    await act(async () => fireStorage(TOKEN_KEY, 'new-tok'));

    expect(api.apiFetch.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(api.apiFetch).toHaveBeenLastCalledWith('/users/me');
    expect(seen.at(-1)).toMatchObject({ user: ME });
  });

  it('refreshes into the new account when another tab replaces TOKEN_KEY', async () => {
    api.getToken.mockReturnValue('tok-1');
    api.apiFetch.mockResolvedValue(ME);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    expect(seen.at(-1)).toMatchObject({ user: ME });

    api.getToken.mockReturnValue('tok-2');
    api.apiFetch.mockResolvedValue(OTHER_ME);

    await act(async () => fireStorage(TOKEN_KEY, 'tok-2'));

    expect(seen.at(-1)).toMatchObject({ user: OTHER_ME });
  });

  it('ignores StorageEvents for unrelated keys', async () => {
    api.getToken.mockReturnValue('tok');
    api.apiFetch.mockResolvedValue(ME);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    const callsBefore = api.apiFetch.mock.calls.length;
    const snapshot = seen.at(-1);

    await act(async () => fireStorage('some-other-key', null));
    await act(async () => fireStorage('some-other-key', 'value'));

    expect(api.apiFetch.mock.calls.length).toBe(callsBefore);
    expect(seen.at(-1)).toBe(snapshot);
  });

  it('removes the storage event listener on unmount', async () => {
    api.getToken.mockReturnValue(null);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
    const callsBefore = api.apiFetch.mock.calls.length;

    act(() => root.unmount());
    api.getToken.mockReturnValue('new-tok');
    api.apiFetch.mockResolvedValue(ME);

    await act(async () => fireStorage(TOKEN_KEY, 'new-tok'));

    expect(api.apiFetch.mock.calls.length).toBe(callsBefore);
  });
});

describe('AuthProvider failed refresh (#226)', () => {
  it('clears the stored token when /users/me returns 401', async () => {
    const originalFetch = global.fetch;
    localStorage.setItem(TOKEN_KEY, 'expired-token');
    api.getToken.mockReturnValue('expired-token');
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: () => Promise.resolve({ message: 'Unauthorized' }),
    }) as unknown as typeof fetch;
    api.apiFetch.mockImplementationOnce(api.realApiFetch);
    root = createRoot(document.createElement('div'));

    try {
      await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
      expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
      expect(seen.at(-1)).toMatchObject({ user: null, loading: false });
    } finally {
      global.fetch = originalFetch;
      localStorage.removeItem(TOKEN_KEY);
    }
  });

  it('keeps the stored token when the refresh fails for another reason', async () => {
    api.getToken.mockReturnValue('valid-token');
    api.apiFetch.mockRejectedValue(new ApiError('Server error', 500));
    root = createRoot(document.createElement('div'));

    await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));

    expect(api.clearToken).not.toHaveBeenCalled();
    expect(seen.at(-1)).toMatchObject({ user: null, loading: false });
  });
});
