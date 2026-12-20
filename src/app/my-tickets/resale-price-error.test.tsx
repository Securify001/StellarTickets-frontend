import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Ticket } from '@/lib/types';

const apiFetch = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));
vi.mock('@/lib/onchain', () => ({
  signAndSubmit: vi.fn(),
}));
const MOCK_AUTH = {
  user: { id: 'u1', email: 'me@example.com', stellarPublicKey: 'GWALLET' },
  loading: false,
};

vi.mock('@/lib/auth-context', () => ({
  useAuth: () => MOCK_AUTH,
}));
vi.mock('@/lib/use-require-auth', () => ({ useRequireAuth: () => {} }));
vi.mock('@/components/wallet-connect-button', () => ({ WalletConnectButton: () => null }));
vi.mock('@/components/ticket-qr', () => ({ TicketQr: () => null }));

import MyTicketsPage from './page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TICKET: Ticket = {
  id: 't1',
  seat: 'A1',
  status: 'VALID',
  qrSecret: 'secret',
  chainTicketId: '1',
  event: { name: 'Gig', startsAt: '2030-01-01T20:00:00Z', venue: 'Hall', category: 'CONCERT' },
  ticketType: { name: 'GA', price: '100' },
} as unknown as Ticket;

let container: HTMLDivElement;
let root: Root;

async function renderPage() {
  apiFetch.mockImplementation(async (path: string) => {
    if (path === '/tickets/mine') return [TICKET];
    return {};
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MyTicketsPage />));
}

async function openResaleForm() {
  const btn = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === 'List for resale',
  )!;
  await act(async () => btn.click());
}

async function typePrice(value: string) {
  const input = container.querySelector<HTMLInputElement>('#resale-price-t1')!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return input;
}

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('My tickets resale price accessible error (#604)', () => {
  it('does not show an error or aria-describedby while the input is empty', async () => {
    await renderPage();
    await openResaleForm();

    const input = container.querySelector<HTMLInputElement>('#resale-price-t1')!;
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    expect(container.querySelector('#resale-price-error-t1')).toBeNull();
  });

  it.each(['0', '-5', '12.5', 'abc'])(
    'links input to a role="alert" error message via aria-describedby when invalid (%s)',
    async (badValue) => {
      await renderPage();
      await openResaleForm();

      const input = await typePrice(badValue);
      expect(input.getAttribute('aria-invalid')).toBe('true');

      const describedBy = input.getAttribute('aria-describedby');
      expect(describedBy).toBe('resale-price-error-t1');

      const errorEl = document.getElementById(describedBy!);
      expect(errorEl).not.toBeNull();
      expect(errorEl?.getAttribute('role')).toBe('alert');
      expect(errorEl?.textContent).toContain('whole number greater than 0');
    },
  );

  it('clears aria-invalid, aria-describedby, and the alert once the price is valid or cleared', async () => {
    await renderPage();
    await openResaleForm();

    let input = await typePrice('0');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(container.querySelector('[role="alert"]')).not.toBeNull();

    input = await typePrice('120');
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    expect(container.querySelector('#resale-price-error-t1')).toBeNull();

    input = await typePrice('abc');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    input = await typePrice('');
    expect(input.getAttribute('aria-invalid')).toBe('false');
    expect(input.getAttribute('aria-describedby')).toBeNull();
    expect(container.querySelector('#resale-price-error-t1')).toBeNull();
  });
});
