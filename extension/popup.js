const codeBox = document.getElementById('code');
const status = document.getElementById('status');

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' IST' : 'not yet');

async function render() {
  const s = await chrome.storage.local.get(['token', 'own', 'queue', 'lastSentAt', 'lastSeenAt', 'rejected']);
  codeBox.value = s.token || '';
  const lines = [];
  if (!s.token) lines.push('Not set up yet. Paste the setup code and tap Save.');
  else if (s.rejected) lines.push('<span class="bad">The setup code was not accepted. Ask your admin for a new one.</span>');
  else lines.push('Running.');
  lines.push('WhatsApp number: ' + (s.own || 'open WhatsApp Web to detect it'));
  lines.push('Last message seen: ' + when(s.lastSeenAt));
  lines.push('Last sent to the dashboard: ' + when(s.lastSentAt));
  lines.push('Waiting to send: ' + ((s.queue || []).length));
  status.innerHTML = lines.join('<br>');
}

document.getElementById('save').addEventListener('click', async () => {
  await chrome.storage.local.set({ token: codeBox.value.trim(), rejected: false });
  chrome.runtime.sendMessage({ type: 'flush' });
  render();
});

render();
