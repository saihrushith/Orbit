const istDayOfIso = (s) => { const m = String(s).match(/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})$/); if (!m) return ''; const t = Date.parse(String(s).trim().replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2')); return Number.isNaN(t) ? '' : new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date(t)); };
// Merged "Leads -> ATS" mapper.
// Each entry in SOURCES holds the ORIGINAL mapping code of one former workflow, unchanged
// (only the name of the trigger it reads from was renamed). Only the source whose trigger
// started this execution is run, so every source behaves exactly as its old workflow did.
// To add a new lead sheet: add a Google Sheets trigger, connect it to "Read ATS rows", and add an entry here.
const SOURCES = [
  {
    label: "189 visa",
    trigger: "189 visa: row added or updated",
    update: "phone_position",
    // ---- original code from workflow "189 Visa Leads - ATS (Migration Leads)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: 189 visa sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Email + Name + Position + References must ALL match to update; otherwise a new row is appended.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Migration Leads';
      const DEFAULT_POSITION = '189 visa';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2,'0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        let hh, mm, ap;
        let tm = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i);
        if (tm) { hh=+tm[1]; mm=+tm[2]; ap=(tm[3]||'').toLowerCase(); }
        else {
          tm = s.match(/\b(\d{1,2})\s*([ap])\.?m\b/i);
          if (!tm) return '';
          hh=+tm[1]; mm=0; ap=tm[2].toLowerCase();
        }
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
      };

      // Source fields kept as comments. Timestamp, Phone, Name, Email are mapped directly; Meeting_Timezone_Given goes to Screening Date.
      const commentFields = [
        ['Visa_Interested','Visa Interested'],
        ['Age','Age'],
        ['Occupation','Occupation'],
        ['Experience_Years','Experience Years'],
        ['English_Level','English Level'],
        ['Skills_Assessment','Skills Assessment'],
        ['EOI_Status','EOI Status'],
        ['Points_Score','Points Score'],
        ['Current_Country','Current Country'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
        ['Meeting_Time_Melbourne','Meeting Time Melbourne'],
      ];

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      // Identity = phone (last 9 digits) + position + references. Email/name are NOT part of the key,
      // so a lead whose email/name was blank or edited on first sync can no longer create a second ATS row.
      const matchKey = (phone, email, name, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Email'), pick(r,'Full Name'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('189 visa: row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const screen=screeningDate(pick(row,'Meeting_Timezone_Given'));
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, email, name, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Timestamp')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Full match on phone + email + name + position + references, so only comments and screening date can differ.
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (screen && screen!==current['Screening Date']) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "485 visa (sheet)",
    trigger: "485 visa: row added or updated",
    update: "phone_position",
    // ---- original code from workflow "485 Visa Leads - ATS (Migration Leads)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: 485 visa sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Email + Name + Position + References must ALL match to update; otherwise a new row is appended.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Migration Leads';
      const DEFAULT_POSITION = '485 visa';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2,'0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        let hh, mm, ap;
        let tm = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i);
        if (tm) { hh=+tm[1]; mm=+tm[2]; ap=(tm[3]||'').toLowerCase(); }
        else {
          tm = s.match(/\b(\d{1,2})\s*([ap])\.?m\b/i);
          if (!tm) return '';
          hh=+tm[1]; mm=0; ap=tm[2].toLowerCase();
        }
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
      };

      // Source fields kept as comments. Timestamp, Last_Updated and Record_Action are ignored; Meeting_Time_Melbourne goes to Screening Date.
      const commentFields = [
        ['Current_Country','Current Country'],
        ['Study_Status','Study Status'],
        ['Course','Course'],
        ['Qualification_Level','Qualification Level'],
        ['Institution','Institution'],
        ['Completion_Date','Completion Date'],
        ['Current_Visa','Current Visa'],
        ['Visa_Expiry','Visa Expiry'],
        ['Age','Age'],
        ['English_Test_Result','English Test Result'],
        ['Previous_485_476','Previous 485/476'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
        ['Last_Message','Last Message'],
        ['Meeting_Timezone_Given','Meeting Timezone Given'],
      ];

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      const matchKey = (phone, email, name, position, reference) =>
        [keyPhone(phone), norm(email), norm(name), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Email'), pick(r,'Full Name'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('485 visa: row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const screen=screeningDate(pick(row,'Meeting_Time_Melbourne'));
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, email, name, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Timestamp')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Full match on phone + email + name + position + references, so only comments and screening date can differ.
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (screen && screen!==current['Screening Date']) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',row_number:ex.row_number,...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "485 visa (website)",
    trigger: "485 Landing Page Webhook",
    update: "phone_position",
    // ---- original code from workflow "485 Visa Leads - ATS (Migration Leads)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: 485 visa webhook -> ATS only.
      // Matching key: Phone (last 9 digits) + Position + References
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Website Leads';
      const DEFAULT_POSITION = '485 visa';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (!row) return '';
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        const p2 = (x) => String(x).padStart(2,'0');
        if (!s) {
          return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date());
        }
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      const atsRows = $input.all().map(i => i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      const matchKey = (phone, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');

      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
      }

      let webhookItems = [];
      try {
        webhookItems = $('485 Landing Page Webhook').all().map(i => i.json);
      } catch(e) {
        webhookItems = [];
      }

      const out = [];
      for (const rawItem of webhookItems) {
        const row = (rawItem.body && typeof rawItem.body === 'object') ? rawItem.body : rawItem;
        const name = pick(row, 'full_name') || pick(row, 'Full Name') || pick(row, 'name') || '';
        const rawEmail = pick(row, 'email') || pick(row, 'Email') || '';
        const email = isEmail(rawEmail) ? rawEmail : '';
        const phoneRaw = pick(row, 'phone') || pick(row, 'mobile_number') || pick(row, 'Mobile Number') || pick(row, 'PhoneNumber') || '';
        const p = digits(phoneRaw);
        if (!p || p.length < 8) continue;

        const visaStatus = pick(row, 'visa_status') || pick(row, 'Current Visa Status') || pick(row, 'Current Visa Status - Student / Bridging / Others') || '';
        const visaExpire = pick(row, 'visa_expiry_date') || pick(row, 'Current Visa Expire Date') || pick(row, 'expire_date') || '';
        const studyStatus = pick(row, 'study_status') || pick(row, 'Study Status') || pick(row, 'Study Status - Completed / Completing Soon / Still Studying') || '';

        const commentsList = [
          'Source: Subclass 485 Landing Page',
          visaStatus ? `Current Visa Status: ${visaStatus}` : '',
          visaExpire ? `Current Visa Expire Date: ${visaExpire}` : '',
          studyStatus ? `Study Status: ${studyStatus}` : ''
        ].filter(Boolean);
        const comments = commentsList.join('\n');

        const position = DEFAULT_POSITION;
        const reference = DEFAULT_REFERENCE;
        const ex = atsByKey.get(matchKey(p, position, reference));

        if (!ex) {
          out.push({
            json: {
              op: 'append',
              'Created Date': dateOnly(pick(row, 'timestamp') || pick(row, 'Date')),
              'Full Name': name,
              'Email': email,
              'AlternateEmail': DEFAULT_ALT_EMAIL,
              'PhoneNumber': '+' + p,
              'Region': DEFAULT_REGION,
              'Position': position,
              'References': reference,
              'Status': DEFAULT_STATUS,
              'New Comments': comments,
              'Latest Comments': '',
              'Screening Date': '',
              'Candidate Follow-up Date': ''
            }
          });
          continue;
        }

        // Row already exists in ATS for this phone + 485 visa + Migration Leads
        const current = {
          'Full Name': pick(ex, 'Full Name'),
          'Email': pick(ex, 'Email'),
          'Position': pick(ex, 'Position'),
          'New Comments': pick(ex, 'New Comments')
        };
        const next = { ...current };
        const changed = {};
        if (!current['Full Name'] && name) { next['Full Name'] = name; changed['Full Name'] = name; }
        if (!current['Email'] && email) { next['Email'] = email; changed['Email'] = email; }
        if (comments && comments !== current['New Comments']) { next['New Comments'] = comments; changed['New Comments'] = comments; }

        if (!Object.keys(changed).length) continue;
        out.push({
          json: {
            op: 'update',
            ...changed,
            'PhoneNumber': pick(ex, 'PhoneNumber'),
            'Full Name': next['Full Name'],
            'Email': next['Email'],
            'Position': next['Position'],
            'New Comments': next['New Comments']
          }
        });
      }
      return out;
    }
  },
  {
    label: "Visitor visa",
    trigger: "Visitor Visa lead row added or updated",
    update: "phone_position",
    // ---- original code from workflow "Visitor Visa Leads - ATS" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Visitor Visa sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Email + Name + Position + References must ALL match to update; otherwise a new row is appended.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Migration Leads';
      const DEFAULT_POSITION = 'Visitor Visa';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2,'0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        let hh, mm, ap;
        let tm = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i);
        if (tm) { hh=+tm[1]; mm=+tm[2]; ap=(tm[3]||'').toLowerCase(); }
        else {
          tm = s.match(/\b(\d{1,2})\s*([ap])\.?m\b/i);
          if (!tm) return '';
          hh=+tm[1]; mm=0; ap=tm[2].toLowerCase();
        }
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.


      // Source fields kept as comments. Timestamp, Phone, Name, Email are mapped directly; Screening Date stays blank.
      const commentFields = [
        ['Location','Location'],
        ['Visa_Interested','Visa Interested'],
        ['Visit_Purpose','Visit Purpose'],
        ['Stay_Duration','Stay Duration'],
        ['Funds_Status','Funds Status'],
        ['Employment_Status','Employment Status'],
        ['Occupation','Occupation'],
        ['Travel_Timeline','Travel Timeline'],
        ['Previous_Application','Previous Application'],
        ['Australia_Contacts','Australia Contacts'],
        ['Passport_Status','Passport Status'],
        ['Assistance_Timeline','Assistance Timeline'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
        ['Last_Message','Last Message'],
      ];

      // Created Date = Last_Updated date of the lead when first synced; falls back to today (IST).
      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      // Identity = phone (last 9 digits) + position + references. Email/name are NOT part of the key,
      // so a lead whose email/name was blank or edited on first sync can no longer create a second ATS row.
      const matchKey = (phone, email, name, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Email'), pick(r,'Full Name'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('Visitor Visa lead row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const screen='';
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, email, name, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Last_Updated')) || todayStr,
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Full match on phone + email + name + position + references, so only comments and screening date can differ.
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (false) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "Working Holiday visa",
    trigger: "Working Holiday visa: row added or updated",
    update: "phone_position",
    // ---- original code from workflow "Working Holiday Visa Leads - ATS (Migration Leads)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Working Holiday Visa sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Email + Name + Position + References must ALL match to update; otherwise a new row is appended.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Migration Leads';
      const DEFAULT_POSITION = 'Working Holiday visa';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2,'0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        let hh, mm, ap;
        let tm = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i);
        if (tm) { hh=+tm[1]; mm=+tm[2]; ap=(tm[3]||'').toLowerCase(); }
        else {
          tm = s.match(/\b(\d{1,2})\s*([ap])\.?m\b/i);
          if (!tm) return '';
          hh=+tm[1]; mm=0; ap=tm[2].toLowerCase();
        }
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
      };

      // Source fields kept as comments. Timestamp, Phone, Name, Email are mapped directly; there is no meeting/screening slot in this flow, so Screening Date stays blank.
      const commentFields = [
        ['Visa_Interested','Visa Interested'],
        ['Citizenship_Country','Citizenship Country'],
        ['Age','Age'],
        ['Valid_Passport','Valid Passport'],
        ['Previous_Working_Holiday_Visa','Previous Working Holiday Visa'],
        ['Previous_Refusal_Or_Cancellation','Previous Refusal Or Cancellation'],
        ['Sufficient_Funds','Sufficient Funds'],
        ['Travel_Timeline','Travel Timeline'],
        ['Job_Interest','Job Interest'],
        ['Wants_Guidance','Wants Professional Guidance'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
      ];

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      // Identity = phone (last 9 digits) + position + references. Email/name are NOT part of the key,
      // so a lead whose email/name was blank or edited on first sync can no longer create a second ATS row.
      const matchKey = (phone, email, name, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Email'), pick(r,'Full Name'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('Working Holiday visa: row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const screen=screeningDate(pick(row,'Meeting_Timezone_Given'));
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, email, name, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Timestamp')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Full match on phone + email + name + position + references, so only comments and screening date can differ.
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (screen && screen!==current['Screening Date']) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "Meta Leads",
    trigger: "Meta Leads: row added or updated",
    update: "phone_position",
    // ---- original code from workflow "Meta Leads (Sheet1) - ATS (Migration Leads)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Meta leads sheet (Sheet1) -> ATS only.
      // Position comes from the 'which_role_are_you_applying_for?' column.
      // Matching key: Phone (last 9 digits) + Position + References must match to update; otherwise a new row is appended.
      // New rows receive the requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Marketing Leads';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };

      // created_time like 2026-10-11T08:50:04-05:00 -> 11/10/2026 (date as written in the source, no timezone shift)
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2, '0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Source fields kept as comments (exact column names from the leads sheet).
      const commentFields = [
        ['are_you_registered_(or_in_progress)_with_the_relevant_body_for_your_profession_—_ahpra,_occupational_therapy_board_of_nz,_spa,_or_asar?', 'Registered (AHPRA/OTBNZ/SPA/ASAR)'],
        ['are_you_genuinely_open_to_pursuing_an_australian_work_visa_if_offered_a_role?', 'Open to Australian Work Visa'],
        ['how_many_years_of_experience_?', 'Years of Experience'],
        ['have_you_completed_an_english_proficiency_test_(ielts/oet/pte)?', 'English Proficiency Test'],
        ['are_you_open_to_relocating_anywhere_in_australia?', 'Open to Relocating'],
        ['country', 'Country'],
        ['education_level', 'Education Level'],
        ['inbox_url', 'Inbox URL'],
        ['Priority', 'Priority'],
        ['lead_status', 'Lead Status'],
      ];
      const commentLines = (row) => {
        const lines = [];
        for (const [field, label] of commentFields) {
          const v = pick(row, field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i => i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g, ' ');
      // Identity = phone (last 9 digits) + position + references.
      const matchKey = (phone, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r, 'PhoneNumber'), pick(r, 'Position'), pick(r, 'References'));
        if (keyPhone(pick(r, 'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
      }

      let leadRows = [];
      try { leadRows = $('Meta Leads: row added or updated').all().map(i => i.json); } catch (e) { leadRows = []; }
      const latest = new Map();
      for (const row of leadRows) {
        // phone_number like "p:+639470697099" -> 639470697099 (drops "p:" and "+")
        const p = digits(pick(row, 'phone_number'));
        if (p.length >= 8) latest.set(keyPhone(p), { row, p });
      }

      const out = [];
      for (const [k, { row, p }] of latest) {
        const name = pick(row, 'full_name');
        const rawEmail = pick(row, 'email');
        const email = isEmail(rawEmail) ? rawEmail : '';
        const position = pick(row, 'which_role_are_you_applying_for?');
        const comments = commentLines(row).join('\n');
        const ex = atsByKey.get(matchKey(p, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({ json: { op: 'append',
            'Created Date': dateOnly(pick(row, 'created_time')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          } });
          continue;
        }

        const current = {
          'Full Name': pick(ex, 'Full Name'),
          'Email': pick(ex, 'Email'),
          'Position': pick(ex, 'Position'),
          'New Comments': pick(ex, 'New Comments'),
          'Screening Date': pick(ex, 'Screening Date')
        };
        const next = { ...current };
        const changed = {};
        if (!current['Full Name'] && name) { next['Full Name'] = name; changed['Full Name'] = name; }
        if (!current['Email'] && email) { next['Email'] = email; changed['Email'] = email; }
        if (comments !== current['New Comments']) { next['New Comments'] = comments; changed['New Comments'] = comments; }

        if (!Object.keys(changed).length) continue;
        out.push({ json: { op: 'update', ...changed,
          'PhoneNumber': pick(ex, 'PhoneNumber'), 'Full Name': next['Full Name'], 'Email': next['Email'], 'Position': next['Position'],
          'New Comments': next['New Comments'], 'Screening Date': next['Screening Date']
        } });
      }
      return out;

    }
  },
  {
    label: "Scania Technician",
    trigger: "Scania lead row added or updated",
    update: "phone_position",
    // ---- original code from workflow "Scania Technician Leads - ATS" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Scania Technician sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Email + Name + Position + References must ALL match to update; otherwise a new row is appended.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Scania Leads';
      const DEFAULT_POSITION = 'Scania Heavy Vehicle / Diesel Technician';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        const p2 = (x) => String(x).padStart(2,'0');
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        let hh, mm, ap;
        let tm = s.match(/\b(\d{1,2}):(\d{2})\s*([ap])?\.?m?\b/i);
        if (tm) { hh=+tm[1]; mm=+tm[2]; ap=(tm[3]||'').toLowerCase(); }
        else {
          tm = s.match(/\b(\d{1,2})\s*([ap])\.?m\b/i);
          if (!tm) return '';
          hh=+tm[1]; mm=0; ap=tm[2].toLowerCase();
        }
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
      };

      // Source fields kept as comments. Timestamp, Phone, Name, Email are mapped directly; Screening Date stays blank.
      const commentFields = [
        ['Scania_Experience','Scania Experience'],
        ['Total_Experience','Total Experience'],
        ['Scania_Dealership','Scania Dealership'],
        ['Scania_Certification','Scania Certification'],
        ['Diagnostics_Experience','Diagnostics Experience'],
        ['English_Level','English Level'],
        ['Relocation_Funds','Relocation Funds'],
        ['Current_Country','Current Country'],
        ['Qualification','Qualification'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
      ];

      // Created Date = day the lead is synced (dd/mm/yyyy, IST). Source sheet has no timestamp.
      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      // Identity = phone (last 9 digits) + position + references. Email/name are NOT part of the key,
      // so a lead whose email/name was blank or edited on first sync can no longer create a second ATS row.
      const matchKey = (phone, email, name, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Email'), pick(r,'Full Name'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('Scania lead row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const screen='';
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, email, name, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': todayStr,
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Full match on phone + email + name + position + references, so only comments and screening date can differ.
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (false) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "Toyota Technician",
    trigger: "Toyota lead row added or updated",
    update: "phone_position",
    // ---- original code from workflow "Toyota Technician Leads - ATS" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Toyota Technician sheet -> ATS only.
      // Matching key: Phone (last 9 digits) + Position + References. If no match, a new row is appended.
      // New rows receive the requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Toyota Leads';
      const DEFAULT_POSITION = 'Toyota Technician';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };

      // Source fields kept as comments. Phone, Name, Email are also mapped directly; Screening Date stays blank.
      const commentFields = [
        ['Filipino_Citizen','Filipino Citizen'],
        ['Employment_Location','Employment Location'],
        ['Work_Country','Work Country'],
        ['Toyota_Overseas_Experience','Toyota Overseas Experience'],
        ['Toyota_Associated','Toyota Associated'],
        ['Total_Experience','Total Experience'],
        ['Toyota_Certification','Toyota Certification'],
        ['Age','Age'],
        ['Willing_To_Relocate','Willing To Relocate'],
        ['Willing_To_Bear_Costs','Willing To Bear Costs'],
        ['Qualification','Qualification'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Human_Handover_Required','Human Handover Required'],
        ['Recruiter_Notes','Recruiter Notes'],
        ['Last_Message','Last Message'],
        ['Timestamp','Timestamp'],
        ['Last_Updated','Last Updated'],
        ['Record_Action','Record Action'],
      ];

      // Created Date = day the lead is synced (dd/mm/yyyy, IST).
      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      const matchKey = (phone, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('Toyota lead row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=DEFAULT_POSITION;
        const comments=commentLines(row).join('\n');
        const ex=atsByKey.get(matchKey(p, position, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': todayStr,
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "Raw data (campaign mapping)",
    trigger: "Raw data row added or updated",
    update: "phone_position_ref",
    // ---- original code from workflow "Raw Data Leads (Campaign Mapping) - ATS" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: "Raw data" tab -> ATS only.
      // Campaign -> Position + References mapping (edit CAMPAIGN_MAP below to change names).
      // Rule: Position containing "visa" => References "Migration Leads", everything else => "Marketing Leads".
      // Matching key: Phone (last 9 digits) + Position + References. No match => append a new row.
      // New Comments is left blank. Existing rows only get a blank Full Name filled in.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';
      const REF_MIGRATION = 'Migration Leads';
      const REF_MARKETING = 'Marketing Leads';

      // Campaign name (exact, case-insensitive) -> ATS Position
      const CAMPAIGN_MAP = {
        'scania technicians wanted in nz': 'Scania Heavy Vehicle / Diesel Technician',
        '50% off on australia visitor visa professional fee': 'Visitor Visa',
        'start your australia pr journey today': '189 and 190 visa',
        'australia hiring toyota technicians': 'Toyota Technician',
        'check your australia visa eligibility': '462 visa',
        'chat with us': 'Healthcare',
        'build your ot career in australia': '189 or 190 visa',
        'occupational therapist jobs in australia': 'Occupational Therapist',
        'sonographer jobs in australia': 'Sonographer',
        'radiographer jobs for female in australia': 'Radiographer',
      };
      // Fallback keyword rules if the campaign text is slightly different (e.g. extra emoji / wording).
      const KEYWORD_RULES = [
        [/scania/i, 'Scania Heavy Vehicle / Diesel Technician'],
        [/visitor visa/i, 'Visitor Visa'],
        [/toyota/i, 'Toyota Technician'],
        [/pr journey/i, '189 and 190 visa'],
        [/ot career/i, '189 or 190 visa'],
        [/visa eligibility/i, '462 visa'],
        [/chat with us/i, 'Healthcare'],
        [/occupational therapist/i, 'Occupational Therapist'],
        [/sonographer/i, 'Sonographer'],
        [/radiographer/i, 'Radiographer'],
      ];

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g, ' ');
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const p2 = (x) => String(x).padStart(2, '0');

      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      // First_Contact -> dd/mm/yyyy (falls back to today's sync date if blank/unparseable)
      const createdDate = (raw) => {
        const s = clean(raw);
        if (!s) return todayStr;
        let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (m) return `${p2(m[3])}/${p2(m[2])}/${m[1]}`;
        m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
        if (m) return `${p2(m[1])}/${p2(m[2])}/${m[3]}`;
        const t = new Date(s);
        if (!isNaN(t)) return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(t);
        return todayStr;
      };

      const mapCampaign = (campaign) => {
        const c = norm(campaign).replace(/[^\x20-\x7E]/g, '').trim(); // drop emoji
        if (CAMPAIGN_MAP[c]) return CAMPAIGN_MAP[c];
        // Generic rule: "<Job Name> Jobs in Australia" -> "<Job Name>" (e.g. Speech Pathologist Jobs in Australia -> Speech Pathologist)
        const jm = c.match(/^(.+?)\s+jobs?\s+in\s+australia\s*[!.]*$/i);
        if (jm) return jm[1].trim().replace(/\s+/g, ' ').replace(/\b([a-z])/g, (x) => x.toUpperCase());
        for (const [re, pos] of KEYWORD_RULES) if (re.test(c)) return pos;
        return clean(campaign); // unknown campaign: keep its own name so the lead is never dropped
      };
      const referenceFor = (position) => /visa/i.test(position) ? REF_MIGRATION : REF_MARKETING;

      const atsRows = $input.all().map(i => i.json);
      const matchKey = (phone, position, reference) => [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k, r);
      }

      let leadRows = [];
      try { leadRows = $('Raw data row added or updated').all().map(i => i.json); } catch (e) { leadRows = []; }

      // One entry per phone + position (same person can respond to different campaigns).
      const latest = new Map();
      for (const row of leadRows) {
        const p = digits(pick(row,'Phone'));
        if (p.length < 8) continue;
        const position = mapCampaign(pick(row,'Campaign'));
        latest.set(keyPhone(p) + '|' + norm(position), { row, p, position });
      }

      const out = [];
      for (const [, { row, p, position }] of latest) {
        const name = pick(row,'Name');
        const reference = referenceFor(position);
        const ex = atsByKey.get(matchKey(p, position, reference));

        if (!ex) {
          out.push({ json: { op:'append',
            'Created Date': createdDate(pick(row,'First_Contact')),
            'Full Name': name,
            'Email': '',
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+' + p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': reference,
            'Status': DEFAULT_STATUS,
            'New Comments': '',
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        // Only fill a blank Full Name; New Comments is never written.
        if (pick(ex,'Full Name') || !name) continue;

        out.push({ json: { op:'update',
          'PhoneNumber': pick(ex,'PhoneNumber'),
          'Position': pick(ex,'Position'),
          'References': pick(ex,'References'),
          'Full Name': name,
        }});
      }
      return out;

    }
  },
  {
    label: "WhatsApp Leads",
    trigger: "WhatsApp Leads: row added or updated",
    update: "phone_with_screening",
    // ---- original code from workflow "WhatsApp Leads -> ATS (Recruitment)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW A: Leads -> ATS only.
      // Matching key: Phone only.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Marketing Leads';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        let m = s.match(/(\d{4})[-\/]?(\d{1,2})[-\/]?(\d{1,2})/);
        if (m) return `${String(m[3]).padStart(2,'0')}/${String(m[2]).padStart(2,'0')}/${m[1]}`;
        m = s.match(/(\d{1,2})[-\/]?(\d{1,2})[-\/](\d{4})/);
        if (m) return `${String(m[1]).padStart(2,'0')}/${String(m[2]).padStart(2,'0')}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        const tm=s.match(/(?:T|\s|,|at\s+)(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\b/i) || s.match(/\b(\d{1,2}):(\d{2})\b/);
        if (!tm) return '';
        let hh=+tm[1], mm=+(tm[2]||0), ap=(tm[3]||'').toLowerCase();
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
        'Position': 'Profession',
      };

      // Source fields intentionally left as comments. Profession_Other and Record_Action are ignored.
      const commentFields = [
        ['Current_Country','Current Country'],
        ['Qualification','Qualification'],
        ['Experience','Experience'],
        ['Registration_Status','Registration Status'],
        ['English_Test_Type','English Test Type'],
        ['English_Result_Received','English Result Received'],
        ['English_Scores','English Scores'],
        ['English_Open_To_Test','English Open To Test'],
        ['Assessment_Status','Assessment Status'],
        ['Relocation_Preference','Relocation Preference'],
        ['Preferred_Location','Preferred Location'],
        ['Expected_Timeline','Expected Timeline'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['AI_Qualification','AI Qualification'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
      ];

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const atsByPhone = new Map();
      for (const r of atsRows) {
        const k=keyPhone(pick(r,'PhoneNumber'));
        if (k) atsByPhone.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('WhatsApp Leads: row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=pick(row,'Profession');
        const screen=screeningDate(pick(row,'Meeting_Time_Melbourne'));
        const comments=commentLines(row).join('\n');
        const ex=atsByPhone.get(k);

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Timestamp')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': screen,
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};

        // Existing ATS rows: do not touch blank source values and do not touch recruiter-owned/default columns.
        if (name && name!==current['Full Name']) { next['Full Name']=name; changed['Full Name']=name; }
        if (email && email!==current['Email']) { next['Email']=email; changed['Email']=email; }
        if (position && position!==current['Position']) { next['Position']=position; changed['Position']=position; }
        if (screen && screen!==current['Screening Date']) { next['Screening Date']=screen; changed['Screening Date']=screen; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',row_number:ex.row_number,...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments'],'Screening Date':next['Screening Date']
        }});
      }
      return out;
    }
  },
  {
    label: "WhatsApp Radiographer",
    trigger: "Radiographer row added or updated",
    update: "phone_no_screening",
    // ---- original code from workflow "WhatsApp Radiographer Leads -> ATS (Recruitment)" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW B: Radiographer tab -> ATS only.
      // Matching key: Phone only.
      // New rows receive the four requested defaults. Existing rows are updated only when a source value changed.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Marketing Leads';
      const DEFAULT_REGION = 'Australia';
      const DEFAULT_STATUS = 'Sourced';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const g = pick;
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };
      const dateOnly = (v) => {
        const s = clean(v); const ist = istDayOfIso(s); if (ist) return ist;
        if (!s) return '';
        let m = s.match(/(\d{4})[-\/]?(\d{1,2})[-\/]?(\d{1,2})/);
        if (m) return `${String(m[3]).padStart(2,'0')}/${String(m[2]).padStart(2,'0')}/${m[1]}`;
        m = s.match(/(\d{1,2})[-\/]?(\d{1,2})[-\/](\d{4})/);
        if (m) return `${String(m[1]).padStart(2,'0')}/${String(m[2]).padStart(2,'0')}/${m[3]}`;
        return s.split(/[T,\s]/)[0];
      };

      // Keep the exact requested ATS display format: dd/mm/yyyy, HH:mm.
      const screeningDate = (raw) => {
        const s = clean(raw);
        if (!s) return '';
        let d, mo, y, m;
        if ((m=s.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) { y=+m[1]; mo=+m[2]; d=+m[3]; }
        else if ((m=s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) { d=+m[1]; mo=+m[2]; y=+m[3]; }
        else if ((m=s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/))) {
          d=+m[1]; y=+m[3]; mo={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}[m[2].slice(0,3).toLowerCase()];
        } else return '';
        if (!mo || !d || !y) return '';
        const tm=s.match(/(?:T|\s|,|at\s+)(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\b/i) || s.match(/\b(\d{1,2}):(\d{2})\b/);
        if (!tm) return '';
        let hh=+tm[1], mm=+(tm[2]||0), ap=(tm[3]||'').toLowerCase();
        if (ap) { if(hh<1||hh>12||mm>59) return ''; if(ap==='p'&&hh<12) hh+=12; if(ap==='a'&&hh===12) hh=0; }
        if(hh>23||mm>59||mo>12||d>31) return '';
        const chk=new Date(Date.UTC(y,mo-1,d)); if(chk.getUTCMonth()!==mo-1||chk.getUTCDate()!==d) return '';
        const isPm = hh >= 12; const h12 = hh % 12 || 12; const ampm = isPm ? 'pm' : 'am'; return `${String(d).padStart(2,'0')}/${String(mo).padStart(2,'0')}/${y}, ${String(h12).padStart(2,'0')}:${String(mm).padStart(2,'0')} ${ampm}`;
      };

      // Direct mappings into ATS.
      const direct = {
        'Full Name': 'Name',
        'Email': 'Email',
        'PhoneNumber': 'Phone',
        'Position': 'Profession',
      };

      // Source fields intentionally left as comments. Profession_Other and Record_Action are ignored.
      const commentFields = [
        ['AHPRA_Registered','AHPRA Registered (Victoria)'],
        ['Mobile_Screening_Experience','Mobile Screening Experience'],
        ['Mobile_Screening_Years','Mobile Screening Years'],
        ['Mammography_Experience','Mammography Experience'],
        ['Mammography_Years','Mammography Years'],
        ['Lead_Source','Lead Source'],
        ['Campaign','Campaign'],
        ['Outcome','Outcome'],
        ['Recruiter_Notes','Recruiter Notes'],
      ];

      const commentLines = (row) => {
        const lines=[];
        for (const [field,label] of commentFields) {
          const v=pick(row,field);
          if (v !== '') lines.push(`${label}: ${v}`);
        }
        return lines;
      };

      const atsRows = $input.all().map(i=>i.json);
      const atsByPhone = new Map();
      for (const r of atsRows) {
        const k=keyPhone(pick(r,'PhoneNumber'));
        if (k) atsByPhone.set(k,r);
      }

      let leadRows=[];
      try { leadRows=$('Radiographer row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const position=pick(row,'Profession');
        const screen='';   // radiographer flow has no screening call booking
        const comments=commentLines(row).join('\n');
        const ex=atsByPhone.get(k);

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': dateOnly(pick(row,'Timestamp')),
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': DEFAULT_STATUS,
            'New Comments': comments,
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'New Comments':pick(ex,'New Comments'),
          'Screening Date':pick(ex,'Screening Date')
        };
        const next={...current};
        const changed={};

        // Existing ATS rows: do not touch blank source values and do not touch recruiter-owned/default columns.
        if (name && name!==current['Full Name']) { next['Full Name']=name; changed['Full Name']=name; }
        if (email && email!==current['Email']) { next['Email']=email; changed['Email']=email; }
        if (position && position!==current['Position']) { next['Position']=position; changed['Position']=position; }
        if (comments!==current['New Comments']) { next['New Comments']=comments; changed['New Comments']=comments; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',row_number:ex.row_number,...changed,
          'PhoneNumber':pick(ex,'PhoneNumber'),'Full Name':next['Full Name'],'Email':next['Email'],'Position':next['Position'],
          'New Comments':next['New Comments']
        }});
      }
      return out;
    }
  },
  {
    label: "Annie (one-time)",
    trigger: "Annie lead row added or updated",
    update: "row_number",
    // ---- original code from workflow "Annie - one-time Leads to ATS sync" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Leads tab -> ATS only.
      // Matching key: Phone (last 9 digits) + Position + References. No match -> new row appended; match -> row updated.
      // Source Link -> ATS Status, Profile Link -> ATS New Comments (plain URLs so Sheets shows them as clickable links). Remarks are not synced.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Organic Leads Migration';
      const FALLBACK_POSITION = 'General Candidate'; // used when Visa Type is blank, and to find rows created before Position = Visa Type
      const DEFAULT_REGION = 'Australia';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };

      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      const matchKey = (phone, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      let forceSync=false;
      try { leadRows=$('Annie lead row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      if (!leadRows.length) {
        // Manual run: every source row is processed and ATS Status / New Comments are overwritten to match (blanks included).
        try { leadRows=$('Read all source rows').all().map(i=>i.json); forceSync=leadRows.length>0; } catch(e) { leadRows=[]; }
      }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Phone No'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Candidate Name');
        const rawEmail=pick(row,'Email ID');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const sourceLink=pick(row,'Source Link');
        const profileLink=pick(row,'Profile Link');
        const position=pick(row,'Visa Type') || FALLBACK_POSITION;
        const ex=atsByKey.get(matchKey(p, position, DEFAULT_REFERENCE)) || atsByKey.get(matchKey(p, FALLBACK_POSITION, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': todayStr,
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': sourceLink,
            'New Comments': profileLink,
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'Status':pick(ex,'Status'),
          'New Comments':pick(ex,'New Comments')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (position!==current['Position']) { next['Position']=position; changed['Position']=position; }
        if ((forceSync || sourceLink) && sourceLink!==current['Status']) { next['Status']=sourceLink; changed['Status']=sourceLink; }
        if ((forceSync || profileLink) && profileLink!==current['New Comments']) { next['New Comments']=profileLink; changed['New Comments']=profileLink; }

        if (!Object.keys(changed).length) continue;
        out.push({json:{op:'update',
          'row_number':ex.row_number,'PhoneNumber':pick(ex,'PhoneNumber'),'Position':next['Position'],
          'Full Name':next['Full Name'],'Email':next['Email'],'Status':next['Status'],'New Comments':next['New Comments']
        }});
      }
      return out;
    }
  },
  {
    label: "DurgaPrasad (one-time)",
    trigger: "DurgaPrasad: row added or updated",
    update: "row_number",
    // ---- original code from workflow "DurgaPrasad - one-time Sheet1 to ATS sync" (unchanged; only the trigger name above was renamed) ----
    run: async () => {
      // FLOW: Sheet1 tab -> ATS only.
      // Matching key: Phone (last 9 digits) + Position + References. No match -> new row appended; match -> row updated.
      // Source Link -> ATS Status, Profile Link -> ATS New Comments (plain URLs so Sheets shows them as clickable links). Remarks are not synced.
      const DEFAULT_ALT_EMAIL = 'mkleads@gmail.com';
      const DEFAULT_REFERENCE = 'Organic Leads Migration';
      const FALLBACK_POSITION = 'General Candidate'; // used when Visa Type is blank, and to find rows created before Position = Visa Type
      const DEFAULT_REGION = 'Australia';

      const clean = (v) => (v === null || v === undefined) ? '' : String(v).trim();
      const digits = (v) => clean(v).replace(/\D/g, '');
      const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
      const pick = (row, name) => {
        if (Object.prototype.hasOwnProperty.call(row, name)) return clean(row[name]);
        const k = Object.keys(row).find(x => normKey(x) === normKey(name));
        return k ? clean(row[k]) : '';
      };
      const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
      const keyPhone = (v) => { const d = digits(v); return d.length > 9 ? d.slice(-9) : d; };

      const todayStr = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date());

      const atsRows = $input.all().map(i=>i.json);
      const norm = (v) => clean(v).toLowerCase().replace(/\s+/g,' ');
      const matchKey = (phone, position, reference) =>
        [keyPhone(phone), norm(position), norm(reference)].join('|');
      const atsByKey = new Map();
      for (const r of atsRows) {
        const k = matchKey(pick(r,'PhoneNumber'), pick(r,'Position'), pick(r,'References'));
        if (keyPhone(pick(r,'PhoneNumber')) && !atsByKey.has(k)) atsByKey.set(k,r);
      }

      let leadRows=[];
      let forceSync=false;
      let manualPath=false;
      try { leadRows=$('DurgaPrasad: row added or updated').all().map(i=>i.json); } catch(e) { leadRows=[]; }
      if (!leadRows.length) {
        // Manual run: every source row is processed and ATS Status / New Comments are overwritten to match (blanks included).
        manualPath=true;
        try { leadRows=$('Read all source rows').all().map(i=>i.json); forceSync=leadRows.length>0; } catch(e) { leadRows=[]; }
      }
      const latest=new Map();
      for (const row of leadRows) {
        const p=digits(pick(row,'Mobile Number'));
        if (p.length>=8) latest.set(keyPhone(p), {row,p});
      }

      const out=[];
      let matched=0, unchanged=0;
      for (const [k,{row,p}] of latest) {
        const name=pick(row,'Name');
        const rawEmail=pick(row,'Email');
        const email=isEmail(rawEmail) ? rawEmail : '';
        const sourceLink=pick(row,'Source Link');
        const profileLink=pick(row,'Profile Link');
        const position=pick(row,'Visa Type') || FALLBACK_POSITION;
        const ex=atsByKey.get(matchKey(p, position, DEFAULT_REFERENCE)) || atsByKey.get(matchKey(p, FALLBACK_POSITION, DEFAULT_REFERENCE));

        if (!ex) {
          out.push({json:{op:'append',
            'Created Date': todayStr,
            'Full Name': name,
            'Email': email,
            'AlternateEmail': DEFAULT_ALT_EMAIL,
            'PhoneNumber': '+'+p,
            'Region': DEFAULT_REGION,
            'Position': position,
            'References': DEFAULT_REFERENCE,
            'Status': sourceLink,
            'New Comments': profileLink,
            'Latest Comments': '',
            'Screening Date': '',
            'Candidate Follow-up Date': ''
          }});
          continue;
        }

        matched++;
        const current={
          'Full Name':pick(ex,'Full Name'),
          'Email':pick(ex,'Email'),
          'Position':pick(ex,'Position'),
          'Status':pick(ex,'Status'),
          'New Comments':pick(ex,'New Comments')
        };
        const next={...current};
        const changed={};
        if (!current['Full Name'] && name) { next['Full Name']=name; changed['Full Name']=name; }
        if (!current['Email'] && email) { next['Email']=email; changed['Email']=email; }
        if (position!==current['Position']) { next['Position']=position; changed['Position']=position; }
        if ((forceSync || sourceLink) && sourceLink!==current['Status']) { next['Status']=sourceLink; changed['Status']=sourceLink; }
        if ((forceSync || profileLink) && profileLink!==current['New Comments']) { next['New Comments']=profileLink; changed['New Comments']=profileLink; }

        if (!Object.keys(changed).length) { unchanged++; continue; }
        out.push({json:{op:'update',
          'row_number':ex.row_number,'PhoneNumber':pick(ex,'PhoneNumber'),'Position':next['Position'],
          'Full Name':next['Full Name'],'Email':next['Email'],'Status':next['Status'],'New Comments':next['New Comments']
        }});
      }
      if (manualPath && !out.length) {
        const first = leadRows[0] ? Object.keys(leadRows[0]).join(' | ') : '(none)';
        throw new Error(`Manual run found nothing to change. Source rows read: ${leadRows.length}; rows with a usable phone: ${latest.size}; matched existing ATS rows: ${matched}; already up to date: ${unchanged}; ATS rows read: ${atsRows.length}. Source columns seen: ${first}`);
      }
      return out;
    }
  }
];

const fired = (name) => {
  try {
    const node = $(name);
    if (typeof node.isExecuted === 'boolean') return node.isExecuted;
    return node.all().length > 0;
  } catch (e) {
    return false;
  }
};

const out = [];
for (const source of SOURCES) {
  if (!fired(source.trigger)) continue;
  const items = (await source.run()) || [];
  for (const item of items) {
    out.push({ json: { ...item.json, __source: source.label, __update: source.update } });
  }
}
return out;
