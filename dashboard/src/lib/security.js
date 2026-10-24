// HTML safety helpers for content that is rendered with dangerouslySetInnerHTML.
// (Authentication lives in teamAuth.js and is enforced by Orbit DB RLS.)
import DOMPurify from 'dompurify';

/**
 * Escapes HTML special characters so untrusted text renders as text.
 */
export function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Kept for existing callers
export const sanitizeText = escapeHtml;

// Open links from emails in a new tab without giving the target page access to ours
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.getAttribute('href')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/**
 * Sanitizes email HTML (inbound mail is attacker-controlled): strips scripts,
 * event handlers, javascript: URLs, forms, iframes and other active content
 * while keeping normal formatting, tables, images and inline styles.
 */
export function sanitizeEmailHtml(html) {
  if (typeof html !== 'string' || !html) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    FORBID_ATTR: ['srcset', 'formaction', 'action']
  });
}
