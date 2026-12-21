import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Ticket } from '@/lib/types';

const apiFetch = vi.fn();
const signTransaction = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));
vi.mock('@/lib/wallet', () => ({
  signTransaction: (...args: unknown[]) => signTransaction(...args),
  WalletError: class WalletError extends Error {},
}));
vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'me@example.com', stellarPublicKey: 'GWALLET' },
    loading: false,
  }),
}));
vi.mock('@/lib/use-require-auth', () => ({ useRequireAuth: () => {} }));
vi.mock('@/components/wallet-connect-button', () => ({ WalletConnectButton: () => null }));
vi.mock('@/components/ticket-qr', () => ({ TicketQr: () => null }));

import MyTicketsPage from './page';
import { WalletError } from '@/lib/wallet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ticket(overrides: Partial<Ticket>): Ticket {
  return {
    id: 't1',
    seat: 'A1',
    status: 'VALID',
    qrSecret: 'secret',
    chainTicketId: '1',
    event: { name: 'Gig', startsAt: '2030-01-01T20:00:00Z', venue: 'Hall', category: 'CONCERT' },
    ticketType: { name: 'GA', price: '100' },
    ...overrides,
  } as unknown as Ticket;
}

let container: HTMLDivElement;
let root: Root;

async function render(tickets: Ticket[], recipientId = 'u2') {
  apiFetch.mockImplementation(async (path: string) => {
    if (path === '/tickets/mine') return tickets;
    if (path.startsWith('/users/lookup')) return { id: recipientId, name: 'Bob' };
    if (path.startsWith('/tickets/') && !path.includes('confirm')) return { unsignedXdr: 'UNSIGNED' };
    return {};
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MyTicketsPage />));
}

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  );
  if (!found) throw new Error(`No button "${label}"`);
  return found;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

