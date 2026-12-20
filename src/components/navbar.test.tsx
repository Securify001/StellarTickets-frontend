import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
}));

vi.mock('@/lib/auth-context', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('@/lib/network', () => ({
  getNetworkInfo: () => ({
    name: 'testnet',
    passphrase: 'Test SDF Network ; September 2015',
    mismatch: false,
  }),
}));

import { Navbar } from './navbar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function renderNavbar() {
  act(() => {
    root.render(<Navbar />);
  });
}

function menuToggle() {
  return host.querySelector<HTMLButtonElement>(
    'button[aria-label="Open menu"], button[aria-label="Close menu"]',
  )!;
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.style.overflow = '';
});

describe('Navbar mobile menu (#603)', () => {
  it('closes the open mobile menu on Escape and restores focus to the toggle button', () => {
    renderNavbar();
    const toggle = menuToggle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    act(() => {
      toggle.click();
    });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Close menu');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).not.toBe(toggle);

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Open menu');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(toggle);
  });

  it('keeps the mobile menu open when other keys are pressed', () => {
    renderNavbar();
    const toggle = menuToggle();

    act(() => {
      toggle.click();
    });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('does nothing on Escape when the mobile menu is closed', () => {
    renderNavbar();
    const toggle = menuToggle();
    const externalButton = document.createElement('button');
    document.body.appendChild(externalButton);
    externalButton.focus();

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(externalButton);
    externalButton.remove();
  });
});
