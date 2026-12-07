import EmailWritingEditor from './EmailWritingEditor';
import React, { useEffect, useMemo, useState } from 'react';
import { getDb } from '../lib/dbClient';
import { OUTREACH_MAILBOXES, normalizeDrafts, outreachBodyOfFull, outreachFullHtml, outreachHtmlToText, outreachPlaceholders, outreachStepName, outreachSteps, outreachTextToHtml, outreachUniq, renderOutreach } from '../lib/outreachEmail';
import { sendOutreachTest } from '../lib/emailClient';

// The Drafts page of a cold-email dashboard (Maria: Healthcare + Universities; sales@: IT companies, Construction,
// Hospitality). Every list has its own emails (first email, follow-ups 1-4 and, for the new lists, a last "cold" one),
// the mailbox has one footer, and the preview is built by the same code the n8n workflow sends with
// (src/lib/outreachEmail.js), so what is shown here is what goes out. Saved in app_settings 'email_drafts_<mailbox>'.
// The contact the preview and the test email are written for (the name and company can be changed on the page).
// Every {Column Name} in the drafts gets a box on the page; these are the starting values of the usual ones.
const SAMPLE = { 'First Name': 'Priya', 'Full Name': 'Priya Sharma', 'Company Name': 'Sample Organisation' };
const DAY = 86_400_000;