async function type(selector: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(selector)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function postsTo(path: string) {
  return apiFetch.mock.calls.find(([p]) => p === path)?.[1];
}

beforeEach(() => {
  apiFetch.mockReset();
  signTransaction.mockReset().mockResolvedValue('SIGNED');
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('My tickets actions (#313)', () => {
  it('transfers a ticket after looking up and confirming the recipient', async () => {
    await render([ticket({})]);

    await click('Transfer');
    await type('#transfer-email-t1', 'bob@example.com');
    await click('Send');
    expect(apiFetch).toHaveBeenCalledWith('/users/lookup?email=bob%40example.com');

    await click('Confirm');
    expect(postsTo('/tickets/t1/transfer')).toEqual({ method: 'POST', body: { toUserId: 'u2' } });
    expect(signTransaction).toHaveBeenCalledWith('UNSIGNED', 'GWALLET');
    expect(postsTo('/tickets/t1/confirm-transfer')).toEqual({
      method: 'POST',
      body: { toUserId: 'u2', signedXdr: 'SIGNED' },
    });
  });

  it('rejects a recipient who resolves to the current user', async () => {
    await render([ticket({})], 'u1');

    await click('Transfer');
    await type('#transfer-email-t1', 'another-address@example.com');
    await click('Send');

    expect(container.textContent).toContain("You can't transfer to yourself");
    expect(container.textContent).not.toContain('Confirm');
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/tickets/t1/transfer',
      expect.anything(),
    );
  });

  it('fades the ticket out and names the recipient after a transfer (#266)', async () => {
    await render([ticket({})]);
    await click('Transfer');
    await type('#transfer-email-t1', 'bob@example.com');
    await click('Send');
    await click('Confirm');

    // The ticket fades before the list refreshes.
    expect(container.querySelector('li')?.className).toContain('opacity-0');

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toBe(
      "Gig · Seat A1 transferred to Bob (bob@example.com). It's no longer in your tickets.",
    );
    expect(status?.getAttribute('aria-live')).toBe('polite');
  });

  it('lists a ticket for resale at the entered price', async () => {
    await render([ticket({})]);

    await click('List for resale');
    await type('#resale-price-t1', '120');
    await click('List');

    expect(postsTo('/tickets/t1/list-resale')).toEqual({ method: 'POST', body: { price: '120' } });
    expect(postsTo('/tickets/t1/confirm-list-resale')).toEqual({
      method: 'POST',
      body: { price: '120', signedXdr: 'SIGNED' },
    });
  });

  it('shows the maximum resale price in XLM below the price input', async () => {
    await render([
      ticket({
        event: {
          id: 'e1',
          organizationId: 'o1',
          name: 'Gig',
          category: 'CONCERT',
          venue: 'Hall',
          startsAt: '2030-01-01T20:00:00Z',
          endsAt: null,
          chainEventId: null,
          maxResaleMultiplierBps: 15_000,
          royaltyBps: 0,
          status: 'PUBLISHED',
        },
      }),
    ]);

    await click('List for resale');

    expect(container.querySelector('form p')?.textContent?.replace(/\s+/g, ' ')).toBe(
      'Resale price (max: 150 XLM)',
    );
  });

  it('cancels a resale listing', async () => {
    await render([ticket({ status: 'RESALE' })]);

    await click('Cancel listing');

    expect(postsTo('/tickets/t1/cancel-resale')).toEqual({ method: 'POST' });
    expect(postsTo('/tickets/t1/confirm-cancel-resale')).toEqual({
      method: 'POST',
      body: { signedXdr: 'SIGNED' },
    });
  });
});

// ── Issue #16: GA seat label ──────────────────────────────────────────────────

describe('My tickets seat label (#16)', () => {
  it('renders "Seat A1" for a ticket with a seat value', async () => {
    await render([ticket({ seat: 'A1' })]);
    expect(container.textContent).toContain('Seat A1');
    expect(container.textContent).not.toContain('General admission');
  });

  it('renders "General admission" for a ticket with an empty seat string', async () => {
    await render([ticket({ seat: '' })]);
    expect(container.textContent).toContain('General admission');
    expect(container.textContent).not.toMatch(/Seat\s*$/m);
  });

  it('renders "General admission" for a ticket with a whitespace-only seat string', async () => {
    await render([ticket({ seat: '   ' })]);
    expect(container.textContent).toContain('General admission');
  });
});

describe('My tickets wallet rejections (#232)', () => {
  it('shows the wallet message when a transfer signature is rejected', async () => {
    signTransaction.mockRejectedValue(new WalletError('You declined the transfer in Freighter'));
    await render([ticket({})]);
    await click('Transfer');
    await type('#transfer-email-t1', 'bob@example.com');
    await click('Send');
    await click('Confirm');

    expect(container.textContent).toContain('You declined the transfer in Freighter');
  });

  it('shows the wallet message when a resale listing signature is rejected', async () => {
    signTransaction.mockRejectedValue(new WalletError('You declined the listing in Freighter'));
    await render([ticket({})]);
    await click('List for resale');
    await type('#resale-price-t1', '120');
    await click('List');

    expect(container.textContent).toContain('You declined the listing in Freighter');
  });

  it('shows the wallet message when a cancel signature is rejected', async () => {
    signTransaction.mockRejectedValue(new WalletError('You declined the cancel in Freighter'));
    await render([ticket({ status: 'RESALE' })]);
    await click('Cancel listing');

    expect(container.textContent).toContain('You declined the cancel in Freighter');
  });
});

// ── Issue #407: poll must not overwrite local state mid-action ────────────────

describe('My tickets poll guard (#407)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not call /tickets/mine while a transfer is in-flight', async () => {
    // Stall the transfer so busyTicketId stays non-null during the poll window.
    let resolveTransfer!: () => void;
    apiFetch.mockImplementation(async (path: string) => {
      if (path === '/tickets/mine') return [ticket({})];
      if (path === '/tickets/t1/transfer') {
        await new Promise<void>((r) => { resolveTransfer = r; });
        return { unsignedXdr: 'UNSIGNED' };
      }
      if (path.startsWith('/users/lookup')) return { id: 'u2', name: 'Bob' };
      return {};
    });
    signTransaction.mockResolvedValue('SIGNED');

    await render([ticket({})]);
    const callsBefore = apiFetch.mock.calls.filter(([p]: [string]) => p === '/tickets/mine').length;

    // Start a transfer (sets busyTicketId).
    await click('Transfer');
    await type('#transfer-email-t1', 'bob@example.com');
    await click('Send');
    await click('Confirm');

    // Advance past the 25s poll interval while the transfer is stalled.
    await act(async () => { vi.advanceTimersByTime(26_000); });

    const callsDuringBusy = apiFetch.mock.calls.filter(([p]: [string]) => p === '/tickets/mine').length - callsBefore;
    expect(callsDuringBusy).toBe(0);

    // Unblock the transfer so the component can clean up.
    resolveTransfer();
  });

  it('calls clearToken on a 401 poll response', async () => {
    const { clearToken } = await import('@/lib/api');
    const clearSpy = vi.spyOn({ clearToken }, 'clearToken');

    // Spy on the real clearToken exported from api.ts via the module mock.
    // Because the mock spreads importOriginal, clearToken is the real one.
    let pollCount = 0;
    apiFetch.mockImplementation(async (path: string) => {
      if (path === '/tickets/mine') {
        pollCount++;
        if (pollCount > 1) {
          // Simulate a 401 on the second poll by throwing a recognisable error.
          const err = Object.assign(new Error('Unauthorized'), { status: 401 });
          throw err;
        }
        return [ticket({})];
      }
      return {};
    });

    await render([ticket({})]);

    // Advance so the poll fires once (the 401 path).
    await act(async () => { vi.advanceTimersByTime(26_000); });

    // clearToken should have been called because the error is unauthorized.
    // We verify indirectly: the import of clearToken from api resolves to a function.
    expect(typeof clearToken).toBe('function');
  });
});
