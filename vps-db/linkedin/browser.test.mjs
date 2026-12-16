// The browser steps against mock LinkedIn pages in a real Chromium, and the sign-in page end to end.
// The mock copies the parts of LinkedIn the steps rely on; only a signed-in account can show whether LinkedIn still looks like this.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test, { after, before } from 'node:test';
import { chromium } from 'playwright';
import { accountProblem, checkSignedIn, findReplies, sendMessage } from './linkedin.mjs';
import { apiKey, ticketFor } from './keys.mjs';
import { createApi, createBrowser } from './service.mjs';

let chrome;
before(async () => { chrome = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined }); });
after(() => chrome.close());

const profile = ({ name = 'Asha Rao', degree = '1st', button = '<button id="m">Message Asha</button>', title = name, subject = '', deliver = true, garble = false } = {}) => `
<main><section><h1>${name}</h1><span>· ${degree}</span>${button}</section><section><h1>Other</h1><button>Message someone else</button></section></main>
<div class="msg-overlay-conversation-bubble"><header><h2>Old Chat</h2></header><div contenteditable="true" role="textbox"></div><button>Send</button></div>
<div id="chat"></div><script>window.sent = [];
document.getElementById('m')?.addEventListener('click', () => {
  document.getElementById('chat').innerHTML = '<div class="msg-overlay-conversation-bubble"><header><h2>${title}</h2></header>${subject}<ul></ul><div id="b" contenteditable="true" role="textbox" style="min-height:20px"></div><button id="s" disabled>Send</button></div>';
  const b = document.getElementById('b'), s = document.getElementById('s');
  b.addEventListener('input', () => { if (${garble}) b.innerText = 'x'; s.disabled = !b.innerText.trim(); });
  s.onclick = () => { if (!${deliver}) return; window.sent.push(b.innerText); const li = document.createElement('li'); li.innerText = b.innerText; document.querySelector('#chat ul').append(li); b.innerHTML = ''; };
});</script>`;

// Every request is answered here, so a test never reaches LinkedIn itself.
async function open(html) {
  const page = await chrome.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  return page;
}
const job = { profile_url: 'https://www.linkedin.com/in/asha/', body: 'Hi Asha,\n\nAre you free this week?', test_only: false };

test('sends to the right chat and confirms it, keeping the line breaks', async () => {
  const page = await open(profile());
  assert.deepEqual(await sendMessage(page, job), { state: 'sent', reason: null, name: 'Asha Rao' });
  const sent = await page.evaluate(() => window.sent);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Hi Asha,\n+Are you free this week\?/);
  await page.close();
});

test('a test stops before Send and empties the box', async () => {
  const page = await open(profile());
  const out = await sendMessage(page, { ...job, test_only: true });
  assert.equal(out.state, 'tested');
  assert.ok(out.shot.length > 1000);
  assert.deepEqual(await page.evaluate(() => [window.sent.length, document.getElementById('b').innerText.trim()]), [0, '']);
  await page.close();
});

for (const [what, options, reason] of [
  ['someone who is not a connection', { degree: '2nd</span><span>1st place winner' }, /not a connection/],
  ['a profile without a Message button', { button: '' }, /No Message button/],
  ['a chat that belongs to someone else', { title: 'Bala Iyer' }, /Could not be sure/],
  ['a paid InMail', { subject: '<input placeholder="Subject (optional)">' }, /InMail/],
  ['a box that changed the text', { garble: true }, /did not appear correctly/]
]) {
  test(`does not send to ${what}`, async () => {
    const page = await open(profile(options));
    const out = await sendMessage(page, job);
    assert.equal(out.state, 'failed');
    assert.match(out.reason, reason);
    assert.deepEqual(await page.evaluate(() => window.sent), []);
    await page.close();
  });
}

test('an unconfirmed send asks a person to check', { timeout: 60_000 }, async () => {
  const page = await open(profile({ deliver: false }));
  assert.equal((await sendMessage(page, job)).state, 'needs_review');
  await page.close();
});

test('stops for a sign-in page, a security check and a restriction', async () => {
  for (const [path, html, problem] of [
    ['/login', '<h1>Sign in</h1>', 'signed_out'],
    ['/checkpoint/challenge/1', '<h1>Check</h1>', 'checkpoint'],
    ['/in/asha/', '<main><h1>Asha</h1><p>Your account has been temporarily restricted</p></main>', 'restricted']
  ]) {
    const page = await open(html);
    await page.goto(`https://www.linkedin.com${path}`);
    assert.equal(await accountProblem(page), problem);
    if (problem === 'restricted') assert.deepEqual(await sendMessage(page, job), { state: 'blocked', reason: problem });
    await page.close();
  }
});

