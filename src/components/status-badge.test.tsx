import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';

function renderStatusBadge(status: string) {
  return renderToStaticMarkup(createElement(StatusBadge, { status }));
}

describe('StatusBadge', () => {
  it('uses the known label and styles for supported statuses', () => {
    const markup = renderStatusBadge('VALID');

    expect(markup).toContain('text-success border-success/30 bg-success/10');
    expect(markup).toContain('>Valid</span>');
  });

  it('uses neutral styles and a readable label for unknown statuses', () => {
    const markup = renderStatusBadge('AWAITING_PAYMENT');

    expect(markup).toContain('text-muted border-border bg-surface-2');
    expect(markup).toContain('>Awaiting Payment</span>');
  });
});
