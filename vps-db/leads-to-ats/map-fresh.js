// Run the existing source mappers once per fresh source row, with no ATS matches.
// This preserves each enquiry's mapped fields without collapsing equal phones in the same batch.
const changes = $('Lead changes').isExecuted ? $('Lead changes').first().json.changes : {};
const output = $input.all().filter(item => item.json?.op);
for (const [table, change] of Object.entries(changes)) {
  const trigger = LEAD_TRIGGERS[table];
  if (!trigger) continue;
  for (const row of change.rows || []) {
    if (!row.__new) continue;
    const { __new, ...source } = row;
    const [sourceRow] = triggerRows({ exists: true, rows: [source] }, HEADERS[table]);
    const freshNode = name => {
      const items = name === trigger ? [{ json: sourceRow }] : [];
      return { isExecuted: name === trigger, all: () => items };
    };
    const mapped = await mapLead(freshNode, { all: () => [] });
    const items = await mapForm(freshNode, { all: () => mapped });
    output.push(...items);
  }
}
return output;
