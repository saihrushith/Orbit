import React, { useLayoutEffect, useRef, useState } from 'react';
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Link, RemoveFormatting, Undo2, Redo2, Quote, AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { sanitizeEmailHtml } from '../lib/security';

const tools = [
  ['undo', 'Undo', Undo2], ['redo', 'Redo', Redo2], ['bold', 'Bold', Bold],
  ['italic', 'Italic', Italic], ['underline', 'Underline', Underline],
  ['strikeThrough', 'Strikethrough', Strikethrough], ['insertUnorderedList', 'Bulleted list', List],
  ['insertOrderedList', 'Numbered list', ListOrdered], ['justifyLeft', 'Align left', AlignLeft],
  ['justifyCenter', 'Align center', AlignCenter], ['justifyRight', 'Align right', AlignRight], ['removeFormat', 'Clear formatting', RemoveFormatting]
];

export default function EmailWritingEditor({ html, onChange, label = 'Email', disabled = false }) {
  const editor = useRef(null);
  const savedRange = useRef(null);
  const lastInput = useRef(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState('');
  useLayoutEffect(() => {
    if (html !== lastInput.current) {
      editor.current.innerHTML = sanitizeEmailHtml(html);
      lastInput.current = html;
      savedRange.current = null;
    }
  }, [html]);

  const remember = () => {
    const selection = document.getSelection();
    if (selection?.rangeCount && editor.current.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      savedRange.current = selection.getRangeAt(0).cloneRange();
    }
  };
  const change = () => {
    const text = editor.current.innerText ?? editor.current.textContent;
    const value = text.trim() ? sanitizeEmailHtml(editor.current.innerHTML) : '';
    lastInput.current = value;
    onChange(value, text);
    remember();
  };
  const execute = (command, value = null) => {
    editor.current.focus();
    if (savedRange.current && editor.current.contains(savedRange.current.commonAncestorContainer)) {
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
    document.execCommand(command, false, value);
    change();
  };
  const keepSelection = event => event.preventDefault();
  return (
    <div>
      <div role="group" aria-label="Writing tools" className="st-row" style={{ gap: 4, marginBottom: 6 }}>
        <select className="st-input" aria-label="Paragraph style" value="" disabled={disabled}
          onMouseDown={remember} onChange={event => execute('formatBlock', event.target.value)}>
          <option value="" disabled>Style</option>
          <option value="p">Normal</option>
          <option value="h2">Heading</option>
          <option value="h3">Subheading</option>
        </select>
        <select className="st-input" aria-label="Font size" value="" disabled={disabled}
          onMouseDown={remember} onChange={event => execute('fontSize', event.target.value)}>
          <option value="" disabled>Size</option>
          <option value="2">Small</option>
          <option value="3">Normal</option>
          <option value="4">Large</option>
          <option value="5">Extra large</option>
        </select>
        {tools.map(([command, title, Icon]) => (
          <button type="button" key={command} className="st-btn sm icon" title={title} aria-label={title} disabled={disabled}
            onMouseDown={keepSelection} onClick={() => execute(command)}><Icon size={15} /></button>
        ))}
        <button type="button" className="st-btn sm icon" title="Quote" aria-label="Quote" disabled={disabled}
          onMouseDown={keepSelection} onClick={() => execute('formatBlock', 'blockquote')}><Quote size={15} /></button>
        <button type="button" className="st-btn sm icon" title="Insert link" aria-label="Insert link" disabled={disabled}
          onMouseDown={keepSelection} onClick={() => { remember(); setLinkOpen(!linkOpen); }}><Link size={15} /></button>
      </div>
      {linkOpen && <div className="st-row" style={{ marginBottom: 6 }}>
        <input type="url" aria-label="Link URL" className="st-input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com" />
        <button type="button" className="st-btn" disabled={disabled || !/^https?:\/\/[^\s]+$/i.test(url.trim())}
          onClick={() => {
            if (savedRange.current && !savedRange.current.collapsed) execute('createLink', url.trim());
            else {
              const anchor = document.createElement('a');
              anchor.href = url.trim();
              anchor.textContent = url.trim();
              execute('insertHTML', anchor.outerHTML);
            }
            setUrl('');
            setLinkOpen(false);
          }}>Apply link</button>
      </div>}
      <div ref={editor} role="textbox" aria-label={label} aria-multiline="true" aria-disabled={disabled}
        contentEditable={!disabled} className="st-input" style={{ minHeight: 180, height: 'auto', padding: 10, overflowWrap: 'anywhere' }}
        onInput={change} onKeyUp={remember} onMouseUp={remember}
        onDrop={event => event.preventDefault()}
        onPaste={event => {
          event.preventDefault();
          document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
          change();
        }} />
    </div>
  );
}
