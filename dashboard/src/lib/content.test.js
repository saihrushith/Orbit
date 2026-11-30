import { describe, expect, it } from 'vitest';
import { activityByDay, addDays, blogChecklist, blogStage, countGroups, driveFileId, inputToPostAt, isItem, newestFirst, platformList, platformsCell, platformsMode, postAtToInput, readMinutes, resultLines, scheduleOf, sheetDateTime, sheetDay, socialStage, wordCount } from './content.js';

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
  it('reads the platforms cell', () => {
    expect(platformList('')).toEqual(['Facebook', 'Instagram', 'LinkedIn']);
    expect(platformList('none')).toEqual([]);
    expect(platformList('facebook, linkedin')).toEqual(['Facebook', 'LinkedIn']);
    expect(platformsCell(['Facebook', 'Instagram', 'LinkedIn'])).toBe('');
    expect(platformsCell([])).toBe('none');
    expect(platformsCell(['LinkedIn', 'Facebook'])).toBe('Facebook, LinkedIn');
  });
  it('reads the dates the automations write', () => {
    expect(sheetDateTime('20/11/2026, 09:22:06 IST')).toEqual({ day: '2026-11-20', time: '09:22' });
    expect(sheetDateTime('20 Nov 2026 07:41')).toEqual({ day: '2026-11-20', time: '07:41' });
    expect(sheetDateTime('5/3/2026')).toEqual({ day: '2026-03-05', time: '' });
    expect(sheetDay('later')).toBe('');
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31');
  });
  it('counts what happened per day', () => {
    const social = [{ Status: 'Review', 'Last updated': '20/11/2026, 09:22:06 IST' }, { Status: 'Posted', 'Last updated': '19/11/2026, 10:00:00 IST', 'Posted at': '19/11/2026, 10:00:00 IST' }];
    const blogs = [{ 'Updated at (IST)': '20 Nov 2026 07:41' }];
    const days = activityByDay(social, blogs, '2026-11-20', 3);
    expect(days).toEqual([{ day: '2026-11-18', n: 0 }, { day: '2026-11-19', n: 2 }, { day: '2026-11-20', n: 2 }]);
  });
  it('finds the time a post is set to go out', () => {
    expect(scheduleOf({ 'Post at (IST)': '21/11/2026 18:30' })).toEqual({ day: '2026-11-21', time: '18:30' });
    expect(scheduleOf({ 'Post at (IST)': '' })).toBeNull();
  });
  it('checks a blog draft against the Orbit blogs', () => {
    const html = '<p>x</p><a href="https://orbitmigrationadvisory.com/book-discovery-call">Book</a>' + '<a href="https://orbitmigrationadvisory.com/189-visa">a</a><a href="https://orbitmigrationadvisory.com/190-visa">b</a><a href="https://orbitmigrationadvisory.com/491-visa">c</a><h2>Conclusion</h2><h2>Frequently Asked Questions (FAQs)</h2>' + 'word '.repeat(1600);
    const list = blogChecklist({ 'Blog (HTML)': html, 'Image link (Google Drive)': 'https://drive.google.com/file/d/1aUwh_Nc9_6Yr-HPHqnorGQSRR25r9w1A/view', Excerpt: 'e'.repeat(120) });
    expect(list.every(c => c.ok)).toBe(true);
    expect(blogChecklist({ 'Blog (HTML)': '<p>short</p>' }).filter(c => !c.ok).length).toBeGreaterThan(4);
  });
  it('checks a graduate article without requiring the former long template', () => {
    const draft = {
      'Blog (HTML)': '<h2>Dates to confirm</h2><ul><li>Check VEVO</li></ul>' + 'word '.repeat(850)
        + '<a href="https://immi.homeaffairs.gov.au/visas/already-have-a-visa/check-visa-details-and-conditions">Home Affairs</a>'
        + '<a href="https://orbitmigrationadvisory.com/temporary-graduate-visa-subclass-485/">Graduate visa guide</a>'
        + '<a href="https://orbitmigrationadvisory.com/subclass-485-visa-free-eligibility-assessment/">Check your visa options</a>',
      Excerpt: 'e'.repeat(120)
    };
    expect(blogChecklist(draft).every(check => check.ok)).toBe(true);
    const withoutOfficialSource = { ...draft, 'Blog (HTML)': draft['Blog (HTML)'].replace('immi.homeaffairs.gov.au', 'example.com') };
    expect(blogChecklist(withoutOfficialSource).find(check => check.label === 'Official source').ok).toBe(false);
    const plainServiceUrl = {
      ...draft,
      'Blog (HTML)': draft['Blog (HTML)'].replace(/<a href="([^"]*temporary-graduate-visa-subclass-485\/)"[^>]*>.*?<\/a>/, '$1')
    };
    expect(blogChecklist(plainServiceUrl).find(check => check.label === 'Orbit service link').ok).toBe(false);
  });
  it('counts words and reading time of a blog', () => {
    const html = '<h2>Title</h2><p>' + 'word '.repeat(440) + '</p><style>p{}</style>';
    expect(wordCount(html)).toBe(441);
    expect(readMinutes(html)).toBe(2);
    expect(readMinutes('')).toBe(1);
  });
});
