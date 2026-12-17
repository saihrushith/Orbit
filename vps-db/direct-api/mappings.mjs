import { DateTime } from 'luxon';
import { RequestError } from './errors.mjs';
import { createHash } from 'node:crypto';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function check(ok, message) {
  if (!ok) throw new RequestError(400, message);
}
export const types = ['Text', 'Trim', 'Email', 'Phone', 'Lowercase', 'Uppercase', 'Date', 'Date and time'];
export const fields = [
  'Full Name',
  'Email',
  'AlternateEmail',
  'PhoneNumber',
  'Region',
  'Position',
  'Status',
  'Qualified Lead',
  'Sales Qualified Lead',
  'Lead Relevancy',
  'Top Priority',
  'Category',
  'Assigned To',
  'Lead Status',
  'New Comments',
  'Latest Comments',
  'Date',
  'Screening Date',
  'Candidate Follow-up Date',
];
export function normalize(value, type, config, reverse = false) {
  const raw = String(value ?? '');
  const v = raw.trim();
  if (!v) return '';
  switch (type) {
    case 'Text':
      return raw;
    case 'Trim':
      return v.replace(/\s+/g, ' ');
    case 'Email':
      check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Invalid email.');
      return v.toLowerCase();
    case 'Phone': {
      const phone = v.replace(/[().\s-]/g, '');
      check(/^\+?\d{6,15}$/.test(phone), 'Invalid phone. Include the country code.');
      return phone;
    }
    case 'Lowercase':
      return v.toLowerCase();
    case 'Uppercase':
      return v.toUpperCase();
    case 'Date':
    case 'Date and time': {
      const time = type !== 'Date';
      const source = config.format + (time ? ' HH:mm' : '');
      const target = 'dd/MM/yyyy' + (time ? ' HH:mm' : '');
      const format = reverse ? target : source;
      const d = DateTime.fromFormat(v, format, { zone: reverse ? 'Asia/Kolkata' : config.zone });
      check(
        d.isValid && d.toFormat(format) === v && (!time || d.getPossibleOffsets().length === 1),
        'Invalid or ambiguous date. Check the format and time zone.',
      );
      return (time ? d.setZone(reverse ? config.zone : 'Asia/Kolkata') : d).toFormat(
        reverse ? source : target,
      );
    }
    default:
      check(false, 'Choose a normalization rule.');
  }
}

export function validate(config, headers, available) {
  const { scope, reference, alias, key, zone, format, maps } = config;
  check(['migration', 'marketing'].includes(scope), 'Choose an ATS workspace.');
  check(
    typeof reference === 'string' &&
      reference.trim() &&
      reference.length <= 100 &&
      /marketing|scania|toyota|^orbit au website$/i.test(reference.trim()) === (scope === 'marketing'),
    'Reference must match the selected ATS workspace.',
  );
  check(typeof alias === 'string' && alias.trim() && alias.length <= 100, 'Enter a source alias.');
  check(
    DateTime.now().setZone(zone).isValid &&
      typeof zone === 'string' &&
      ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy'].includes(format),
    'Check date and timezone.',
  );
  check(headers.includes(key) && key, 'Choose a stable unique key.');
  check(Array.isArray(maps) && maps.length && maps.length <= fields.length, 'Map at least one column.');
  const targets = new Set(),
    columns = new Set();
  for (const m of maps) {
    if (m.parts !== undefined) {
      check(
        m.target === 'New Comments' &&
          available.includes(m.target) &&
          !targets.has(m.target) &&
          !m.write &&
          !m.source &&
          m.fixed === undefined &&
          m.type === 'Text',
        'Combined comments are import only.',
      );
      check(
        Array.isArray(m.parts) &&
          m.parts.length &&
          m.parts.length <= headers.length &&
          m.parts.every(
            (p) =>
              p?.source &&
              headers.includes(p.source) &&
              typeof p.label === 'string' &&
              p.label.trim() &&
              p.label.length <= 200 &&
              !/[\r\n]/.test(p.label),
          ) &&
          new Set(m.parts.map((p) => p.source)).size === m.parts.length,
        'Choose distinct comment columns and a label for each line.',
      );
    } else
      check(
        (Object.hasOwn(m, 'fixed')
          ? typeof m.fixed === 'string' &&
            m.fixed.trim() &&
            m.fixed.length <= 2000 &&
            !m.fixed.trim().startsWith('=') &&
            !m.source &&
            !m.write
          : headers.includes(m.source) && m.source && !columns.has(m.source)) &&
          fields.includes(m.target) &&
          available.includes(m.target) &&
          !targets.has(m.target) &&
          types.includes(m.type),
        'Each source and ATS field may be mapped once.',
      );
    if (m.fallback !== undefined)
      check(
        (m.source || m.parts) &&
          typeof m.fallback === 'string' &&
          m.fallback.length <= 2000 &&
          !m.fallback.trim().startsWith('='),
        'Invalid default text for ' + m.target,
      );
    check(!m.write || m.source !== key, 'The identity column cannot be written back.');
    targets.add(m.target);
    if (m.source) columns.add(m.source);
  }
  check(targets.has('Email') || targets.has('PhoneNumber'), 'Map an email or phone for the lead.');
}

