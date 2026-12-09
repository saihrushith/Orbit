import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ImagePlus, IndentDecrease, IndentIncrease, Italic, Link2, Link2Off, List, ListOrdered, Minus, MousePointerClick, Quote, Redo2, RemoveFormatting, Strikethrough, Table2, Underline, Undo2 } from 'lucide-react';
import { sanitizeEmailHtml } from '../lib/security';
import { cleanPastedHtml, plainTextToHtml, toEditorHtml, toEmailHtml } from '../lib/emailEditorHtml';
import './richEmailEditor.css';

// The writing box of the email drafts. What it shows is what is emailed: same font and spacing, inline styles only.

const FONTS = ['Calibri', 'Arial', 'Georgia', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Courier New'];
const SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '24pt', '32pt'];
const IMAGE_WIDTHS = [['150', 'Small'], ['300', 'Medium'], ['500', 'Large'], ['', 'Full size']];

const buttonStyle = (color) => `display:inline-block;padding:10px 22px;background-color:${color};color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;`;

// A clickable button in the email: a link drawn as a button.
const EmailButton = Node.create({
  name: 'emailButton',
  group: 'block',
  atom: true,
  priority: 1000,
  addAttributes() {
    return { label: { default: 'Click here' }, href: { default: '' }, color: { default: '#1a73e8' }, align: { default: 'left' } };
  },
  parseHTML() {
    return [{ tag: 'p[data-email-button]', priority: 1000, getAttrs: el => {
      const a = el.querySelector('a');
      if (!a) return false;
      return { label: a.textContent, href: a.getAttribute('href') || '', color: el.getAttribute('data-email-button') || '#1a73e8', align: el.style.textAlign || 'left' };
    } }];
  },
  renderHTML({ node }) {
    const { label, href, color, align } = node.attrs;
    return ['p', { 'data-email-button': color, style: `text-align:${align};` }, ['a', { href, style: buttonStyle(color) }, label]];
  }
});

