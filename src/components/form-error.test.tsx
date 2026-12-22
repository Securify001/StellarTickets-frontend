import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FormError } from './form-error';

describe('FormError', () => {
  it('renders nothing when there is no message', () => {
    expect(renderToStaticMarkup(createElement(FormError, { message: null }))).toBe('');
  });

  it('announces the message as an alert', () => {
    const markup = renderToStaticMarkup(createElement(FormError, { message: 'Could not save' }));

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('text-danger');
    expect(markup).toContain('>Could not save</p>');
  });

  it('passes extra attributes through to the paragraph', () => {
    const markup = renderToStaticMarkup(
      createElement(FormError, { message: 'Oops', id: 'login-error', className: 'mt-2' }),
    );

    expect(markup).toContain('id="login-error"');
    expect(markup).toContain('mt-2');
    expect(markup).toContain('role="alert"');
  });
});
