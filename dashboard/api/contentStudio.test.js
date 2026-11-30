import { describe, expect, it } from 'vitest';
import { validateContentRequest } from './_lib/contentStudio.js';
import { istMinute, istToIso, toColumns, toRow } from '../src/lib/contentRows.js';

describe('validateContentRequest', () => {
  it('lists either kind and nothing else', () => {
    expect(validateContentRequest({ op: 'list', which: 'social', x: 1 })).toEqual({ action: 'list', which: 'social' });
    expect(validateContentRequest({ op: 'list', which: 'blogs' })).toEqual({ action: 'list', which: 'blogs' });
    expect(() => validateContentRequest({ op: 'list', which: 'leads' })).toThrow(/Unknown sheet/);
    expect(() => validateContentRequest({ op: 'purge', which: 'blogs' })).toThrow(/Unknown action/);
  });
  it('only changes known fields, with an allowed status', () => {
    const base = { op: 'update', which: 'blogs', row: 4, expectStatus: 'Waiting for approval' };
    expect(validateContentRequest({ ...base, changes: { Status: 'Approved' } })).toMatchObject({ action: 'update', row: 4, changes: { Status: 'Approved' }, expectStatus: 'Waiting for approval' });
    expect(() => validateContentRequest({ ...base, changes: { Status: 'Published' } })).toThrow(/status cannot be set/);   // Published is set by the automation
    expect(() => validateContentRequest({ ...base, changes: { 'Blog (HTML)': '<p>x</p>' } })).toThrow(/cannot be changed/);
    expect(() => validateContentRequest({ ...base, changes: {} })).toThrow(/Nothing to save/);
    expect(() => validateContentRequest({ ...base, row: 0, changes: { Status: 'Approved' } })).toThrow(/Invalid item/);
  });
  it('social posts can be generated, revised, queued to post or sent back to review', () => {
    const base = { op: 'update', which: 'social', row: 2 };
    for (const Status of ['Generate', 'Revise', 'Approved', 'Review', 'Post', 'Scheduled']) expect(validateContentRequest({ ...base, changes: { Status } }).changes.Status).toBe(Status);
    expect(() => validateContentRequest({ ...base, changes: { Status: 'Posted' } })).toThrow(/status cannot be set/);
  });
  it('a new item needs a title and starts in a fixed status', () => {
    expect(validateContentRequest({ op: 'create', which: 'blogs', values: { Title: 'New topic', Status: 'New' } }).values.Title).toBe('New topic');
    expect(() => validateContentRequest({ op: 'create', which: 'blogs', values: { Title: '  ' } })).toThrow(/title is needed/);
    expect(() => validateContentRequest({ op: 'create', which: 'blogs', values: { Title: 'x', Status: 'Approved' } })).toThrow(/status cannot be set/);
  });
  it('approving needs a time that has not passed, rejecting needs an item', () => {
    const later = new Date(Date.now() + 3_600_000).toISOString();
    expect(validateContentRequest({ op: 'approve', row: 5, postAt: later })).toMatchObject({ action: 'approve', id: 5 });
    expect(() => validateContentRequest({ op: 'approve', row: 5, postAt: '2020-01-01T00:00:00Z' })).toThrow(/not passed/);
    expect(() => validateContentRequest({ op: 'approve', row: 5 })).toThrow(/date and time/);
    expect(validateContentRequest({ op: 'reject', row: 5 })).toEqual({ action: 'reject', id: 5 });
    expect(() => validateContentRequest({ op: 'reject' })).toThrow(/Invalid item/);
  });
  it('writing from titles takes 1 to 10 clean titles and a post and/or blog', () => {
    expect(validateContentRequest({ op: 'fromTitles', titles: [' A good title ', ''], kinds: ['post', 'blog', 'post'], notes: ' for nurses ' })).toEqual({ action: 'fromTitles', titles: ['A good title'], kinds: ['post', 'blog'], notes: 'for nurses' });
    expect(() => validateContentRequest({ op: 'fromTitles', titles: [], kinds: ['post'] })).toThrow(/between 1 and 10/);
    expect(() => validateContentRequest({ op: 'fromTitles', titles: Array(11).fill('A title'), kinds: ['post'] })).toThrow(/between 1 and 10/);
    expect(() => validateContentRequest({ op: 'fromTitles', titles: ['ab'], kinds: ['post'] })).toThrow(/3 to 200/);
    expect(() => validateContentRequest({ op: 'fromTitles', titles: ['A title'], kinds: [] })).toThrow(/post, blog or both/);
    expect(() => validateContentRequest({ op: 'fromTitles', titles: ['A title'], kinds: ['video'] })).toThrow(/post, blog or both/);
  });
  it('accepts only current and complete promotion terms for one social title', () => {
    const request = {
      op: 'fromTitles', titles: ['Employer consultation'], kinds: ['post'],
      notes: 'Approved promotion: 40% off | Employer consultation | 2099-01-01T17:00+11:00 | New clients only | SPONSOR'
    };
    expect(validateContentRequest(request).notes).toBe(request.notes);
    expect(() => validateContentRequest({ ...request, titles: ['Employer consultation', 'Other title'] })).toThrow(/exactly one social title/);
    expect(() => validateContentRequest({ ...request, notes: request.notes.replace('2099-', '2020-') })).toThrow(/current terms/);
    expect(() => validateContentRequest({ ...request, notes: 'Approved promotion: 40% off' })).toThrow(/current terms/);
  });
  it('image previews take a Drive file id only', () => {
    expect(validateContentRequest({ op: 'image', fileId: '1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A' })).toEqual({ action: 'image', fileId: '1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A' });
    expect(() => validateContentRequest({ op: 'image', fileId: '../../etc/passwd' })).toThrow(/Google Drive/);
  });
});

describe('database rows and the screens', () => {
  it('shows a post in the shape the screens read', () => {
    const r = toRow({ id: 7, kind: 'post', stage: 'active', status: 'Scheduled', title: 'T', body: 'Words', caption: 'C', platforms: '', post_at: '2026-11-22T13:00:00Z', version: 2, image_link: 'https://drive.google.com/file/d/x/view', updated_at: '2026-11-20T04:00:06Z', results: '', error: '' });
    expect(r).toMatchObject({ row: 7, Title: 'T', Content: 'Words', Status: 'Scheduled', Caption: 'C', Version: '2', 'Post at (IST)': '22/11/2026 18:30', 'Last updated': '20/11/2026, 09:30:06 IST' });
  });
  it('shows a blog with its html and a failed post with its error', () => {
    expect(toRow({ id: 1, kind: 'blog', stage: 'idea', status: 'Waiting for approval', title: 'B', body: '<p>x</p>', error: '' })).toMatchObject({ 'Blog (HTML)': '<p>x</p>', Content: '' });
    expect(toRow({ id: 2, kind: 'post', stage: 'active', status: 'Error', title: 'P', error: 'refused' })['Image link']).toBe('Error: refused');
  });
  it('turns what a screen saves into database columns', () => {
    expect(toColumns({ Status: 'Post', Caption: 'c', 'Post at (IST)': '22/11/2026 18:30', Platforms: 'none' }, 'post')).toEqual({ status: 'Post', caption: 'c', post_at: '2026-11-22T13:00:00.000Z', platforms: 'none' });
    expect(toColumns({ Content: 'words', Title: 't' }, 'post')).toEqual({ body: 'words', title: 't' });
    expect(toColumns({ Content: 'ignored', 'Post at (IST)': '' }, 'blog')).toEqual({ post_at: '' });
    expect(istToIso('nonsense')).toBe('');
    expect(istMinute(null)).toBe('');
  });
});
