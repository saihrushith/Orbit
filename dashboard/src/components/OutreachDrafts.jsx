import EmailWritingEditor from './EmailWritingEditor';
import React, { useEffect, useMemo, useState } from 'react';
import { getDb } from '../lib/dbClient';
import SectorForm from './SectorForm';
import VersionResults from './VersionResults';
import { DEFAULT_PER_DAY, OUTREACH_MAILBOXES, activeVersions, nextVersionLetter, normalizeDrafts, outreachBodyOfFull, outreachFullHtml, outreachHtmlToText, outreachLists, outreachPlaceholders, outreachSectorKey, outreachStepName, outreachSteps, outreachTextToHtml, outreachUniq, outreachVersionStep, renderOutreach } from '../lib/outreachEmail';
import { automationKey, outreachSchedule, outreachScheduleDefaults } from '../lib/outreachAutomation';
import { sendOutreachTest } from '../lib/emailClient';
import { appendAtsRows } from '../lib/atsClient';

// The Drafts page of a cold-email dashboard. Sectors are added and removed here; each has its own emails, follow-up
// gaps and draft versions (A, B...). The mailbox has one footer, and the preview is built by the same code the sender
// uses (src/lib/outreachEmail.js). Saved in app_settings 'email_drafts_<mailbox>'; saving creates any new table or column.
// The contact the preview and the test email are written for (the name and company can be changed on the page).
// Every {Column Name} in the drafts gets a box on the page; these are the starting values of the usual ones.
const SAMPLE = { 'First Name': 'Priya', 'Full Name': 'Priya Sharma', 'Company Name': 'Sample Organisation' };
const DAY = 86_400_000;
const BLANK = { subject: '', body: '', html: '', htmlFull: false };
const NEW_SECTOR_EMAILS = 4;

