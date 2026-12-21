import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const apiFetch = vi.fn();
const signAndSubmit = vi.fn();

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));
vi.mock('@/lib/onchain', () => ({
  signAndSubmit: (...args: unknown[]) => signAndSubmit(...args),
}));
vi.mock('@/lib/auth-context', () => {
  // One stable user object: the page's effects depend on `user`, so a fresh object per render would refetch forever.
  const user = { id: 'u1', email: 'me@example.com', stellarPublicKey: 'GWALLET' };
  return { useAuth: () => ({ user, loading: false }) };
});
vi.mock('@/lib/use-require-auth', () => ({ useRequireAuth: () => {} }));
vi.mock('@/components/wallet-connect-button', () => ({ WalletConnectButton: () => null }));

import MarketplacePage from './page';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const listing = {
  id: 'l1',
  ticketId: 'ticket-1',
  sellerId: 'u2',
  price: '120',
  status: 'ACTIVE',
  ticket: {
    event: { name: 'Gig', venue: 'Hall', startsAt: '2030-01-01T20:00:00Z' },
    ticketType: { name: 'GA' },
  },
  seller: { name: 'Alice Smith' },
};

let container: HTMLDivElement;
let root: Root;

async function render(
  implementation: (path: string) => Promise<unknown> = async (path: string) => {
    if (path === '/tickets/resale') return [listing];
    if (path.endsWith('/buy-resale')) return { unsignedXdr: 'UNSIGNED' };
    return {};
  },
) {
  apiFetch.mockImplementation(implementation);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MarketplacePage />));
  // Let the resale listings request resolve and re-render.
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
}

function button(label: string) {
  const match = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === label,
  );
  if (!match) throw new Error(`No button labelled "${label}"`);
  return match;
}

async function click(label: string) {
  await act(async () => button(label).click());
}

beforeEach(() => {
  apiFetch.mockReset();
  signAndSubmit.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Marketplace wallet rejections (#234)', () => {
  it('shows purchase details and only starts the transaction after confirmation', async () => {
    signTransaction.mockRejectedValue(new WalletError('You declined the purchase in Freighter'));
describe('Marketplace purchase confirmation', () => {
  it('shows the listing details and waits for confirmation before starting the purchase', async () => {
    await render();
    await click('Buy');

    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('Confirm resale purchase?');
    expect(dialog?.textContent).toContain('Gig');
    expect(dialog?.textContent).toContain('2030');
    expect(dialog?.textContent).toContain('GA');
    expect(dialog?.textContent).toContain('120 XLM');
    expect(dialog?.textContent).toContain('Alice S.');
    expect(dialog?.textContent).toContain('irreversible');
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/tickets/ticket-1/buy-resale',
      expect.anything(),
    );

    signAndSubmit.mockImplementation(async (_xdr, _key, confirm) => confirm('SIGNED'));
    await click('Confirm purchase');

    expect(signAndSubmit).toHaveBeenCalledWith('UNSIGNED', 'GWALLET', expect.any(Function));
    expect(apiFetch).toHaveBeenCalledWith('/tickets/ticket-1/confirm-buy-resale', {
      method: 'POST',
      body: { signedXdr: 'SIGNED' },
    });
  });

  it('does not start a purchase when the confirmation is cancelled', async () => {
    await render();
    await click('Buy');
    await click('Cancel');

    expect(container.textContent).toContain('Confirm ticket purchase?');
    expect(container.textContent).toContain('Gig');
    expect(container.textContent).toContain('2030');
    expect(container.textContent).toContain('GA');
    expect(container.textContent).toContain('120 XLM');
    expect(container.textContent).toContain('Alice S.');
    expect(container.textContent).toContain('irreversible');
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/tickets/ticket-1/buy-resale',
      expect.anything(),
    );

    await click('Confirm purchase');

    expect(signTransaction).toHaveBeenCalledWith('UNSIGNED', 'GWALLET');
    expect(container.textContent).toContain('You declined the purchase in Freighter');
    expect(signAndSubmit).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Confirm resale purchase?');
  });

  it('does not start a transaction when the purchase is cancelled', async () => {
    await render();
    await click('Buy');
    await click('Cancel');

    expect(apiFetch).not.toHaveBeenCalledWith(
      '/tickets/ticket-1/buy-resale',
      expect.anything(),
    );
    expect(signTransaction).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Confirm ticket purchase?');
  });
});

describe('Marketplace resale fetch error (#9)', () => {
  it('shows a user-facing error when the listings request fails', async () => {
    await render(async (path: string) => {
      if (path === '/tickets/resale') throw new Error('Network error');
      return {};
    });

    // Must show the error, not the misleading empty-marketplace message.
    expect(container.textContent).toContain('Could not load resale listings.');
    expect(container.textContent).not.toContain('No tickets are listed for resale right now');
  });

  it('does not leave loadingListings stuck on true when the fetch fails', async () => {
    await render(async (path: string) => {
      if (path === '/tickets/resale') throw new Error('500');
      return {};
    });

    // "Loading…" must not still be visible after the rejected promise settles.
    expect(container.textContent).not.toContain('Loading…');
  });
});
