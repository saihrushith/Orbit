// Inlines planner.js, engine.js and consumers.js for an n8n Code node (Code nodes can't require local files):
// `bundle('./engine')` returns source that evaluates to that module's exports. Only the modules the entry needs
// are included.
const fs = require('fs');
const path = require('path');

const NEEDS = { './planner': ['planner'], './engine': ['planner', 'engine'], './consumers': ['planner', 'engine', 'consumers'] };

function bundle(entry) {
  // Comment-only lines and /** */ blocks are dropped from the bundled copy (the source files keep them).
  const file = (name) => fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8').replace(/\r\n/g, '\n')
    .replace(/^[ \t]*\/\*\*[\s\S]*?\*\/[ \t]*\n/gm, '')
    .split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n')
    .replace(/\n{3,}/g, '\n\n');
  return `(() => {
  const files = {
${NEEDS[entry].map(name => `    './${name}': function (module, exports, require) {\n${file(name)}\n},`).join('\n')}
  };
  const cache = {};
  const req = (n) => { if (!cache[n]) { const m = { exports: {} }; cache[n] = m; files[n](m, m.exports, req); } return cache[n].exports; };
  return req(${JSON.stringify(entry)});
})()`;
}

module.exports = { bundle };
