// Assembles the JavaScript of the "Orbit Data API" workflow's Code nodes from the tested source files.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
const noComments = (s) => s.replace(/^[ \t]*\/\/.*\n/gm, '');

// "Prepare": query.js (the SQL builder) followed by prepare.js (the operations).
function prepareCode() {
  return noComments(read('query.js')).replace('module.exports = { buildQuery, COLUMNS };', '') + '\n' + noComments(read('prepare.js'));
}

// "Reply": one JSON answer for every request.
const replyCode = `const prep = $('Prepare').first().json;
const run = $input.first() ? $input.first().json : {};
if (prep.error) return [{ json: { success: false, error: prep.error, status: prep.status || 400 } }];
if (run.error) {
  const e = run.error;
  const text = typeof e === 'string' ? e : (e && (e.message || e.description)) || JSON.stringify(e);
  return [{ json: { success: false, error: String(text).slice(0, 300), status: 400 } }];
}
return [{ json: { success: true, data: run.result === undefined ? null : run.result, status: 200 } }];`;

module.exports = { prepareCode, replyCode };
