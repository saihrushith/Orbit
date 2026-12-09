// HTML in and out of the email editor.
// In: what is pasted from Word, Outlook, Gmail, Google Docs or plain text keeps its bullets, numbering and blank lines.
// Out: the editor's HTML is made email-safe (inline styles, since mail apps ignore style sheets) and keeps its spacing.

const NBSP = '\u00a0';
const parse = (html) => new DOMParser().parseFromString(String(html || ''), 'text/html');
const blank = (el) => !el.textContent.replace(/[\s]/g, '') && !el.querySelector('img,table,hr');
const escape = (text) => String(text).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// Runs of spaces and tabs would collapse to one space on screen; non-breaking spaces keep them.
const keepSpaces = (text) => text.replace(/\t/g, NBSP.repeat(4)).replace(/ {2,}/g, run => ` ${NBSP.repeat(run.length - 1)}`).replace(/^ /, NBSP);

const BULLET = /^[\s]*([•·▪◦●○■‣⁃➢❖*–-])[\s]+/;
const NUMBER = /^[\s]*(\d{1,3})[.)][\s]+/;
const BLOCKS = 'p,div,ul,ol,table,h1,h2,h3,h4,h5,h6,blockquote,pre,hr';

// Builds nested <ul>/<ol> from [{ level, ordered, node }] (level 0 is the outer list).
function buildList(doc, items) {
  const root = doc.createDocumentFragment();
  const open = [];   // one { list, ordered } per level
  for (const { level, ordered, node } of items) {
    const depth = Math.min(level, open.length);
    open.length = Math.min(open.length, depth + 1);
    if (open.length <= depth || open[depth].ordered !== ordered) {
      const list = doc.createElement(ordered ? 'ol' : 'ul');
      const parent = depth ? open[depth - 1].list.lastElementChild : null;
      (parent || root).appendChild(list);
      open[depth] = { list, ordered };
    }
    const li = doc.createElement('li');
    li.append(...node.childNodes);
    open[depth].list.appendChild(li);
  }
  return root;
}

// Replaces every run of neighbouring elements that `read` recognises as list items with a real list.
function toLists(doc, parent, read, least = 1) {
  let run = [];
  const flush = () => {
    if (run.length >= least) {
      const items = run.map(({ el, item }) => ({ ...item(), el }));
      const first = items[0].el;
      first.before(buildList(doc, items));
      items.forEach(({ el }) => el.remove());
    }
    run = [];
  };
  for (const el of [...parent.children]) {
    const item = read(el);
    if (item) run.push({ el, item });
    else flush();
  }
  flush();
}

// Word keeps lists as paragraphs with "mso-list" styles and the bullet typed inside them.
function wordItem(el) {
  const style = el.getAttribute('style') || '';
  const level = /mso-list:[^;"]*level(\d+)/i.exec(style);
  if (!level) return null;
  return () => {
    const marker = [...el.querySelectorAll('span')].find(s => /mso-list:\s*ignore/i.test(s.getAttribute('style') || ''));
    const sign = (marker?.textContent || '').trim();
    marker?.remove();
    return { level: Number(level[1]) - 1, ordered: /^(\d+|[a-z]{1,4})[.)]$/i.test(sign), node: el };
  };
}

// A paragraph that starts with a typed bullet or number ("• item", "2) item").
function typedItem(pattern, ordered) {
  return (el) => {
    if (!/^(P|DIV)$/.test(el.tagName) || el.querySelector(BLOCKS) || !pattern.test(el.textContent)) return null;
    return () => {
      let left = pattern.exec(el.textContent)[0].length;
      const walker = el.ownerDocument.createTreeWalker(el, 4 /* text */);
      for (let node = walker.nextNode(); node && left > 0; node = walker.nextNode()) {
        const cut = Math.min(left, node.data.length);
        node.data = node.data.slice(cut);
        left -= cut;
      }
      return { level: 0, ordered, node: el };
    };
  };
}

