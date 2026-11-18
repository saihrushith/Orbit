// Files attached to an email in the email dashboards. The same limits are checked in the browser (before sending) and on the server (api/send-email.js).
// A file travels inside the JSON request as base64, and a Vercel function accepts about 4.5 MB per request, so the files add up to 3 MB at most.
export const MAX_FILES = 5;
export const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
// Programs and scripts: mail servers refuse them and they are how malware travels.
export const BLOCKED = /\.(exe|bat|cmd|com|scr|msi|js|jse|vbs|vbe|wsf|ps1|jar|dll|lnk|reg|hta|cpl|sh)$/i;

export const cleanFileName = (name) => String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 150) || 'file';

export function sizeText(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

// What is wrong with a list of { name, size }, as a sentence, or '' when it can be sent.
export function attachmentProblem(files) {
  const list = Array.isArray(files) ? files : [];
  if (list.length > MAX_FILES) return `Attach at most ${MAX_FILES} files`;
  const blocked = list.find(f => BLOCKED.test(String(f?.name ?? '')));
  if (blocked) return `${cleanFileName(blocked.name)} cannot be sent: programs and scripts are not allowed`;
  const total = list.reduce((t, f) => t + (Number(f?.size) || 0), 0);
  if (total > MAX_TOTAL_BYTES) return `The files are ${sizeText(total)} together. The limit is ${sizeText(MAX_TOTAL_BYTES)}`;
  return '';
}

// In the browser: one File -> { name, type, size, data (base64) }.
export const readAttachment = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, type: file.type || 'application/octet-stream', size: file.size, data: String(reader.result).split(',')[1] || '' });
  reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
  reader.readAsDataURL(file);
});

// On the server: the request's attachments -> [{ filename, contentType, content: Buffer }] for nodemailer, or throws Error(message) with `status` 400.
export function decodeAttachments(raw) {
  if (raw === undefined || raw === null) return [];
  const bad = (message) => Object.assign(new Error(message), { status: 400 });
  if (!Array.isArray(raw)) throw bad('Invalid attachments');
  if (raw.length > MAX_FILES) throw bad(`Attach at most ${MAX_FILES} files`);
  let total = 0;
  const out = raw.map((a) => {
    const filename = cleanFileName(a?.name);
    if (BLOCKED.test(filename)) throw bad(`${filename} cannot be sent: programs and scripts are not allowed`);
    if (typeof a?.data !== 'string' || !/^[A-Za-z0-9+/=\s]*$/.test(a.data)) throw bad(`${filename} could not be read`);
    const content = Buffer.from(a.data, 'base64');
    total += content.length;
    if (total > MAX_TOTAL_BYTES) throw bad(`The files are too big together. The limit is ${sizeText(MAX_TOTAL_BYTES)}`);
    const type = typeof a?.type === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(a.type) ? a.type : 'application/octet-stream';
    return { filename, contentType: type, content };
  });
  return out;
}