const extensions = [
  StarterKit.configure({ trailingNode: false, link: { openOnClick: false, autolink: true, defaultProtocol: 'https', HTMLAttributes: { target: null, rel: null, class: null }, isAllowedUri: (url, ctx) => /^\{/.test(url) || ctx.defaultValidate(url) } }),
  TextStyleKit.configure({ lineHeight: false }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Image,
  TableKit.configure({ table: { resizable: false } }),
  EmailButton
];

// "example.com" -> https://example.com; mail and phone links and {Column} placeholders stay as typed
const address = (value) => {
  const v = value.trim();
  if (!v || /^(https?:|mailto:|tel:|\{)/i.test(v)) return v;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? `mailto:${v}` : `https://${v}`;
};

function Tool({ label, icon: Icon, on, off, run }) {
  return <button type="button" className="re-tool" title={label} aria-label={label} aria-pressed={on} disabled={off}
    onMouseDown={event => event.preventDefault()} onClick={run}><Icon size={15} /></button>;
}

// The small form under the toolbar for a link, a picture or a button.
function Panel({ panel, set, apply, close }) {
  const field = (name, label, placeholder) => <input className="st-input" aria-label={label} placeholder={placeholder} value={panel[name]}
    onChange={event => set({ ...panel, [name]: event.target.value })}
    onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }} />;
  const ready = panel.url.trim() && (panel.kind !== 'image' || /^https:\/\//i.test(panel.url.trim()));
  return <div className="re-panel">
    {panel.kind === 'button' && field('label', 'Button text', 'Button text, like Book a call')}
    {field('url', panel.kind === 'image' ? 'Picture address' : 'Link address', panel.kind === 'image' ? 'Picture web address (https://…)' : 'https://…  or an email address')}
    {panel.kind === 'image' && field('label', 'Picture description', 'What the picture shows')}
    {panel.kind === 'button' && <input type="color" aria-label="Button colour" value={panel.color} onChange={event => set({ ...panel, color: event.target.value })} />}
    <button type="button" className="st-btn primary sm" disabled={!ready} onClick={apply}>{panel.kind === 'link' ? 'Apply link' : panel.kind === 'image' ? 'Add picture' : 'Add button'}</button>
    <button type="button" className="st-btn sm" onClick={close}>Cancel</button>
  </div>;
}

export default function RichEmailEditor({ html, onChange, fields = [], disabled = false, label = 'Email' }) {
  const last = useRef(html);
  const change = useRef(onChange);
  change.current = onChange;
  const [panel, setPanel] = useState(null);
  const editor = useEditor({
    extensions,
    content: toEditorHtml(sanitizeEmailHtml(html)),
    editable: !disabled,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: 're-page', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' },
      transformPastedHTML: pasted => sanitizeEmailHtml(cleanPastedHtml(pasted)),
      handlePaste: (view, event) => {
        const data = event.clipboardData;
        if (!data || data.getData('text/html') || !data.getData('text/plain')) return false;
        view.pasteHTML(plainTextToHtml(data.getData('text/plain')));
        return true;
      }
    },
    onUpdate: ({ editor: e }) => {
      last.current = e.isEmpty ? '' : toEmailHtml(e.getHTML());
      change.current(last.current);
    }
  });

  // the draft was changed from outside (undo changes, copy version A)
  useEffect(() => {
    if (editor && html !== last.current) {
      last.current = html;
      editor.commands.setContent(toEditorHtml(sanitizeEmailHtml(html)), { emitUpdate: false });
    }
  }, [html, editor]);
  useEffect(() => { editor?.setEditable(!disabled, false); }, [disabled, editor]);

  if (!editor) return null;
  const chain = () => editor.chain().focus();
  const style = editor.getAttributes('textStyle');
  const block = [1, 2, 3].find(level => editor.isActive('heading', { level })) || 0;
  const inTable = editor.isActive('table');
  const align = value => (editor.isActive('emailButton') ? chain().updateAttributes('emailButton', { align: value }).run() : chain().setTextAlign(value).run());

  // after a picture, button, table or line there must be a place to go on writing, or the next insert replaces it
  const insert = run => {
    run();
    if (editor.state.doc.lastChild.type.name !== 'paragraph') editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }, { updateSelection: false });
    const { selection, doc } = editor.state;
    if (selection.node) editor.commands.setTextSelection(Math.min(selection.to + 1, doc.content.size - 1));
  };
  const open = kind => {
    const button = editor.getAttributes('emailButton');
    setPanel({ kind, url: (kind === 'link' ? editor.getAttributes('link').href : kind === 'button' ? button.href : '') || '', label: kind === 'button' ? button.label || '' : '', color: button.color || '#1a73e8' });
  };
  const apply = () => {
    const url = address(panel.url);
    if (!url) return;
    if (panel.kind === 'image') insert(() => chain().setImage({ src: url, alt: panel.label.trim() }).run());
    else if (panel.kind === 'button') {
      const attrs = { href: url, label: panel.label.trim() || 'Click here', color: panel.color };
      if (editor.isActive('emailButton')) chain().updateAttributes('emailButton', attrs).run();
      else insert(() => chain().insertContent({ type: 'emailButton', attrs }).run());
    } else if (editor.state.selection.empty && !editor.isActive('link')) {
      chain().insertContent({ type: 'text', text: panel.url.trim(), marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else chain().extendMarkRange('link').setLink({ href: url }).run();
    setPanel(null);
  };

  return <div className="re">
    <div className="re-bar" role="toolbar" aria-label="Writing tools">
      <Tool label="Undo" icon={Undo2} off={!editor.can().undo()} run={() => chain().undo().run()} />
      <Tool label="Redo" icon={Redo2} off={!editor.can().redo()} run={() => chain().redo().run()} />
      <select aria-label="Paragraph style" value={block} onChange={e => (Number(e.target.value) ? chain().setHeading({ level: Number(e.target.value) }).run() : chain().setParagraph().run())}>
        <option value={0}>Normal text</option><option value={1}>Heading 1</option><option value={2}>Heading 2</option><option value={3}>Heading 3</option>
      </select>
      <select aria-label="Font" value={(style.fontFamily || '').split(',')[0].replace(/["']/g, '')} onChange={e => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}>
        <option value="">Font</option>{FONTS.map(font => <option key={font} value={font}>{font}</option>)}
      </select>
      <select aria-label="Font size" value={style.fontSize || ''} onChange={e => (e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run())}>
        <option value="">Size</option>{SIZES.map(size => <option key={size} value={size}>{size.replace('pt', '')}</option>)}
      </select>
      <i className="re-sep" />
      <Tool label="Bold" icon={Bold} on={editor.isActive('bold')} run={() => chain().toggleBold().run()} />
      <Tool label="Italic" icon={Italic} on={editor.isActive('italic')} run={() => chain().toggleItalic().run()} />
      <Tool label="Underline" icon={Underline} on={editor.isActive('underline')} run={() => chain().toggleUnderline().run()} />
      <Tool label="Strikethrough" icon={Strikethrough} on={editor.isActive('strike')} run={() => chain().toggleStrike().run()} />
      <label className="re-colour" title="Text colour">A<input type="color" aria-label="Text colour" defaultValue="#222222" onInput={e => chain().setColor(e.target.value).run()} /></label>
      <label className="re-colour re-mark" title="Highlight colour">A<input type="color" aria-label="Highlight colour" defaultValue="#fff59d" onInput={e => chain().setBackgroundColor(e.target.value).run()} /></label>
      <Tool label="Clear formatting" icon={RemoveFormatting} run={() => chain().unsetAllMarks().clearNodes().unsetTextAlign().run()} />
      <i className="re-sep" />
      <Tool label="Align left" icon={AlignLeft} on={editor.isActive({ textAlign: 'left' })} run={() => align('left')} />
      <Tool label="Align center" icon={AlignCenter} on={editor.isActive({ textAlign: 'center' })} run={() => align('center')} />
      <Tool label="Align right" icon={AlignRight} on={editor.isActive({ textAlign: 'right' })} run={() => align('right')} />
      <Tool label="Justify" icon={AlignJustify} on={editor.isActive({ textAlign: 'justify' })} run={() => align('justify')} />
      <i className="re-sep" />
      <Tool label="Bulleted list" icon={List} on={editor.isActive('bulletList')} run={() => chain().toggleBulletList().run()} />
      <Tool label="Numbered list" icon={ListOrdered} on={editor.isActive('orderedList')} run={() => chain().toggleOrderedList().run()} />
      <Tool label="Indent list item" icon={IndentIncrease} off={!editor.can().sinkListItem('listItem')} run={() => chain().sinkListItem('listItem').run()} />
      <Tool label="Outdent list item" icon={IndentDecrease} off={!editor.can().liftListItem('listItem')} run={() => chain().liftListItem('listItem').run()} />
      <Tool label="Quote" icon={Quote} on={editor.isActive('blockquote')} run={() => chain().toggleBlockquote().run()} />
      <Tool label="Divider line" icon={Minus} run={() => insert(() => chain().setHorizontalRule().run())} />
      <i className="re-sep" />
      <Tool label="Insert link" icon={Link2} on={editor.isActive('link')} run={() => open('link')} />
      <Tool label="Remove link" icon={Link2Off} off={!editor.isActive('link')} run={() => chain().extendMarkRange('link').unsetLink().run()} />
      <Tool label="Insert picture" icon={ImagePlus} run={() => open('image')} />
      <Tool label="Insert button" icon={MousePointerClick} on={editor.isActive('emailButton')} run={() => open('button')} />
      <Tool label="Insert table" icon={Table2} off={inTable} run={() => insert(() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())} />
      {fields.length > 0 && <select aria-label="Insert contact field" value="" onChange={e => chain().insertContent({ type: 'text', text: `{${e.target.value}}` }).run()}>
        <option value="" disabled>Insert field</option>{fields.map(name => <option key={name} value={name}>{name}</option>)}
      </select>}
    </div>
    {inTable && <div className="re-bar re-context">
      {[['Add row', 'addRowAfter'], ['Add column', 'addColumnAfter'], ['Delete row', 'deleteRow'], ['Delete column', 'deleteColumn'], ['Delete table', 'deleteTable']].map(([name, command]) =>
        <button key={command} type="button" className="st-btn sm" onMouseDown={e => e.preventDefault()} onClick={() => chain()[command]().run()}>{name}</button>)}
    </div>}
    {editor.isActive('image') && <div className="re-bar re-context"><span>Picture size</span>
      {IMAGE_WIDTHS.map(([width, name]) => <button key={name} type="button" className="st-btn sm" onMouseDown={e => e.preventDefault()}
        onClick={() => chain().updateAttributes('image', { width: width || null }).run()}>{name}</button>)}
    </div>}
    {panel && <Panel panel={panel} set={setPanel} apply={apply} close={() => setPanel(null)} />}
    <EditorContent editor={editor} />
  </div>;
}