// Gmail, Outlook and Google Docs write one element per line, with no space between them: those lines are joined into one
// paragraph, and a blank line starts the next one.
function joinLines(doc, parent, isLine) {
  let paragraph = null;
  let gap = false;   // true right after a paragraph of lines: its own bottom space stands for the first blank line
  for (const el of [...parent.children]) {
    const isBlank = /^(P|DIV|BR)$/.test(el.tagName) && blank(el);
    if (isBlank) {
      if (gap) el.remove();
      else el.replaceWith(doc.createElement('p'));
      gap = false;
      paragraph = null;
    } else if (isLine(el)) {
      // a <br> that ends a line adds nothing
      if (el.lastChild?.nodeName === 'BR') el.lastChild.remove();
      if (!paragraph) {
        paragraph = doc.createElement('p');
        const align = el.style.textAlign;
        if (align) paragraph.style.textAlign = align;
        el.before(paragraph);
      } else paragraph.appendChild(doc.createElement('br'));
      paragraph.append(...el.childNodes);
      el.remove();
      gap = true;
    } else {
      paragraph = null;
      gap = el.matches('ul,ol');   // a list has its own space below it too
    }
  }
}

export function cleanPastedHtml(html) {
  const doc = parse(html);
  const body = doc.body;
  const css = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n');
  const mso = /p\.MsoNormal[^{]*\{([^}]*)\}/i.exec(css)?.[1] || '';
  const msoLines = /margin(-bottom)?:\s*0/i.test(mso) && !/margin-bottom:\s*[1-9]/i.test(mso);
  // Copied from this editor: already in the right shape
  if (body.querySelector('[data-pm-slice]')) return html;
  body.querySelectorAll('style,meta,link,script,o\\:p').forEach(el => (el.tagName === 'O:P' && el.textContent ? el.replaceWith(...el.childNodes) : el.remove()));
  // Google Docs wraps everything in a <b> that is not bold
  body.querySelectorAll('b[id^="docs-internal-guid"]').forEach(el => el.replaceWith(...el.childNodes));
  const comments = doc.createTreeWalker(body, 128 /* comment */);
  const found = [];
  while (comments.nextNode()) found.push(comments.currentNode);
  found.forEach(node => node.remove());
  // pictures that only exist on the sender's computer cannot be emailed
  body.querySelectorAll('img').forEach(img => { if (!/^https?:\/\//i.test(img.getAttribute('src') || '')) img.remove(); });

  const isLine = (el) => {
    if (el.querySelector(BLOCKS)) return false;
    if (el.tagName === 'DIV') return true;
    if (el.tagName !== 'P') return false;
    if (msoLines && el.classList.contains('MsoNormal')) return true;
    return /^0(px|pt|cm|in)?$/.test(el.style.marginBottom);
  };
  // every element that holds blocks: the body, wrappers, table cells and list items
  const parents = [body, ...body.querySelectorAll('div,td,th,li,blockquote,section,article')].filter(el => [...el.children].some(c => c.matches(BLOCKS)));
  for (const parent of parents.reverse()) {
    toLists(doc, parent, wordItem);
    toLists(doc, parent, typedItem(BULLET, false));
    toLists(doc, parent, typedItem(NUMBER, true), 2);
    joinLines(doc, parent, isLine);
  }
  return body.innerHTML;
}

// Plain text (WhatsApp, Notepad, a chat window): "- " / "• " lines become bullets, "1." lines numbering, indented ones
// nest, blank lines separate paragraphs, and extra spaces and blank lines stay.
export function plainTextToHtml(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  if (lines.length < 2) return `<p>${escape(keepSpaces(lines[0] || ''))}</p>`;
  const doc = parse('');
  const out = doc.body;
  let words = [];
  let items = [];
  let blanks = 0;
  const flush = () => {
    if (words.length) out.appendChild(doc.createElement('p')).innerHTML = words.map(l => escape(keepSpaces(l))).join('<br>');
    if (items.length) out.appendChild(buildList(doc, items));
    words = [];
    items = [];
  };
  for (const line of lines) {
    if (!line.trim()) {
      flush();
      if (blanks++) out.appendChild(doc.createElement('p'));
      continue;
    }
    blanks = 0;
    const bullet = BULLET.exec(line);
    const number = NUMBER.exec(line);
    if (bullet || number) {
      if (words.length) flush();
      const indent = /^[\t ]*/.exec(line)[0].replace(/\t/g, '  ').length;
      const node = doc.createElement('p');
      node.textContent = line.slice((bullet || number)[0].length);
      items.push({ level: Math.floor(indent / 2), ordered: !bullet, node });
    } else {
      if (items.length) flush();
      words.push(line);
    }
  }
  flush();
  return out.innerHTML;
}

const STYLES = {
  ul: 'margin:1em 0;padding-left:32px;', ol: 'margin:1em 0;padding-left:32px;',
  table: 'border-collapse:collapse;margin:1em 0;width:100%;table-layout:fixed;',
  td: 'border:1px solid #bbbbbb;padding:6px 10px;vertical-align:top;text-align:left;',
  th: 'border:1px solid #bbbbbb;padding:6px 10px;vertical-align:top;text-align:left;background-color:#f2f2f2;',
  img: 'max-width:100%;height:auto;', blockquote: 'margin:1em 0;padding-left:12px;border-left:3px solid #cccccc;color:#555555;'
};
const addStyle = (el, css) => {
  const own = (el.getAttribute('style') || '').trim();
  if (!own.includes(css)) el.setAttribute('style', css + own);
};

// The editor's HTML as it is saved and emailed.
export function toEmailHtml(html) {
  const doc = parse(html);
  const body = doc.body;
  while (body.lastElementChild?.tagName === 'P' && blank(body.lastElementChild)) body.lastElementChild.remove();
  // a list item holds its words directly; paragraphs inside it would add space between the bullets
  body.querySelectorAll('li').forEach(li => {
    [...li.children].filter(c => c.tagName === 'P').forEach((p, i) => {
      if (i) p.before(doc.createElement('br'));
      if (p.getAttribute('style')) {
        const span = doc.createElement('span');
        span.setAttribute('style', `display:block;${p.getAttribute('style')}`);
        span.append(...p.childNodes);
        p.replaceWith(span);
      } else p.replaceWith(...p.childNodes);
    });
  });
  body.querySelectorAll('td>p,th>p').forEach(p => addStyle(p, 'margin:0;'));
  body.querySelectorAll('p').forEach(p => { if (!p.hasChildNodes()) p.appendChild(doc.createElement('br')); });
  // the editor's column hints would squeeze the table in a mail app
  body.querySelectorAll('colgroup').forEach(el => el.remove());
  body.querySelectorAll('table').forEach(el => el.removeAttribute('style'));
  for (const [tag, css] of Object.entries(STYLES)) body.querySelectorAll(tag).forEach(el => addStyle(el, css));
  body.querySelectorAll('li ul,li ol').forEach(el => el.setAttribute('style', 'margin:0;padding-left:28px;'));
  const walker = doc.createTreeWalker(body, 4 /* text */);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement.closest('pre')) node.data = node.previousSibling || node.parentElement.tagName !== 'P' ? node.data.replace(/ {2,}/g, run => ` ${NBSP.repeat(run.length - 1)}`) : keepSpaces(node.data);
  }
  // a {Column Name} must keep ordinary spaces to be filled in
  return body.innerHTML.replace(/\{[^{}<>]*\}/g, m => m.replace(/&nbsp;|\u00a0/g, ' '));
}

// Saved HTML back into the editor: an empty paragraph is saved as <p><br></p> and edited as <p></p>.
export const toEditorHtml = (html) => String(html || '').replace(/<p([^>]*)><br\s*\/?><\/p>/gi, '<p$1></p>');
