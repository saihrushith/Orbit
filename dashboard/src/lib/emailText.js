// Mails saved before the line-break fix hold their whole text on one line. This puts paragraph breaks back so they can be read:
// every link goes on its own line and a long run of text breaks after every second sentence. Text that already has line breaks is left alone.
export function readableText(text) {
  const t = String(text || '');
  if (!t || t.includes('\n') || t.length < 240) return t;
  const withLinks = t.replace(/\s*(\(?\s*https?:\/\/\S+)/g, '\n$1\n');
  return withLinks
    .split('\n')
    .map((line) => {
      if (/^\(?\s*https?:\/\//.test(line.trim())) return line.trim();
      const sentences = line.trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
      const out = [];
      for (let i = 0; i < sentences.length; i += 2) out.push(sentences.slice(i, i + 2).join(' '));
      return out.join('\n\n');
    })
    .filter((line) => line !== '')
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n');
}

// The mail pipeline used to save a flat one-line copy wrapped in a div as the "HTML". That wrapper is not real HTML.
export const isFlatWrapper = (html) => /^<div style="font-family:sans-serif;font-size:13px;line-height:1\.5;">/.test(String(html || '')) && !/<br\s*\/?>/i.test(String(html || ''));
