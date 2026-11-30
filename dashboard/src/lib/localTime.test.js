import { describe, expect, it } from 'vitest';
import { localClocks, phoneCountry } from './localTime.js';

describe('phoneCountry', () => {
  it('reads the country from the calling code', () => {
    expect(phoneCountry('+971 56 820 2866')).toMatchObject({ code: '971', country: 'United Arab Emirates' });
    expect(phoneCountry('+60175201509').country).toBe('Malaysia');
    expect(phoneCountry('919876543210').zones[0].tz).toBe('Asia/Kolkata');
    expect(phoneCountry('0044 20 7946 0958').country).toBe('United Kingdom');
    expect(phoneCountry('+1 (701) 561-8113').zones.map(z => z.place)).toEqual(['New York', 'Chicago', 'Los Angeles']);
  });
  it('tells Australian states apart and treats a local 04 number as Australian', () => {
    expect(phoneCountry('+61 3 9123 4567').zones).toEqual([{ place: 'Melbourne', tz: 'Australia/Melbourne' }]);
    expect(phoneCountry('0412 345 678').zones.map(z => z.place)).toContain('Perth');
    expect(phoneCountry('+61 8 9123 4567').zones.map(z => z.place)).toEqual(['Adelaide', 'Perth']);
  });
  it('never carries the number itself (the Tasks server sends this instead of the hidden number)', () => {
    const sent = JSON.stringify(phoneCountry('+971 56 820 2866'));
    expect(sent).not.toMatch(/568|2866|8202/);
    expect(JSON.stringify(phoneCountry('0412 345 678'))).not.toMatch(/412|345|678/);
  });
  it('gives nothing for unknown or short numbers', () => {
    expect(phoneCountry('')).toBeNull();
    expect(phoneCountry('12345')).toBeNull();
    expect(phoneCountry(null)).toBeNull();
  });
});

describe('localClocks', () => {
  it('shows the local time and whether it is a good time to call', () => {
    const now = new Date('2026-11-30T04:30:00Z'); // 10:00 am in India, 8:30 am in Dubai, 3:30 pm in Sydney
    const [dubai] = localClocks(phoneCountry('+971568202866'), now);
    expect(dubai).toMatchObject({ place: 'Dubai', time: '8:30 am', callable: true, day: '' });
    const [ny] = localClocks(phoneCountry('+17015618113'), now); // 11:30 pm Sunday in New York
    expect(ny).toMatchObject({ time: '11:30 pm', callable: false, day: 'Sun' });
  });
});
