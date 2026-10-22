// Inlines planner.js and engine.js for an n8n Code node (Code nodes can't require local files):
// `bundle('./engine')` returns source that evaluates to that module's exports.
const fs = require('fs');
const path = require('path');

function bundle(entry) {
  // Comment-only lines and /** */ blocks are dropped from the bundled copy (the source files keep them).
  const file = (name) => fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8').replace(/\r\n/g, '\n')
    .replace(/^[ \t]*\/\*\*[\s\S]*?\*\/[ \t]*\n/gm, '')
    .split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n')
    .replace(/\n{3,}/g, '\n\n');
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
