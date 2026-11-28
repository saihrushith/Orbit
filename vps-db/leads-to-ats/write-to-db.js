// Apply ATS writes and record source progress in the same transaction.
const items = $input.all().map(i => i.json).filter(j => j && (j.op === 'append' || j.op === 'update'));
const atsColumns = Object.keys($('Read ATS rows').first().json || {});
const columns = atsColumns.includes('PhoneNumber') ? atsColumns : [...Object.keys(APPEND_FIELDS), 'row_number'];
const writes = atsStatements(items, columns);
const changes = $('Lead changes').isExecuted ? $('Lead changes').first().json.changes : {};
const marks = markStatements('leads_to_ats', changes);
return [{ json: { sql: doBlock([...writes.statements, ...marks, ...leadProgressStatements(changes)]),
  summary: { appended: writes.appended, updated: writes.updated, skipped: writes.skipped, tables_marked: marks.length } } }];