export default function OutreachDrafts({ mailbox }) {
  const box = OUTREACH_MAILBOXES[mailbox];
  const [drafts, setDrafts] = useState(null);
  const [saved, setSaved] = useState('');
  const [list, setList] = useState(box.lists[0].key);
  const [step, setStep] = useState(0);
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
    return () => { off = true; };
  }, [mailbox, box.key]);

  const meta = box.lists.find(l => l.key === list);
  const dirty = drafts && JSON.stringify(drafts) !== saved;
  const current = drafts?.lists[list]?.steps[step];
  const ready = drafts ? outreachSteps(drafts, list).length : 0;
  // the earlier emails of the preview went out 3 working days apart (sample dates)
  const preview = useMemo(() => {
    if (!drafts) return null;
    const sent = Array.from({ length: 6 }, (_, i) => new Date(Date.now() - (step - i) * 3 * DAY).toISOString());
    const contact = { ...sample, Email: test.to || 'contact@example.com' };
    return renderOutreach(drafts, list, step, contact, sent);
  }, [drafts, list, step, test, sample]);
  // the placeholders this email shows: its own, the earlier emails quoted under it, and the footer
  const fields = useMemo(() => {
    if (!drafts) return [];
    const steps = drafts.lists[list].steps.slice(0, step + 1);
    return outreachPlaceholders([...steps.flatMap(st => [st.subject, String(st.html || '').trim() ? st.html : st.body]), drafts.footer.signature]);
  }, [drafts, list, step]);
  const htmlMode = Boolean(current && String(current.html || '').trim());
  // HTML mode holds the whole email: the text as HTML followed by the footer (signature, and on the first email the
  // logo and disclaimer). What is in the box is exactly what is sent; nothing is added to it.
  const setHtmlMode = (on) => setDrafts(d => ({ ...d, lists: { ...d.lists, [list]: { ...d.lists[list], steps: d.lists[list].steps.map((s, i) => (i === step
    ? (on ? { ...s, html: outreachFullHtml(d, i, outreachTextToHtml(s.body) || '<p>Hi {First Name},</p>'), htmlFull: true } : { ...s, html: '', htmlFull: false })
    : s)) } } }));
  // the test is the email exactly as the automation sends it: same sender, subject (with its invisible suffix) and HTML
  const sendTest = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      await sendOutreachTest({ mailbox, to: test.to.trim(), subject: preview.subject + outreachUniq(), html: preview.html });
      setNote(`Sent ${meta.label} · ${outreachStepName(step)} to ${test.to.trim()}, exactly as it goes out.`);
    } catch (e) {
      setError(e.message || 'The test email was not sent');
    } finally { setBusy(false); }
  };

  const stepCount = drafts ? drafts.lists[list].steps.length : 0;
  const setSteps = (fn) => setDrafts(d => ({ ...d, lists: { ...d.lists, [list]: { ...d.lists[list], steps: fn(d.lists[list].steps) } } }));
  const addFollowup = () => { setSteps(steps => [...steps, { subject: '', body: '', html: '' }]); setStep(stepCount); };
  const deleteFollowup = () => {
    if (step === 0) return;
    const later = stepCount - 1 - step;
    const ok = window.confirm(`Delete ${outreachStepName(step)} of ${meta.label}?` + (later ? ` The ${later} follow-up${later === 1 ? '' : 's'} after it move up one place.` : '')
      + ' Contacts already in the sequence carry on with the next follow-up that is still left. Nothing changes until you save.');
    if (!ok) return;
    setSteps(steps => steps.filter((_, i) => i !== step));
    setStep(Math.min(step, stepCount - 2));
  };
  // editing the HTML also rewrites the plain text from it, so the text never falls behind the HTML
  const setStepField = (k) => (e) => {
    const value = e.target.value;
    // the plain text keeps only the email's own words (the footer part is left out, the footer is added to text emails anyway)
    setDrafts(d => ({ ...d, lists: { ...d.lists, [list]: { ...d.lists[list], steps: d.lists[list].steps.map((s, i) => (i === step
      ? { ...s, ...(k === 'html' ? { html: value, htmlFull: true, body: outreachHtmlToText(outreachBodyOfFull(d, i, value)) } : { [k]: value }) }
      : s)) } } }));
  };
  const setFooter = (k) => (e) => setDrafts(d => ({ ...d, footer: { ...d.footer, [k]: e.target.value } }));
  const setPerDay = (e) => setDrafts(d => ({ ...d, lists: { ...d.lists, [list]: { ...d.lists[list], perDay: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) } } }));

  const save = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const value = JSON.stringify(drafts);
      const { error: e } = await getDb().from('app_settings').upsert([{ key: box.key, value, description: 'Cold-email drafts, footer and emails a day per list (dashboard > Drafts)' }], { onConflict: 'key' });
      if (e) throw e;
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
        {box.lists.map(l => <button key={l.key} type="button" className="st-chip" aria-pressed={list === l.key} onClick={() => { setList(l.key); setStep(0); }}>{l.label}<small>{outreachSteps(drafts, l.key).length} of {drafts.lists[l.key].steps.length} ready</small></button>)}
      </div>
      <div className="st-seg" role="tablist" aria-label="Drafts">
        {[['email', 'Emails'], ['footer', 'Footer and sender']].map(([k, label]) => <button key={k} type="button" role="tab" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {note && <p className="st-note" role="status">{note}</p>}
      {error && <p role="alert" className="st-alert">{error}</p>}

      {tab === 'email' && (
        <>
          <div className="st-chips" role="group" aria-label="Email">
            {Array.from({ length: stepCount }, (_, i) => <button key={i} type="button" className="st-chip" aria-pressed={step === i} onClick={() => setStep(i)}>{outreachStepName(i)}{i < ready ? null : <small>empty</small>}</button>)}
            {stepCount < meta.steps && <button type="button" className="st-chip" onClick={addFollowup} title={`Up to ${meta.steps - 1} follow-ups for ${meta.label}`}>+ Add follow-up</button>}
            {step > 0 && <button type="button" className="st-chip" disabled={busy} onClick={deleteFollowup} style={{ color: '#b42318' }}>Delete this follow-up</button>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 16, alignItems: 'start' }}>
            <section className="st-panel">
              <header><h3>{meta.label} · {outreachStepName(step)}</h3><p>{dirty ? 'Changes not saved yet' : 'Saved'} · {step === 0 ? 'sent when a contact is first picked' : `sent on working day ${[3, 6, 9, 12, 15][step - 1]} after the first email if there is no reply`}</p></header>
              <div className="st-body" style={{ display: 'grid', gap: 10, padding: 16 }}>
                <label className="st-label" style={{ display: 'grid', gap: 4 }}>Subject<input className="st-input" value={current.subject} onChange={setStepField('subject')} /></label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={htmlMode} onChange={(e) => { setVisual(false); setHtmlMode(e.target.checked); }} />Write this email in HTML</label>
                <button type="button" className="st-btn" aria-pressed={visual} onClick={() => setVisual(!visual)}>{visual ? 'Close writing tools' : 'Open writing tools'}</button>
                {visual
                  ? <EmailWritingEditor html={htmlMode ? outreachBodyOfFull(drafts, step, current.html).trimEnd() : outreachTextToHtml(current.body)} disabled={busy} onChange={html => {
                    // when the footer could not be told apart, the editor shows the whole email, so none is added
                    const whole = htmlMode && outreachBodyOfFull(drafts, step, current.html) === current.html;
                    setStepField('html')({ target: { value: html && !whole ? outreachFullHtml(drafts, step, html) : html } });
                  }} />
                  : htmlMode
                  ? <label className="st-label" style={{ display: 'grid', gap: 4 }}>Email (HTML)<textarea className="st-input" rows={16} spellCheck={false} style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12 }} value={current.html} onChange={setStepField('html')} /></label>
                  : <label className="st-label" style={{ display: 'grid', gap: 4 }}>Email<textarea className="st-input" rows={16} value={current.body} onChange={setStepField('body')} /></label>}
                <p className="st-hint" style={{ margin: 0 }}>Any column of the list in curly brackets, like {'{First Name}'}, {'{Company Name}'} or {'{Industry}'}, is filled in with that contact's value from that column. {htmlMode ? 'This is the whole email, footer included, and it is sent exactly as it is here. Changes to the mailbox footer later do not change it. Untick to go back to plain text with the mailbox footer.' : 'A blank line starts a new paragraph; lines starting with "- " or "* " become bullet points. The footer is added below.'}</p>
                {step >= ready && step > 0 && <p className="st-hint" style={{ margin: 0 }}>A list sends its emails in order and stops at the first empty one, so fill in {outreachStepName(ready)} first.</p>}
                <label className="st-label" style={{ display: 'grid', gap: 4, maxWidth: 220 }}>First emails a day ({meta.label})<input className="st-input" type="number" min={0} max={1000} value={drafts.lists[list].perDay} onChange={setPerDay} /></label>
                <div className="st-row" style={{ gap: 8 }}>
                  <button type="button" className="st-btn primary" disabled={busy || !dirty} onClick={save}>Save drafts</button>
                  {dirty && <button type="button" className="st-btn" disabled={busy} onClick={() => { setDrafts(JSON.parse(saved)); setStep(0); }}>Undo changes</button>}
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
                : <p className="st-hint" style={{ padding: 16 }}>Nothing is sent from {meta.label} until this email{step ? ' and the ones before it are' : ' is'} written.</p>}
            </section>
          </div>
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