// Match on immutable source keys, never sheet positions. Missing keys do not delete leads.
export function planRows(config, lines, links) {
  const { headers, maps, key } = config;
  const known = new Map(links.map((link) => [link.source_key, link]));
  const seen = new Set(),
    changes = [],
    writes = [],
    examples = [];
  let added = 0,
    updated = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.some((cell) => String(cell ?? '').trim())) continue;
    const row = i + 2;
    const id = String(line[headers.indexOf(key)] ?? '').trim();
    check(id && id.length <= 512 && !seen.has(id), 'Missing or repeated identity at row ' + row);
    seen.add(id);
    const prior = known.get(id);
    check(!prior || prior.current, 'Linked ATS record missing at row ' + row);

    const base = {},
      patch = {};
    for (const m of maps) {
      const col = headers.indexOf(m.source);
      const name = m.target;
      let value;
      try {
        value = m.parts
          ? m.parts
              .flatMap(({ source, label }) => {
                const cell = String(line[headers.indexOf(source)] ?? '')
                  .trim()
                  .replace(/\s+/g, ' ');
                return cell ? [label.trim().replace(/:+$/, '') + ': ' + cell] : [];
              })
              .join('\n')
          : normalize(m.fixed ?? line[col], m.type, config);
      } catch (e) {
        throw new RequestError(400, 'Row ' + row + ', ' + name + '. ' + e.message);
      }
      const current = String(prior?.current?.[name] ?? '');
      // Track blank source cells separately so a later sheet value replaces the default.
      if (!value && m.fallback?.trim() && (!prior || prior.snapshot._defaults?.[name])) {
        try {
          value = normalize(m.fallback, m.type, config);
        } catch (e) {
          throw new RequestError(400, 'Default for ' + name + '. ' + e.message);
        }
        (base._defaults ??= {})[name] = true;
      }
      if (!prior || value !== prior.snapshot[name]) {
        check(
          !prior || current === prior.snapshot[name] || value === current,
          'Both sides changed at row ' + row + ', ' + name + '. Resolve before retrying.',
        );
        if (!prior || current !== value) patch[name] = value;
      } else if (m.write && current !== value) {
        const output = normalize(current, m.type, config, true);
        check(
          normalize(output, m.type, config) === current,
          'ATS value cannot round-trip at row ' + row + ', ' + name,
        );
        writes.push({ row, col, output });
        if (base._defaults) delete base._defaults[name];
        value = current;
      }
      base[name] = value;
    }
    check(base.Email || base.PhoneNumber, 'Missing contact at row ' + row);
    if (!prior) added++;
    else if (Object.keys(patch).length) updated++;
    if (
      !prior ||
      maps.some(
        ({ target }) =>
          base[target] !== prior.snapshot[target] ||
          base._defaults?.[target] !== prior.snapshot._defaults?.[target],
      )
    )
      changes.push({ id, patch, base, prior });
    if (examples.length < 5)
      examples.push(Object.fromEntries(maps.map(({ target }) => [target, base[target]])));
  }
  check(
    [...known.keys()].every((id) => seen.has(id)),
    'Linked keys disappeared. Restore missing keys or rows before syncing. No ATS record was deleted.',
  );
  return { changes, writes, examples, added, updated, count: seen.size };
}