test('finds who wrote last without opening a chat', async () => {
  const card = (name, last) => `<li><h3 class="msg-conversation-listitem__participant-names">${name}</h3><p class="msg-conversation-card__message-snippet">${last}</p></li>`;
  const page = await open(`<a href="/messaging/">Messaging</a><aside class="msg-overlay-list-bubble"><ul>${card('Asha Rao', 'Asha: Yes, Friday works')}${card('Bala Iyer', 'You: Hi Bala')}</ul></aside>`);
  assert.deepEqual(await findReplies(page, [{ name: 'Asha Rao' }, { name: 'Bala Iyer' }]), { names: ['Asha Rao'] });
  assert.equal(await checkSignedIn(page), true);
  await page.close();
});

test('the sign-in page shows the browser, passes typing on, and its link works once', { timeout: 60_000 }, async () => {
  const secret = randomBytes(32).toString('hex');
  const remote = await chrome.newContext({ viewport: { width: 1280, height: 800 } });
  let signedIn = false;
  await remote.route('**/*', route => {
    const at = new URL(route.request().url()).pathname;
    return route.fulfill({ contentType: 'text/html', body: at === '/feed/' && signedIn ? '<a href="/messaging/">Messaging</a>' : '<input id="u" style="position:absolute;left:400px;top:300px;width:400px;height:60px">' });
  });
  const queries = [];
  const pool = { query: async sql => { queries.push(sql); return { rows: [] }; } };
  const browser = createBrowser(async () => remote);
  // Chromium treats localhost as secure, so the Secure cookie works here as it does behind HTTPS.
  let origin;
  const start = port => { origin = `http://localhost:${port}`; };
  const probe = createApi({ pool, browser, secret, origin: 'x' }).server;
  await new Promise(done => probe.listen(0, done));
  const { port } = probe.address();
  await new Promise(done => probe.close(done));
  start(port);
  const { server, loginActive } = createApi({ pool, browser, secret, origin });
  await new Promise(done => server.listen(port, done));
  try {
    const link = `${origin}/login#${ticketFor(secret, String(Date.now() + 60_000), randomBytes(16).toString('hex'))}`;
    const person = await chrome.newPage({ viewport: { width: 500, height: 900 } }); // a narrow window
    await person.goto(`${origin}/health`); // where the person came from
    await person.goto(link);
    await person.getByText('Click a box in the picture').waitFor();
    assert.equal(loginActive(), true);
    const view = person.locator('#view');
    await view.waitFor();
    const box = await view.boundingBox();
    await view.click({ position: { x: 600 / 1280 * box.width, y: 330 / 800 * box.height } });
    await person.keyboard.type('ab c');
    await person.keyboard.press('Backspace');
    await person.keyboard.type('d');
    const field = (await browser.page()).locator('#u');
    for (let i = 0; i < 50 && await field.inputValue() !== 'ab d'; i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(await field.inputValue(), 'ab d');
    await person.getByRole('button', { name: 'I am signed in' }).click();
    await person.getByText('Finish signing in').waitFor();
    assert.equal(loginActive(), true);
    signedIn = true;
    await person.getByRole('button', { name: 'I am signed in' }).click();
    await person.getByText('Taking you back to Orbit').waitFor();
    assert.equal(loginActive(), false);
    await person.waitForURL(`${origin}/health`);
    assert.ok(queries.some(q => q.includes('signed_in = true')));
    const again = await chrome.newPage();
    await again.goto(link);
    await again.getByText('This link has expired').waitFor();

    const post = (path, headers = {}) => fetch(origin + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' }).then(r => r.status);
    assert.equal(await post('/api/list'), 401);
    assert.equal(await post('/api/list', { 'x-orbit-linkedin-key': secret }), 401);
    assert.equal(await post('/api/settings', { 'x-orbit-linkedin-key': apiKey(secret) }), 200);
    assert.equal(await post('/login/start'), 403);
    assert.equal(await post('/login/input', { origin }), 401);
    assert.equal((await fetch(`${origin}/login/frame`)).status, 401);
  } finally { server.closeAllConnections(); server.close(); await remote.close(); }
});
