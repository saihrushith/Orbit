// Inlines planner.js and engine.js for an n8n Code node (Code nodes can't require local files):
// `bundle('./engine')` returns source that evaluates to that module's exports.
const fs = require('fs');
const path = require('path');

function bundle(entry) {
  const file = (name) => fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8');
  return `(() => {
  const files = {
    './planner': function (module, exports, require) {\n${file('planner')}\n},
    './engine': function (module, exports, require) {\n${file('engine')}\n},
  };
  const cache = {};
  const req = (n) => { if (!cache[n]) { const m = { exports: {} }; cache[n] = m; files[n](m, m.exports, req); } return cache[n].exports; };
  return req(${JSON.stringify(entry)});
})()`;
}

module.exports = { bundle };
