import { describe, expect, it } from 'vitest';
import { blogStage, countGroups, driveFileId, inputToPostAt, isItem, newestFirst, platformsMode, postAtToInput, readMinutes, resultLines, socialStage, wordCount } from './content.js';

describe('driveFileId', () => {
  it('reads the id of the usual Drive links', () => {
    expect(driveFileId('https://drive.google.com/file/d/1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A/view')).toBe('1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A');
    expect(driveFileId('https://drive.google.com/open?id=1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A')).toBe('1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A');
    expect(driveFileId('https://drive.google.com/uc?export=view&id=1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A')).toBe('1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A');
  });
  it('is blank for anything else', () => {
    expect(driveFileId('Error: The service is receiving too many requests from you')).toBe('');
    expect(driveFileId('https://example.com/a.png')).toBe('');
    expect(driveFileId(undefined)).toBe('');
  });
});

describe('stages', () => {
  it('puts every post status in a filter group and shows unknown ones as they are', () => {
    expect(socialStage('Review')).toMatchObject({ group: 'review', tone: 'attention' });
    expect(socialStage('Post error').group).toBe('problem');
    expect(socialStage('Posted with issues').group).toBe('problem');
    expect(socialStage('').group).toBe('draft');
    expect(socialStage('Something new')).toMatchObject({ label: 'Something new', group: 'other' });
  });
  it('puts every blog status in a filter group', () => {
    expect(blogStage('Waiting for approval').group).toBe('review');
    expect(blogStage('Published').tone).toBe('good');
    expect(blogStage('Rejected').group).toBe('closed');
    expect(blogStage('Error').group).toBe('problem');
  });
  it('counts per group', () => {
    const rows = [{ Status: 'Review' }, { Status: 'Preview done' }, { Status: 'Posted' }, { Status: 'Error' }];
    expect(countGroups(rows, socialStage)).toEqual({ all: 4, review: 2, posted: 1, problem: 1 });
  });
});

describe('rows', () => {
  it('ignores rows without a title and lists the newest first', () => {
    expect(isItem({ Title: ' ' })).toBe(false);
    expect(isItem({ Title: 'Post 1' })).toBe(true);
    expect(newestFirst([{ row: 2 }, { row: 9 }, { row: 5 }]).map(r => r.row)).toEqual([9, 5, 2]);
  });
  it('reads post results per platform', () => {
    const lines = resultLines('Facebook: https://facebook.com/p/1\nInstagram: Error: not linked');
    expect(lines[0]).toMatchObject({ platform: 'Facebook', failed: false, link: 'https://facebook.com/p/1' });
    expect(lines[1]).toMatchObject({ platform: 'Instagram', failed: true });
    expect(resultLines('')).toEqual([]);
  });
  it('blank platforms means every platform and "none" means a preview only', () => {
    expect(platformsMode('')).toBe('all');
    expect(platformsMode(' None ')).toBe('preview');
  });
  it('converts the post time between the sheet and the date field', () => {
    expect(postAtToInput('12/11/2026 18:30')).toBe('2026-11-12T18:30');
    expect(postAtToInput('2/3/2026, 9:05')).toBe('2026-03-02T09:05');
    expect(postAtToInput('soon')).toBe('');
    expect(inputToPostAt('2026-11-12T18:30')).toBe('12/11/2026 18:30');
    expect(inputToPostAt('')).toBe('');
  });
  it('counts words and reading time of a blog', () => {
    const html = '<h2>Title</h2><p>' + 'word '.repeat(440) + '</p><style>p{}</style>';
    expect(wordCount(html)).toBe(441);
    expect(readMinutes(html)).toBe(2);
    expect(readMinutes('')).toBe(1);
  });
});
