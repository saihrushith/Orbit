// Postgres text cannot hold NUL characters.
const noNul = value => typeof value === 'string' ? value.replaceAll('\u0000', '') : value;

export function normalizeIncoming(messages, ownAddress, now = new Date()) {
  // Runs once for ALL incoming mails (a poll can return several). Handles IMAP "simple" format and Microsoft Graph format.

  const EMAIL_RE = /<([^>]+)>|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i;
  const asText = (v) => {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(asText).join(' ');
    return typeof v.text === 'string' ? v.text : '';
  };
  const pickAddress = (m) => {
    const f = m.from;
    let a = '';
    if (f && f.emailAddress && f.emailAddress.address) a = f.emailAddress.address;                    // Graph
    else if (f && Array.isArray(f.value) && f.value[0] && f.value[0].address) a = f.value[0].address;  // IMAP simple
    else if (f && typeof f === 'object' && typeof f.address === 'string') a = f.address;
    else {
      const mt = asText(f).match(EMAIL_RE);                                                            // "Name <a@b.com>"
      if (mt) a = mt[1] || mt[2];
      else if (m.sender && m.sender.emailAddress) a = m.sender.emailAddress.address || '';
    }
    return String(a || '').trim().toLowerCase();
  };
  const stripHtml = (h) => String(h || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  // Same text, but a mail's own line breaks and paragraphs are kept (for showing it in the dashboard).
  const stripHtmlLines = (h) => String(h || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6]|\/table)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const tidyLines = (s) => String(s).replace(/\r\n?/g, '\n').replace(/[ \t\f\v ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const msgIds = (v) => (asText(v).match(/<[^>]+>/g) || []).map(s => s.replace(/[<>]/g, '').trim().toLowerCase());
  const out = [];
  for (const m of messages) {
    const senderEmail = pickAddress(m);
    if (!senderEmail || senderEmail === ownAddress) continue;
    const subject = String(m.subject || '');
    const rawText = String(m.text || m.textPlain || m.bodyPreview || (m.body && m.body.content) || stripHtml(m.html || m.textHtml));
    const bodyText = rawText.replace(/\s+/g, ' ').trim().slice(0, 5000);
    const bodyTextFull = tidyLines(m.text || m.textPlain || m.bodyPreview || (m.body && m.body.content) || stripHtmlLines(m.html || m.textHtml)).slice(0, 20000);
    const htmlRaw = String(m.html || m.textHtml || (m.body && /html/i.test(String(m.body.contentType || '')) ? m.body.content : '') || '');
    const bodyHtml = htmlRaw.length > 0 && htmlRaw.length <= 150000 ? htmlRaw : '';
    const hdr = (k) => { const h = Object.assign({}, m.metadata || {}, m.headers || {}); return String(h[k] || h[k.toLowerCase()] || ''); };
    const local = senderEmail.split('@')[0];
    const hasBounceSubject = /(undeliverable|undelivered|not delivered|delivery status notification|delivery has failed|delivery failure|mail delivery failed|mail delivery subsystem|returned mail|failure notice|message blocked|couldn.t be delivered)/i.test(subject);
    const isBounce = /^(mailer-daemon|postmaster|microsoftexchange[0-9a-f]*)$/.test(local)
      || hasBounceSubject
      || (/multipart\/report/i.test(hdr('content-type')) && /delivery-status/i.test(hdr('content-type')))
      || (/^(no-?reply|mail-?delivery)/.test(local) && /(550 5\.\d\.\d|address not found|recipient address rejected|user unknown|mailbox (unavailable|not found)|wasn.t delivered)/i.test(bodyText));
    const isAutoReply = !isBounce && (
      /\b(automatic reply|auto[- ]?reply|autoreply|out of office|out-of-office|ooo|away from (the )?office|on (annual )?leave)\b/i.test(subject)
      || /auto-(replied|generated|notified)/i.test(hdr('auto-submitted'))
      || hdr('x-autoreply') !== '' || hdr('x-autorespond') !== ''
      || /auto_reply/i.test(hdr('precedence'))
      || /^(i am|i.m|we are|we.re) (currently )?(out of (the )?office|away|on (annual )?leave)/i.test(bodyText));
    let received = new Date(m.date || m.receivedDateTime || now.getTime());
    if (isNaN(received.getTime())) received = now;
    const rawId = String(m.messageId || hdr('message-id') || '').replace(/[<>\s]/g, '').toLowerCase();
    const receivedIso = received.toISOString();
    // msgKey identifies this mail everywhere it is saved (the unique key in email_messages), even if the server sent no Message-ID
    const msgKey = (rawId || ('mail|' + senderEmail + '|' + receivedIso + '|' + subject.slice(0, 80))).slice(0, 250);
    const fromText = typeof m.from === 'string' ? m.from : '';
    const fromName = String((m.from && Array.isArray(m.from.value) && m.from.value[0] && m.from.value[0].name) || fromText.replace(/<[^>]*>/g, '').replace(/["']/g, '').trim() || '').trim();
    out.push({
      senderEmail, senderName: fromName, msgKey, subject, bodyText, bodyTextFull, bodyHtml,
      receivedAt: received.toISOString(),
      refIds: [...new Set([...msgIds(m.inReplyTo || hdr('in-reply-to')), ...msgIds(m.references || hdr('references'))])],
      isBounce, isAutoReply
    });
  }
  return out.map(mail => Object.fromEntries(Object.entries(mail).map(([key, value]) => [key, noNul(value)])));
}

export function matchReplies(contacts, mails, now = new Date()) {
  // Runs once for ALL mails of this poll. Only touches the columns this workflow owns.
  // Priority per row: bounce > opt-out > human reply > auto-reply

  const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
  const has = (v) => String(v == null ? '' : v).trim() !== '';
  const cleanId = (v) => norm(v).replace(/[<>]/g, '');
  const rows = []; const seen = new Set();
  for (const r of contacts) {
    const key = r._table + ':' + r.row_number;   // the same id can be in two lists
    if (r.row_number == null || !has(r.Email) || seen.has(key)) continue;
    seen.add(key); rows.push(r);
  }
  const sentTime = (r) => { const t = new Date(r['Main Sent Date']).getTime(); return isNaN(t) ? 0 : t; };
  const contacted = rows.filter(r => has(r['Main Sent Date']));
  // A finished sequence can still bounce, answer or opt out.
  const open = (r) => ['not responded', 'completed'].includes(norm(r.Status));
  const updates = new Map();   // row_number -> update (one write per row)
  const RANK = { auto: 1, reply: 2, optout: 3, bounce: 4 };
  const nowIso = now.toISOString();
  const put = (row, u) => {
    const key = row._table + ':' + row.row_number;
    const prev = updates.get(key);
    if (prev && RANK[prev.kind] >= RANK[u.kind]) return;
    updates.set(key, { row_number: row.row_number, _table: row._table, Email: row.Email, ...u });
  };
  const OPTOUT_SUBJ = /\b(remove|unsubscribe)\b/i;
  const OPTOUT_BODY = /^\s*(please\s+)?(remove|unsubscribe|stop)\b/i;
  // keep only the new text of a reply (drop the quoted thread underneath)
  const freshText = (t) => String(t || '').split(/\s(?:On .{5,120}? wrote:|From:\s|-{3,}\s*Original Message|_{10,})/i)[0].trim().slice(0, 1500);

  for (const m of mails) {
    // 1) Bounce (delivery failure) -> stop emailing that address
    if (m.isBounce) {
      const hay = norm(m.subject + ' ' + m.bodyText);
      for (const r of contacted) {
        if (!open(r)) continue;
        if (!hay.includes(norm(r.Email))) continue;
        put(r, { kind: 'bounce', msgKey: m.msgKey, receivedAt: m.receivedAt, Status: 'Bounced', 'Reply Type': 'Bounced', 'Bounce Date': nowIso,
                 'Reply Snippet': 'Bounced - delivery failure notice received' });
      }
      continue;
    }
    const received = new Date(m.receivedAt).getTime();
    const fresh = freshText(m.bodyText);
    const ids = new Set(m.refIds || []);
    const byThread = (r) => (cleanId(r['Original Message ID']) || cleanId(r['Last Message ID']))
        && (ids.has(cleanId(r['Original Message ID'])) || ids.has(cleanId(r['Last Message ID'])));
    const newest = (arr) => arr.sort((a, b) => sentTime(b) - sentTime(a))[0];

    // 2) Automatic reply (out-of-office etc.) -> record it, but DO NOT change Status (sequence keeps going)
    if (m.isAutoReply) {
      const okAuto = (r) => open(r) && (isNaN(received) || received >= sentTime(r) - 5 * 60000);
      let row = newest(contacted.filter(r => okAuto(r) && byThread(r)));
      if (!row) row = newest(contacted.filter(r => okAuto(r) && norm(r.Email) === m.senderEmail));
      if (row) put(row, { kind: 'auto', msgKey: m.msgKey, receivedAt: m.receivedAt, 'Reply Type': 'Auto Reply', 'Auto Reply Date': nowIso, 'Reply Snippet': fresh.slice(0, 300) });
      continue;
    }

    // 3) Real reply (or opt-out)
    const optOut = OPTOUT_SUBJ.test(m.subject) || OPTOUT_BODY.test(m.bodyText);
    const eligible = (r) => {
      const st = norm(r.Status);
      if (!(open(r) || (st === 'responded' && optOut))) return false;   // already handled (a later REMOVE can still upgrade to Do Not Contact)
      return isNaN(received) || received >= sentTime(r) - 5 * 60000;
    };
    let row = newest(contacted.filter(r => eligible(r) && byThread(r)));
    if (!row) row = newest(contacted.filter(r => norm(r.Email) === m.senderEmail && eligible(r)));
    if (!row) continue;
    if (optOut) {
      put(row, { kind: 'optout', msgKey: m.msgKey, receivedAt: m.receivedAt, Status: 'Do Not Contact', 'Reply Type': 'Opt-out', 'Responded Date': nowIso,
                 'Reply Snippet': fresh.slice(0, 300), 'Lead Class': 'Cold', 'Lead Reason': 'Asked to be removed / unsubscribe' });
    } else {
      put(row, { kind: 'reply', msgKey: m.msgKey, receivedAt: m.receivedAt, Status: 'Responded', 'Reply Type': 'Human Reply', 'Responded Date': nowIso,
                 'Reply Snippet': fresh.slice(0, 300), replySubject: m.subject, replyText: fresh });
    }
  }
  return [...updates.values()];
}

export function parseLeadClass(j) {
  // Merge the AI answer back onto the row update. Falls back to Warm (flagged) if the AI call or JSON parse fails.

  let txt = j?.output?.[0]?.content?.[0]?.text ?? j?.text ?? j?.message?.content ?? j?.choices?.[0]?.message?.content ?? '';
  if (typeof txt !== 'string') txt = JSON.stringify(txt);
  let cls = 'Warm', reason = 'AI classification failed - review manually';
  try {
    const p = JSON.parse(txt.match(/\{[\s\S]*\}/)[0]);
    const c = String(p.class || p.classification || '').trim().toLowerCase();
    if (['hot', 'warm', 'cold'].includes(c)) { cls = c[0].toUpperCase() + c.slice(1); reason = String(p.reason || '').slice(0, 300); }
  } catch (e) {}
  return { 'Lead Class': cls, 'Lead Reason': reason, needsReview: reason === 'AI classification failed - review manually' };
}
