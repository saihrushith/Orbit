import { describe, expect, it } from 'vitest';
import { leadRow } from './AddLeadModal.jsx';

describe('leadRow (a lead added in the Sales team portal)', () => {
  const v = { name: ' Asha ', phone: '+61400111222', email: '', position: 'Radiographer', region: '' };
  it("is the person's own lead on their side", () => {
    expect(leadRow('Vivek', v, '2026-11-23').row).toEqual({ Date: '23-11-2026', 'Full Name': 'Asha', PhoneNumber: '+61400111222', Position: 'Radiographer', References: 'Marketing Leads', 'New Comments': 'Added in the Sales team portal', 'Assigned To': 'Vivek' });
    expect(leadRow('Harry', v, '2026-11-23').row.References).toBe('Migration Leads');
  });
  it('needs a name and a phone or an email', () => {
    expect(leadRow('Harry', { ...v, name: ' ' }).problem).toMatch(/name/);
    expect(leadRow('Harry', { ...v, phone: '' }).problem).toMatch(/phone/);
    expect(leadRow('Harry', { ...v, phone: '', email: 'nope' }).problem).toMatch(/email/);
    expect(leadRow('Admin', v).problem).toMatch(/Vivek/);
  });
});