export default function OutreachDrafts({ mailbox }) {
  const box = OUTREACH_MAILBOXES[mailbox];
  const [drafts, setDrafts] = useState(null);
  const [saved, setSaved] = useState('');
  const [list, setList] = useState(box.lists[0].key);
  const [step, setStep] = useState(0);
  const [version, setVersion] = useState('A');
  const [adding, setAdding] = useState(false);
  const [defaultGaps, setDefaultGaps] = useState(() => outreachScheduleDefaults(mailbox).gaps);
  const [tab, setTab] = useState('email');
  const [visual, setVisual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [test, setTest] = useState({ to: '' });
  const [sample, setSample] = useState(SAMPLE);   // placeholder name -> value used in the preview and the test

  useEffect(() => {
    let off = false;
    getDb().from('app_settings').select('value').eq('key', box.key).maybeSingle()
      .then(({ data, error: e }) => {
        if (off) return;
        if (e) throw e;
        let value = null;
        try { value = data?.value ? JSON.parse(data.value) : null; } catch { value = null; }
        const d = normalizeDrafts(mailbox, value);
        setDrafts(d);
        setSaved(JSON.stringify(d));
      })
      .catch(e => { if (!off) setError(e.message || 'Could not load the drafts'); });
    // gaps of follow-ups saved without their own come from the mailbox's automation settings
    getDb().from('app_settings').select('value').eq('key', automationKey(mailbox)).maybeSingle()
      .then(({ data }) => { if (!off && data?.value) setDefaultGaps(outreachSchedule(mailbox, JSON.parse(data.value)).gaps); })
      .catch(() => { /* the standard gaps are shown */ });
    return () => { off = true; };
  }, [mailbox, box.key]);

  const lists = drafts ? outreachLists(mailbox, drafts) : [];
  const visible = lists.filter(l => !l.archived);
  const removed = lists.filter(l => l.archived);
  const meta = visible.find(l => l.key === list) ?? visible[0];
  const key = meta?.key;
  const cfg = drafts?.lists[key];
  const versions = cfg?.versions ?? ['A'];
  const letter = versions.includes(version) ? version : 'A';
  const stepCount = cfg?.steps.length ?? 0;
  const at = Math.min(step, Math.max(0, stepCount - 1));
  const stepObj = cfg?.steps[at];
  const current = letter === 'A' ? stepObj : stepObj?.alt?.[letter] ?? BLANK;
  const dirty = drafts && JSON.stringify(drafts) !== saved;
  const ready = drafts && key ? outreachSteps(drafts, key).length : 0;
  const savedVersions = saved ? JSON.parse(saved).lists[key]?.versions ?? ['A'] : ['A'];
  // the earlier emails of the preview went out 3 working days apart (sample dates)
  const preview = useMemo(() => {
    if (!drafts || !key) return null;
    const sent = Array.from({ length: at }, (_, i) => new Date(Date.now() - (at - i) * 3 * DAY).toISOString());
    const contact = { ...sample, Email: test.to || 'contact@example.com' };
    return renderOutreach(drafts, key, at, contact, sent, letter);
  }, [drafts, key, at, letter, test, sample]);
  // the placeholders this email shows: its own, the earlier emails quoted under it, and the footer
  const fields = useMemo(() => {
    if (!drafts || !key) return [];
    const steps = drafts.lists[key].steps.slice(0, at + 1).map(s => outreachVersionStep(s, letter));
    return outreachPlaceholders([...steps.flatMap(st => [st.subject, String(st.html || '').trim() ? st.html : st.body]), drafts.footer.signature]);
  }, [drafts, key, at, letter]);
  // a sector's columns are known, so a placeholder that matches none of them would go out blank
  const unknown = useMemo(() => {
    if (!meta?.custom || !cfg) return [];
    const columns = (cfg.columns ?? []).map(c => c.toLowerCase());
    // {First Name} and {Full Name} can come from each other
    const known = ['email', ...columns, ...(columns.some(c => c === 'first name' || c === 'full name') ? ['first name', 'full name'] : [])];
    const emails = cfg.steps.flatMap(s => [s, ...Object.values(s.alt ?? {})]);
    return outreachPlaceholders([...emails.flatMap(e => [e.subject, String(e.html || '').trim() ? e.html : e.body]), drafts.footer.signature])
      .filter(name => !known.includes(name.toLowerCase()));
  }, [meta?.custom, cfg, drafts]);

  const updateList = (fn) => setDrafts(d => ({ ...d, lists: { ...d.lists, [key]: fn(d.lists[key], d) } }));
  const setSteps = (fn) => updateList(l => ({ ...l, steps: fn(l.steps) }));
  // the email being edited: version A's, or the open version's own copy of it
  const updateCurrent = (fn) => updateList((l, d) => ({ ...l, steps: l.steps.map((s, i) => {
    if (i !== at) return s;
    return letter === 'A' ? fn(s, d) : { ...s, alt: { ...s.alt, [letter]: fn(s.alt?.[letter] ?? BLANK, d) } };
  }) }));
  const htmlMode = Boolean(current && String(current.html || '').trim());
  // HTML mode holds the whole email: the text as HTML followed by the footer (signature, and on the first email the
  // logo and disclaimer). What is in the box is exactly what is sent; nothing is added to it.
  const setHtmlMode = (on) => updateCurrent((s, d) => (on
    ? { ...s, html: outreachFullHtml(d, at, outreachTextToHtml(s.body) || '<p>Hi {First Name},</p>'), htmlFull: true }
    : { ...s, html: '', htmlFull: false }));
  // editing the HTML also rewrites the plain text from it, so the text never falls behind the HTML. The plain text
  // keeps only the email's own words (the footer is added to text emails anyway).
  const setStepField = (k) => (e) => {
    const value = e.target.value;
    updateCurrent((s, d) => ({ ...s, ...(k === 'html' ? { html: value, htmlFull: true, body: outreachHtmlToText(outreachBodyOfFull(d, at, value)) } : { [k]: value }) }));
  };
  const copyFromA = () => updateCurrent(() => ({ subject: stepObj.subject, body: stepObj.body, html: stepObj.html || '', htmlFull: Boolean(stepObj.htmlFull) }));
  const gap = stepObj?.gap ?? defaultGaps[at - 1] ?? 3;
  const setGap = (e) => {
    const days = Math.min(90, Math.max(0, Math.round(Number(e.target.value) || 0)));
    setSteps(steps => steps.map((s, i) => (i === at ? { ...s, gap: days || undefined } : s)));
  };

  // the test is the email exactly as the automation sends it: same sender, subject (with its invisible suffix) and HTML
  const sendTest = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      await sendOutreachTest({ mailbox, to: test.to.trim(), subject: preview.subject + outreachUniq(), html: preview.html });
      setNote(`Sent ${meta.label} · ${outreachStepName(at)}${versions.length > 1 ? `, version ${letter},` : ''} to ${test.to.trim()}, exactly as it goes out.`);
    } catch (e) {
      setError(e.message || 'The test email was not sent');
    } finally { setBusy(false); }
  };

  const addFollowup = () => { setSteps(steps => [...steps, { subject: '', body: '', html: '' }]); setStep(stepCount); };
  const deleteFollowup = () => {
    if (at === 0) return;
    const later = stepCount - 1 - at;
    const ok = window.confirm(`Delete ${outreachStepName(at)} of ${meta.label}?` + (later ? ` The ${later} follow-up${later === 1 ? '' : 's'} after it move up one place.` : '')
      + ' Contacts already in the sequence carry on with the next follow-up that is still left. Nothing changes until you save.');
    if (!ok) return;
    setSteps(steps => steps.filter((_, i) => i !== at));
    setStep(Math.min(at, stepCount - 2));
  };
  const addVersion = () => {
    const next = nextVersionLetter(versions);
    updateList(l => ({ ...l, versions: [...versions, next], off: l.off ?? [] }));
    setVersion(next);
  };
  // only a version that was never saved can be taken away; a saved letter may be on contacts already
  const dropVersion = () => {
    updateList(l => {
      const left = versions.filter(v => v !== letter);
      const steps = l.steps.map(s => {
        if (!s.alt?.[letter]) return s;
        const { [letter]: gone, ...alt } = s.alt;
        return { ...s, alt };
      });
      const { versions: all, off, ...rest } = l;
      return left.length > 1 ? { ...rest, steps, versions: left, off: (off ?? []).filter(v => v !== letter) } : { ...rest, steps };
    });
    setVersion('A');
  };
  const setVersionOn = (on) => updateList(l => ({ ...l, off: on ? (l.off ?? []).filter(v => v !== letter) : [...(l.off ?? []), letter] }));
  // Removing and restoring save at once; other unsaved edits stay unsaved.
  const setArchived = async (target, archived) => {
    const flag = (d) => {
      const { archived: was, ...rest } = d.lists[target];
      return { ...d, lists: { ...d.lists, [target]: archived ? { ...rest, archived: true } : rest } };
    };
    const { label } = lists.find(l => l.key === target);
    setBusy(true); setError(''); setNote('');
    try {
      const value = JSON.stringify(flag(JSON.parse(saved)));
      await write(value);
      setSaved(value);
      setDrafts(flag);
      setStep(0);
      setNote(archived ? `${label} is removed. Nothing more is sent from it.` : `${label} is restored.`);
    } catch (e) {
      setError(e.message || `${label} was not ${archived ? 'removed' : 'restored'}`);
    } finally { setBusy(false); }
  };
  const removeSector = () => {
    if (!window.confirm(`Remove ${meta.label}? Nothing more is sent from it. Its contacts and history are kept, and you can restore it. This is saved right away.`)) return;
    setArchived(key, true);
  };
  const openList = (next) => { setList(next); setStep(0); setVersion('A'); };

  const write = async (value) => {
    const { error: e } = await getDb().from('app_settings').upsert([{ key: box.key, value, description: 'Cold-email sectors, drafts, footer and emails a day (dashboard > Drafts)' }], { onConflict: 'key' });
    if (e) throw new Error(e.message || 'Could not save the drafts');
  };
  // Saves the new sector at once (that creates its table), then adds the contacts. Unsaved edits stay unsaved.
  const createSector = async (name, contacts) => {
    setBusy(true); setError(''); setNote('');
    let created = false;
    try {
      const base = JSON.parse(saved);
      const sector = outreachSectorKey(mailbox, name, Object.keys(drafts.lists));
      const entry = { perDay: DEFAULT_PER_DAY, steps: Array.from({ length: NEW_SECTOR_EMAILS }, () => ({ ...BLANK })), label: name, columns: contacts.columns, colMap: contacts.colMap };
      base.lists[sector] = entry;
      const value = JSON.stringify(base);
      await write(value);
      created = true;
      setSaved(value);
      setDrafts(d => ({ ...d, lists: { ...d.lists, [sector]: entry } }));
      setAdding(false);
      openList(sector);
      await appendAtsRows(`el_${sector}`, contacts.rows);
      setNote(`${name} is created with ${contacts.rows.length} contacts. Write its emails and save; nothing is sent before that.`);
    } catch (e) {
      setError(created ? `${name} is created, but its contacts were not all added (${e.message}). Add them under Contact lists with Add rows.` : e.message || 'The sector was not created');
    } finally { setBusy(false); }
  };
  const setFooter = (k) => (e) => setDrafts(d => ({ ...d, footer: { ...d.footer, [k]: e.target.value } }));
  const setPerDay = (e) => updateList(l => ({ ...l, perDay: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) }));

  const save = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const value = JSON.stringify(drafts);
      await write(value);
      setSaved(value);
      setNote('Saved. The next run sends these emails.');
    } catch (e) {
      setError(e.message || 'Could not save the drafts');
    } finally { setBusy(false); }
  };

  if (error && !drafts) return <p role="alert" className="st-alert">{error}</p>;
  if (!drafts) return <p className="st-hint">Loading the drafts…</p>;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="st-chips" role="group" aria-label="List">
        {visible.map(l => <button key={l.key} type="button" className="st-chip" aria-pressed={key === l.key} onClick={() => openList(l.key)}>{l.label}<small>{outreachSteps(drafts, l.key).length} of {drafts.lists[l.key].steps.length} ready</small></button>)}
        <button type="button" className="st-chip" aria-pressed={adding} onClick={() => setAdding(!adding)}>+ Add sector</button>
      </div>
      {removed.length > 0 && (
        <p className="st-hint" style={{ margin: 0 }}>Removed (not sending): {removed.map(l => <button key={l.key} type="button" className="st-btn" style={{ marginRight: 6 }} disabled={busy} onClick={() => setArchived(l.key, false)}>Restore {l.label}</button>)}</p>
      )}
      {adding && <SectorForm busy={busy} onCreate={createSector} onCancel={() => setAdding(false)} />}
      <div className="st-seg" role="tablist" aria-label="Drafts">
        {[['email', 'Emails'], ['footer', 'Footer and sender']].map(([k, label]) => <button key={k} type="button" role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {note && <p className="st-note" role="status">{note}</p>}
      {error && <p role="alert" className="st-alert">{error}</p>}

      {tab === 'email' && !meta && <p className="st-hint">Every sector is removed. Restore one or add a new one.</p>}
      {tab === 'email' && meta && (
        <>
          <div className="st-chips" role="group" aria-label="Email">
            {Array.from({ length: stepCount }, (_, i) => <button key={i} type="button" className="st-chip" aria-pressed={at === i} onClick={() => setStep(i)}>{outreachStepName(i)}{i < ready ? null : <small>empty</small>}</button>)}
            {stepCount < meta.steps && <button type="button" className="st-chip" onClick={addFollowup} title={`Up to ${meta.steps - 1} follow-ups for ${meta.label}`}>+ Add follow-up</button>}
            {at > 0 && <button type="button" className="st-chip" disabled={busy} onClick={deleteFollowup} style={{ color: '#b42318' }}>Delete this follow-up</button>}
          </div>
          <div className="st-chips" role="group" aria-label="Version">
            {versions.length > 1 && versions.map(v => <button key={v} type="button" className="st-chip" aria-pressed={letter === v} onClick={() => setVersion(v)}>Version {v}{activeVersions(cfg).includes(v) ? null : <small>off</small>}</button>)}
            {versions.length < 26 && <button type="button" className="st-chip" onClick={addVersion} title="Test another subject or wording">+ Add version {nextVersionLetter(versions)}</button>}
          </div>
          {versions.length > 1 && (
            <div className="st-row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={!(cfg.off ?? []).includes(letter)} disabled={!(cfg.off ?? []).includes(letter) && activeVersions(cfg).length < 2} onChange={e => setVersionOn(e.target.checked)} />
                Give version {letter} to new contacts
              </label>
              {letter !== 'A' && <button type="button" className="st-btn" onClick={copyFromA}>Copy version A's email here</button>}
              {!savedVersions.includes(letter) && letter !== 'A' && <button type="button" className="st-btn" onClick={dropVersion}>Remove version {letter}</button>}
              <span className="st-hint">Each new contact gets one switched-on version at random and keeps it for every follow-up.</span>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16, alignItems: 'start' }}>
            <section className="st-panel">
              <header><h3>{meta.label} · {outreachStepName(at)}{versions.length > 1 ? ` · version ${letter}` : ''}</h3><p>{dirty ? 'Changes not saved yet' : 'Saved'} · {at === 0 ? 'sent when a contact is first picked' : `sent ${gap} working day${gap === 1 ? '' : 's'} after ${outreachStepName(at - 1).toLowerCase()} if there is no reply`}</p></header>
              <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
                {at > 0 && <label className="st-label" style={{ display: 'grid', gap: 4, maxWidth: 320 }}>Working days after the previous email<input className="st-input" type="number" min={1} max={90} value={stepObj.gap ?? gap} onChange={setGap} /></label>}
                <label className="st-label" style={{ display: 'grid', gap: 4 }}>Subject<input className="st-input" value={current.subject} onChange={setStepField('subject')} placeholder={letter === 'A' ? '' : 'Same as version A'} /></label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={htmlMode} onChange={(e) => { setVisual(false); setHtmlMode(e.target.checked); }} />Write this email in HTML</label>
                <button type="button" className="st-btn" aria-pressed={visual} onClick={() => setVisual(!visual)}>{visual ? 'Close writing tools' : 'Open writing tools'}</button>
                {visual
                  ? <EmailWritingEditor key={`${key}:${at}:${letter}`} html={htmlMode ? outreachBodyOfFull(drafts, at, current.html).trimEnd() : outreachTextToHtml(current.body)} disabled={busy} onChange={html => {
                    // when the footer could not be told apart, the editor shows the whole email, so none is added
                    const whole = htmlMode && outreachBodyOfFull(drafts, at, current.html) === current.html;
                    setStepField('html')({ target: { value: html && !whole ? outreachFullHtml(drafts, at, html) : html } });
                  }} />
                  : htmlMode
                  ? <label className="st-label" style={{ display: 'grid', gap: 4 }}>Email (HTML)<textarea className="st-input" rows={16} spellCheck={false} style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 }} value={current.html} onChange={setStepField('html')} /></label>
                  : <label className="st-label" style={{ display: 'grid', gap: 4 }}>Email<textarea className="st-input" rows={16} value={current.body} onChange={setStepField('body')} placeholder={letter === 'A' ? '' : 'Leave empty to send version A\'s text'} /></label>}
                <p className="st-hint" style={{ margin: 0 }}>Any column of the list in curly brackets, like {'{First Name}'}, {'{Company Name}'} or {'{Industry}'}, is filled in with that contact's value from that column. {htmlMode ? 'This is the whole email, footer included, and it is sent exactly as it is here. Changes to the mailbox footer later do not change it. Untick to go back to plain text with the mailbox footer.' : 'A blank line starts a new paragraph; lines starting with "- " or "* " become bullet points. The footer is added below.'}</p>
                {unknown.length > 0 && <p role="alert" className="st-alert" style={{ margin: 0 }}>{unknown.map(n => `{${n}}`).join(', ')} {unknown.length === 1 ? 'is not a column' : 'are not columns'} of {meta.label}, so {unknown.length === 1 ? 'it' : 'they'} would be blank.</p>}
                {at >= ready && at > 0 && <p className="st-hint" style={{ margin: 0 }}>A list sends its emails in order and stops at the first empty one, so fill in {outreachStepName(ready)} first.</p>}
                <label className="st-label" style={{ display: 'grid', gap: 4, maxWidth: 220 }}>First emails a day ({meta.label})<input className="st-input" type="number" min={0} max={1000} value={cfg.perDay} onChange={setPerDay} /></label>
                <div className="st-row" style={{ gap: 8 }}>
                  <button type="button" className="st-btn primary" disabled={busy || !dirty} onClick={save}>Save drafts</button>
                  {dirty && <button type="button" className="st-btn" disabled={busy} onClick={() => { setDrafts(JSON.parse(saved)); setStep(0); }}>Undo changes</button>}
                  <button type="button" className="st-btn" disabled={busy} onClick={removeSector} style={{ marginLeft: 'auto', color: '#b42318' }}>Remove sector</button>
                </div>
              </div>
            </section>
            <section className="st-panel">
              <header><h3>Preview</h3><p>{preview ? `Subject: ${preview.subject}` : 'Write the subject and the email to see it'} · sample contact</p></header>
              {preview && (
                <div className="st-row" style={{ gap: 8, flexWrap: 'wrap', padding: '12px 16px', borderBottom: '1px solid var(--st-line)' }}>
                  <input className="st-input" style={{ width: 220 }} type="email" value={test.to} onChange={(e) => setTest(t => ({ ...t, to: e.target.value }))} placeholder="Test email address" aria-label="Test email address" />
                  <button type="button" className="st-btn" disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(test.to.trim())} onClick={sendTest}>Send test</button>
                  {fields.length > 0 && (
                    <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 8 }}>
                      {fields.map(name => (
                        <label key={name} className="st-label" style={{ display: 'grid', gap: 2, fontSize: 12 }}>{'{' + name + '}'}
                          <input className="st-input" value={sample[name] ?? ''} onChange={(e) => setSample(v => ({ ...v, [name]: e.target.value }))} placeholder="this contact's value" aria-label={`Sample value for ${name}`} />
                        </label>
                      ))}
                    </div>
                  )}
                  <span className="st-hint" style={{ flexBasis: '100%' }}>The boxes are a sample contact for the preview and the test; real emails use each contact's own columns. Sends this email exactly as it goes out, from {mailbox === 'sales' ? 'sales@orbitmigrationadvisory.com' : 'maria@orbitmigrationadvisory.com'}. Unsaved changes are included.</span>
                </div>
              )}
              {preview
                ? <iframe title="Email preview" srcDoc={preview.html} sandbox="" style={{ width: '100%', height: 900, border: 0, background: '#ffffff' }} />
                : <p className="st-hint" style={{ padding: 16 }}>Nothing is sent from {meta.label} until this email{at ? ' and the ones before it are' : ' is'} written.</p>}
            </section>
          </div>
          {savedVersions.length > 1 && <VersionResults mailbox={mailbox} list={meta} />}
        </>
      )}

      {tab === 'footer' && (
        <section className="st-panel" style={{ maxWidth: 760 }}>
          <header><h3>Footer and sender</h3><p>The same for every list of this mailbox. The signature closes every email; the logo and the disclaimer go under the first email.</p></header>
          <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
            <label className="st-label" style={{ display: 'grid', gap: 4 }}>Sender name (shown in the earlier emails quoted under a follow-up)<input className="st-input" value={drafts.sender} onChange={(e) => setDrafts(d => ({ ...d, sender: e.target.value }))} /></label>
            <label className="st-label" style={{ display: 'grid', gap: 4 }}>Signature<textarea className="st-input" rows={4} value={drafts.footer.signature} onChange={setFooter('signature')} /></label>
            <label className="st-label" style={{ display: 'grid', gap: 4 }}>Logo (image address)<input className="st-input" value={drafts.footer.logo} onChange={setFooter('logo')} /></label>
            <label className="st-label" style={{ display: 'grid', gap: 4 }}>Disclaimer<textarea className="st-input" rows={4} value={drafts.footer.disclaimer} onChange={setFooter('disclaimer')} /></label>
            <div className="st-row" style={{ gap: 8 }}>
              <button type="button" className="st-btn primary" disabled={busy || !dirty} onClick={save}>Save drafts</button>
              {dirty && <button type="button" className="st-btn" disabled={busy} onClick={() => { setDrafts(JSON.parse(saved)); setStep(0); }}>Undo changes</button>}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
