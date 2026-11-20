import { describe, expect, it } from 'vitest';
import { validateContentRequest } from './_lib/contentStudio.js';

describe('validateContentRequest', () => {
  it('lists either sheet and nothing else', () => {
    expect(validateContentRequest({ op: 'list', which: 'social', x: 1 })).toEqual({ action: 'list', which: 'social' });
    expect(validateContentRequest({ op: 'list', which: 'blogs' })).toEqual({ action: 'list', which: 'blogs' });
    expect(() => validateContentRequest({ op: 'list', which: 'leads' })).toThrow(/Unknown sheet/);
    expect(() => validateContentRequest({ op: 'purge', which: 'blogs' })).toThrow(/Unknown action/);
  });
  it('only changes known columns, with an allowed status', () => {
    const base = { op: 'update', which: 'blogs', row: 4, expectTitle: 'A blog', expectStatus: 'Waiting for approval' };
    expect(validateContentRequest({ ...base, changes: { Status: 'Approved' } })).toMatchObject({ action: 'update', row: 4, changes: { Status: 'Approved' }, expectStatus: 'Waiting for approval' });
    expect(validateContentRequest({ ...base, changes: { Status: 'Rewrite', 'Review note (used for Rewrite)': 'Shorter' } }).changes).toHaveProperty('Review note (used for Rewrite)');
    expect(() => validateContentRequest({ ...base, changes: { Status: 'Published' } })).toThrow(/status cannot be set/);   // Published is set by the automation
    expect(() => validateContentRequest({ ...base, changes: { 'Blog (HTML)': '<p>x</p>' } })).toThrow(/cannot be changed/);
    expect(() => validateContentRequest({ ...base, changes: {} })).toThrow(/Nothing to save/);
    expect(() => validateContentRequest({ ...base, row: 1, changes: { Status: 'Approved' } })).toThrow(/Invalid row/);
    expect(() => validateContentRequest({ ...base, expectTitle: undefined, changes: { Status: 'Approved' } })).toThrow(/title of the item/);
  });
  it('social posts can be generated, revised, approved or sent back to review', () => {
    const base = { op: 'update', which: 'social', row: 2, expectTitle: 'Post 1' };
    for (const Status of ['Generate', 'Revise', 'Approved', 'Review']) expect(validateContentRequest({ ...base, changes: { Status } }).changes.Status).toBe(Status);
    expect(() => validateContentRequest({ ...base, changes: { Status: 'Posted' } })).toThrow(/status cannot be set/);
    expect(validateContentRequest({ ...base, changes: { Platforms: 'none' } }).changes).toEqual({ Platforms: 'none' });
  });
  it('a new item needs a title and starts in a fixed status', () => {
    expect(validateContentRequest({ op: 'create', which: 'blogs', values: { Title: 'New topic', Status: 'New' } }).values.Title).toBe('New topic');
    expect(validateContentRequest({ op: 'create', which: 'social', values: { Title: 'Post', Content: 'Words', Status: '' } }).values.Status).toBe('');
    expect(() => validateContentRequest({ op: 'create', which: 'blogs', values: { Title: '  ' } })).toThrow(/title is needed/);
    expect(() => validateContentRequest({ op: 'create', which: 'blogs', values: { Title: 'x', Status: 'Approved' } })).toThrow(/status cannot be set/);
  });
  it('image previews take a Drive file id only', () => {
    expect(validateContentRequest({ op: 'image', fileId: '1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A' })).toEqual({ action: 'image', fileId: '1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A' });
    expect(() => validateContentRequest({ op: 'image', fileId: '../../etc/passwd' })).toThrow(/Google Drive/);
  });
});
