import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { cameraErrorMessage, QrScanner } from './qr-scanner';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('cameraErrorMessage (#597)', () => {
  it('maps NotAllowedError and SecurityError to permission denied message', () => {
    const expected =
      'Camera access was denied. Allow camera permission in your browser, or enter the code manually.';
    expect(cameraErrorMessage(new DOMException('Permission denied', 'NotAllowedError'))).toBe(
      expected,
    );
    expect(cameraErrorMessage(new DOMException('Security error', 'SecurityError'))).toBe(expected);
  });

  it('maps NotFoundError and OverconstrainedError to no-camera message', () => {
    const expected = 'No camera was found on this device. Enter the code manually instead.';
    expect(cameraErrorMessage(new DOMException('No device', 'NotFoundError'))).toBe(expected);
    expect(cameraErrorMessage(new DOMException('Bad constraints', 'OverconstrainedError'))).toBe(
      expected,
    );
  });

  it('maps NotReadableError to camera-in-use message', () => {
    expect(cameraErrorMessage(new DOMException('Hardware error', 'NotReadableError'))).toBe(
      'The camera is in use by another app. Close it and try again, or enter the code manually.',
    );
  });

  it('returns the generic fallback for unknown DOMExceptions and non-DOMException values', () => {
    const fallback = 'Could not start the camera. Enter the code manually instead.';
    expect(cameraErrorMessage(new DOMException('Aborted', 'AbortError'))).toBe(fallback);
    expect(cameraErrorMessage(new Error('NotAllowedError'))).toBe(fallback);
    expect(cameraErrorMessage(null)).toBe(fallback);
    expect(cameraErrorMessage('NotFoundError')).toBe(fallback);
    expect(cameraErrorMessage(undefined)).toBe(fallback);
  });
});

describe('QrScanner camera error handling (#597)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const originalIsSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
  const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    if (originalIsSecureContext) {
      Object.defineProperty(window, 'isSecureContext', originalIsSecureContext);
    } else {
      delete (window as unknown as Record<string, unknown>).isSecureContext;
    }
    if (originalMediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices);
    } else {
      delete (navigator as unknown as Record<string, unknown>).mediaDevices;
    }
    vi.restoreAllMocks();
  });

  async function renderWithGetUserMediaError(err: unknown) {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(err),
      },
    });
    await act(async () => {
      root.render(<QrScanner onDetected={vi.fn()} />);
    });
  }

  it.each([
    [
      'NotAllowedError',
      new DOMException('denied', 'NotAllowedError'),
      'Camera access was denied. Allow camera permission in your browser, or enter the code manually.',
    ],
    [
      'NotFoundError',
      new DOMException('missing', 'NotFoundError'),
      'No camera was found on this device. Enter the code manually instead.',
    ],
    [
      'NotReadableError',
      new DOMException('busy', 'NotReadableError'),
      'The camera is in use by another app. Close it and try again, or enter the code manually.',
    ],
    [
      'generic error',
      new Error('unexpected failure'),
      'Could not start the camera. Enter the code manually instead.',
    ],
  ])('renders alert message when getUserMedia rejects with %s', async (_label, err, expected) => {
    await renderWithGetUserMediaError(err);
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe(expected);
  });

  it('renders an alert when not in a secure context', async () => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: false,
    });
    await act(async () => {
      root.render(<QrScanner onDetected={vi.fn()} />);
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'Camera scanning needs a secure (HTTPS) connection. Enter the code manually instead.',
    );
  });

  it('renders an alert when navigator.mediaDevices.getUserMedia is unavailable', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });
    await act(async () => {
      root.render(<QrScanner onDetected={vi.fn()} />);
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'This browser does not support camera access. Enter the code manually instead.',
    );
  });
});
