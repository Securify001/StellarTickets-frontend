import { describe, expect, it, vi } from 'vitest';
import {
  buildPublishSummary,
  eventResaleSettingsPayload,
  eventTimesPayload,
  formatEventDate,
  formatResaleCap,
  formatRoyalty,
  ticketingContractUrl,
} from './event-details';

describe('formatRoyalty', () => {
  it('converts basis points to a percentage', () => {
    expect(formatRoyalty(500)).toBe('5%');
    expect(formatRoyalty(250)).toBe('2.5%');
    expect(formatRoyalty(0)).toBe('0%');
  });
});

describe('formatResaleCap', () => {
  it('converts basis points to a face-value multiplier', () => {
    expect(formatResaleCap(15_000)).toBe('1.5× face value');
    expect(formatResaleCap(20_000)).toBe('2× face value');
  });

  it('calls out a 1× cap as no markup', () => {
    expect(formatResaleCap(10_000)).toBe('1× face value (no markup)');
  });
});

describe('eventResaleSettingsPayload', () => {
  it('omits blank settings so the organization defaults apply', () => {
    expect(eventResaleSettingsPayload('', '')).toEqual({});
  });

  it('converts provided percentages to basis points and allows either setting alone', () => {
    expect(eventResaleSettingsPayload('120', '')).toEqual({
      maxResaleMultiplierBps: 12_000,
    });
    expect(eventResaleSettingsPayload('', '5.5')).toEqual({ royaltyBps: 550 });
  });

  it('rejects values outside the API limits', () => {
    expect(eventResaleSettingsPayload('99', '')).toHaveProperty('error');
    expect(eventResaleSettingsPayload('501', '')).toHaveProperty('error');
    expect(eventResaleSettingsPayload('', '20.1')).toHaveProperty('error');
  });
});

describe('formatEventDate', () => {
  it('formats an ISO timestamp with date and time', () => {
    const out = formatEventDate('2026-06-20T19:00:00.000Z', 'en-GB', 'UTC');
    expect(out).toContain('20 Jun 2026');
    expect(out).toContain('19:00');
  });
});

describe('buildPublishSummary', () => {
  it('includes the organizer royalty alongside the resale cap (#278)', () => {
    const summary = buildPublishSummary({ name: 'Fest', maxResaleMultiplierBps: 15_000, royaltyBps: 500 });
    expect(summary).toContain('Resale cap: 1.5× face value');
    expect(summary).toContain('Organizer royalty: 5%');
  });

  it('shows a 0% royalty when none is set', () => {
    expect(buildPublishSummary({ name: 'Fest' })).toContain('Organizer royalty: 0%');
  });

  it('lists the key event details and resale cap before publishing', () => {
    const summary = buildPublishSummary({
      name: 'Summer Fest',
      startsAt: '2026-06-20T19:00:00.000Z',
      endsAt: '2026-06-21T00:00:00.000Z',
      venue: 'Harbor Stage',
      maxResaleMultiplierBps: 15_000,
      ticketTypes: [
        { name: 'VIP', quantityTotal: 25, price: '2000' },
        { name: 'GA', quantityTotal: 100, price: '1000' },
      ],
    });

    expect(summary).toContain('Summer Fest');
    expect(summary).toContain('Harbor Stage');
    expect(summary).toContain('VIP');
    expect(summary).toContain('GA');
    expect(summary).toContain('1.5× face value');
    expect(summary).toContain('Date');
    expect(summary).toContain('Venue');
  });
});

describe('ticketingContractUrl', () => {
  it('links testnet and mainnet contracts on stellar.expert', () => {
    expect(ticketingContractUrl('CABC', 'testnet')).toBe(
      'https://stellar.expert/explorer/testnet/contract/CABC',
    );
    expect(ticketingContractUrl('CABC', 'mainnet')).toBe(
      'https://stellar.expert/explorer/public/contract/CABC',
    );
    expect(ticketingContractUrl('CABC', 'public')).toBe(
      'https://stellar.expert/explorer/public/contract/CABC',
    );
    expect(ticketingContractUrl('CABC', 'futurenet')).toBe(
      'https://stellar.expert/explorer/futurenet/contract/CABC',
    );
  });

  it('returns null without a contract id', () => {
    expect(ticketingContractUrl(undefined, 'testnet')).toBeNull();
    expect(ticketingContractUrl('', 'testnet')).toBeNull();
  });

  it('returns null and warns for unrecognised networks', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(ticketingContractUrl('CABC', 'local')).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unrecognised network "local"'));
    expect(ticketingContractUrl('CABC', 'Testnet')).toBe(
      'https://stellar.expert/explorer/testnet/contract/CABC',
    );
    warn.mockRestore();
  });

  it('returns null and warns when network is undefined', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(ticketingContractUrl('CABC', undefined)).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('eventTimesPayload (#286)', () => {
  it('sends endsAt as ISO when it is set and after the start', () => {
    expect(eventTimesPayload('2030-01-01T18:00', '2030-01-01T23:00')).toEqual({
      startsAt: new Date('2030-01-01T18:00').toISOString(),
      endsAt: new Date('2030-01-01T23:00').toISOString(),
    });
  });

  it('omits endsAt when it is left empty', () => {
    const payload = eventTimesPayload('2030-01-01T18:00', '');
    expect(payload).toEqual({ startsAt: new Date('2030-01-01T18:00').toISOString() });
    expect(payload).not.toHaveProperty('endsAt');
  });

  it('rejects an end at or before the start', () => {
    expect(eventTimesPayload('2030-01-01T18:00', '2030-01-01T18:00')).toEqual({
      error: 'Ends at must be after Starts at',
    });
    expect(eventTimesPayload('2030-01-01T18:00', '2030-01-01T17:00')).toHaveProperty('error');
  });

  it('rejects equal and reversed instants across different timezone offsets', () => {
    expect(eventTimesPayload('2030-01-01T18:00:00Z', '2030-01-01T19:00:00+01:00')).toEqual({
      error: 'Ends at must be after Starts at',
    });
    expect(eventTimesPayload('2030-01-01T18:00:00Z', '2030-01-01T18:30:00+01:00')).toEqual({
      error: 'Ends at must be after Starts at',
    });
  });

  it('handles timezone-ambiguous datetime-local strings consistently', () => {
    expect(eventTimesPayload('2030-01-01T18:00', '2030-01-01T18:00:00')).toEqual({
      error: 'Ends at must be after Starts at',
    });
    const payload = eventTimesPayload('2030-06-15T10:00', '2030-06-15T12:00');
    expect(payload).not.toHaveProperty('error');
    if ('startsAt' in payload && payload.endsAt) {
      expect(Date.parse(payload.endsAt) - Date.parse(payload.startsAt)).toBe(2 * 60 * 60 * 1000);
    }
  });

  it('throws RangeError for invalid date strings', () => {
    expect(() => eventTimesPayload('not-a-date', '')).toThrow(RangeError);
    expect(() => eventTimesPayload('2030-01-01T18:00', '2030-13-45T99:99')).toThrow(RangeError);
  });
});
