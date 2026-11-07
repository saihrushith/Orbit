const codeBox = document.getElementById('code');
const status = document.getElementById('status');

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' IST' : 'not yet');

async function render() {
  const s = await chrome.storage.local.get(['token', 'own', 'queue', 'lastSentAt', 'lastSeenAt', 'rejected', 'stats', 'statsAt']);
  codeBox.value = s.token || '';
  const lines = [];
  if (!s.token) lines.push('Not set up yet. Paste the setup code and tap Save.');
  else if (s.rejected) lines.push('<span class="bad">The setup code was not accepted. Ask your admin for a new one.</span>');
  else lines.push('Running.');
  lines.push('WhatsApp number: ' + (s.own || 'open WhatsApp Web to detect it'));
  lines.push('Last message counted: ' + when(s.lastSeenAt));
  lines.push('Last sent to the dashboard: ' + when(s.lastSentAt));
  lines.push('Waiting to send: ' + ((s.queue || []).length));
  if (s.stats) {
    const t = s.stats;
    lines.push('<hr>What it has seen since WhatsApp Web was opened (' + when(s.statsAt) + '):');
    lines.push('Message rows: ' + t.rows + ' (message codes ' + (t.plain || 0) + ', one-to-one ' + t.direct + ', hidden-number ' + t.lid + ', group ' + t.group + ')');
    if (t.otherShapes && t.otherShapes.length) lines.push('Unrecognised row ids (digits hidden): ' + t.otherShapes.join(' | '));
    lines.push('Counted: ' + t.counted + '. Number read from chat header: ' + t.numberFromHeader + '. Number from WhatsApp contacts: ' + (t.numberFromMap || 0) + ' (contacts found ' + (t.contactsMapped || 0) + ')' + '. No number found: ' + t.noNumber + '. Direction unclear: ' + (t.noDirection || 0) + '. Not a message: ' + (t.notMessage || 0) + '. Chats opened (history skipped): ' + t.history);
  } else if (s.token) {
    lines.push('<hr>Nothing seen yet. Open WhatsApp Web (web.whatsapp.com) and reload it once.');
  }
  status.innerHTML = lines.join('<br>');
}

document.getElementById('save').addEventListener('click', async () => {
  await chrome.storage.local.set({ token: codeBox.value.trim(), rejected: false });
  chrome.runtime.sendMessage({ type: 'flush' });
  render();
});

render();
