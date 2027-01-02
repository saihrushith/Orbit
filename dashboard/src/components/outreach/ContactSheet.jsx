import React, { lazy, Suspense, useState } from 'react';
import { Records, request } from './Panels';
import { company } from './planner';
import { sandbox } from './environment';

const Grid = lazy(() => import('../AtsSheetWorkspace'));
const all = 'outreach-contacts';
const editable = ['F1', 'F2', 'Full name', 'Company Name', 'Designation', 'Industry', 'Employee Size', 'Website', 'Linkdln Link', 'State'];
const columns = ['id', 'Email ID', ...editable, 'Consent', 'Status', 'Mailbox', 'Campaign sends'];
const insertable = column => column === 'Email ID' || editable.includes(column);
const dataSource = {
  namespace: sandbox ? 'outreach-testing' : 'outreach-live',
  editable: column => editable.includes(column),
  insertable,
  async load(sheet) {
    const rows = [];
    let after = '0';
    while (true) {
      const page = await request('contacts', { sector: sheet === all ? '' : sheet, exportRows: true, after });
      for (const contact of page) {
        const fields = Object.fromEntries(editable.map(key => [key, contact.fields[key] ?? '']));
        rows.push({
          ...fields,
          id: contact.id,
          'Email ID': contact.email,
          Consent: contact.consented ? 'Recorded' : 'Missing',
          Status: ({ fresh: 'Waiting', assigned: 'In sequence', finished: 'Finished', priority: 'Priority', reply: 'Replied', hard_bounce: 'Bounced', opt_out: 'Opted out', manual: 'Stopped' })[contact.phase] || contact.phase,
          Mailbox: contact.address || '',
          'Campaign sends': Number(contact.sent)
        });
      }
      if (page.length < 500) return { columns, rows };
      after = page.at(-1).id;
    }
  },
  saveCells: cells => request('sheetCells', { cells }),
  remove: ids => request('deleteContacts', { contacts: ids.map(id => ({ id })) }),
  async append(sheet, rows) {
    const contacts = rows.map((row, index) => {
      const email = String(row['Email ID'] || '').trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) || email.length > 254) {
        throw Error('Enter a valid email address for row ' + (index + 1) + '.');
      }
      const fields = { ...row, 'Email ID': email };
      return { email, company: company(fields, email), row: fields };
    });
    if (contacts.length > 1000) throw Error('Add up to 1,000 rows at a time.');
    const sector = sheet === all ? (await request('sector', { name: 'Unsorted' })).id : sheet;
    const result = await request('import', { sector, rows: contacts });
    return { added: result.added, skipped: contacts.length - result.added };
  }
};

export default function ContactSheet({ member, info, initial, ...recordsProps }) {
  const [controls, setControls] = useState(initial?.controls === true);
  const sheets = [
    { table_name: all, label: 'All contacts' },
    ...info.sectors.map(sector => ({ table_name: String(sector.id), label: sector.name }))
  ];
  const tables = sheets.map(sheet => sheet.table_name);
  return <>
    <div className="olab-days">
      <button aria-pressed={!controls} onClick={() => setControls(false)}>Spreadsheet</button>
      <button aria-pressed={controls} onClick={() => setControls(true)}>Campaign controls</button>
    </div>
    {controls ? <Records {...recordsProps} info={info} op="contacts" viewId={5}/> :
      <div style={{ height: 'calc(100dvh - 185px)', minHeight: 400, marginTop: 12, border: '1px solid var(--wa-border)', borderRadius: 10, overflow: 'hidden' }}>
        <Suspense fallback={<p role="status">Loading spreadsheet…</p>}>
          <Grid member={member} embedded allowedTables={tables} addableTables={tables} extraSheets={sheets} initialSheet={all} dataSource={dataSource}/>
        </Suspense>
      </div>}
  </>;
}
