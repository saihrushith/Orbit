// What the worker does on LinkedIn's pages. Everything fails closed: when a page does not look as expected, nothing is sent.
// The browser is not disguised in any way. When LinkedIn asks for a check, the worker stops and a person takes over.
export const HOME = 'https://www.linkedin.com';
const tidy = text => String(text ?? '').replace(/\s+/g, ' ').trim();
// Names without emoji, badges and pronouns, for comparing a profile with a chat.
export const plainName = text => tidy(String(text ?? '').replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{M}\p{N}'. -]/gu, ' ')).toLowerCase();

const result = (state, reason, extra) => ({ state, reason, ...extra });

// 'signed_out' | 'checkpoint' | 'restricted' when the account needs a person, otherwise null.
export async function accountProblem(page) {
  const path = new URL(page.url()).pathname;
  if (/^\/(checkpoint|challenge)/.test(path)) return 'checkpoint';
  if (/^\/(login|uas\/login|authwall|signup|m\/login)/.test(path)) return 'signed_out';
  const text = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
  if (/(your account (is|has been) (temporarily )?restricted|we.ve (temporarily )?restricted your account)/i.test(text.slice(0, 5000))) return 'restricted';
  if (/(we.ve detected (unusual|automated)|let.s do a quick security check)/i.test(text.slice(0, 5000))) return 'checkpoint';
  return null;
}

const open = (page, url) => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });

export async function checkSignedIn(page) {
  await open(page, `${HOME}/feed/`);
  return new URL(page.url()).pathname.startsWith('/feed') && !await accountProblem(page)
    && page.locator('a[href*="/messaging"]').first().waitFor({ state: 'attached', timeout: 15_000 }).then(() => true, () => false);
}

const visible = (locator, timeout = 15_000) => locator.waitFor({ state: 'visible', timeout }).then(() => true, () => false);

// Opens the profile, writes the message and sends it. With test_only it stops before Send and empties the box.
// Results: sent, tested, failed (certainly not sent), needs_review (may have been sent), blocked (the account needs a person).
export async function sendMessage(page, { profile_url: url, body, test_only: testOnly }) {
  await open(page, url);
  const heading = page.locator('main h1').first();
  const loaded = await visible(heading, 20_000);
  const problem = await accountProblem(page);
  if (problem) return result('blocked', problem);
  if (!loaded) return result('failed', 'The profile did not open. Check the link.');
  const name = tidy(await heading.innerText());
  const card = page.locator('main section').filter({ has: page.locator('h1') }).first();
  // The badge beside the name, not a "1st" in someone's headline.
  if (!/[·•]\s*1st|1st degree connection/i.test(await card.innerText())) return result('failed', 'This person is not a connection, so LinkedIn does not allow a normal message.', { name });

  const button = card.getByRole('button', { name: /^Message\b/i }).or(card.getByRole('link', { name: /^Message\b/i })).filter({ visible: true }).first();
  if (!await visible(button, 10_000)) return result('failed', 'No Message button on this profile.', { name });
  await button.click();

  // The chat that belongs to this person, found by name: another chat may already be open.
  const boxes = page.locator('[contenteditable="true"][role="textbox"]').filter({ visible: true });
  if (!await visible(boxes.first(), 20_000)) {
    const blocked = await accountProblem(page);
    return blocked ? result('blocked', blocked) : result('failed', 'The chat did not open.', { name, layout: true });
  }
  const chats = page.locator('.msg-overlay-conversation-bubble, .msg-convo-wrapper, [role="dialog"]')
    .filter({ has: page.locator('[contenteditable="true"][role="textbox"]') }).filter({ visible: true });
  const matching = [];
  for (const chat of await chats.all()) {
    const title = await chat.locator('h2, header').first().innerText({ timeout: 5000 }).catch(() => '');
    if (plainName(title).includes(plainName(name))) matching.push(chat);
  }
  if (!plainName(name) || matching.length !== 1) return result('failed', 'Could not be sure the open chat belongs to this person, so nothing was sent.', { name, layout: true });
  const [chat] = matching;
  if (await chat.getByPlaceholder(/subject/i).count()) return result('failed', 'LinkedIn opened a paid InMail instead of a normal message.', { name });

  const box = chat.locator('[contenteditable="true"][role="textbox"]').first();
  const clear = async () => { await box.click(); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('Delete'); };
  await clear();
  // Enter can mean "send" in LinkedIn's settings, so new lines are typed with Shift+Enter.
  for (const [i, line] of body.split('\n').entries()) {
    if (i) await page.keyboard.press('Shift+Enter');
    if (line) await page.keyboard.insertText(line);
  }
  if (tidy(await box.innerText()) !== tidy(body)) {
    await clear();
    return result('failed', 'The message did not appear correctly in the box, so it was not sent.', { name, layout: true });
  }
  const send = chat.getByRole('button', { name: /^Send$/i }).first();
  const ready = await visible(send, 5000) && await send.isEnabled();
  if (testOnly || !ready) {
    const shot = await page.screenshot({ type: 'jpeg', quality: 55 }).catch(() => undefined);
    await clear();
    return ready ? result('tested', null, { name, shot }) : result('failed', 'The Send button was not ready.', { name, layout: true, shot });
  }

  const copies = async () => tidy(await chat.innerText()).split(tidy(body)).length - 1;
  try {
    const before = await copies(); // includes the one in the box
    await send.click({ timeout: 10_000 });
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(1000);
      if (await chat.getByText(/(failed to send|couldn.t send|not sent)/i).count()) break;
      if (!tidy(await box.innerText()) && await copies() >= before) return result('sent', null, { name });
    }
  } catch { /* it may have gone out: a person checks */ }
  return result('needs_review', 'LinkedIn did not confirm that this went out. Check the chat before sending again.', { name });
}

// Which of these people wrote last. Read from the chat list on the home page, so no chat is opened or marked as read.
export async function findReplies(page, people) {
  await open(page, `${HOME}/feed/`);
  const problem = await accountProblem(page);
  if (problem) return { problem, names: [] };
  const cards = page.locator('.msg-overlay-list-bubble li');
  if (!await visible(cards.first(), 5000)) {
    await page.locator('.msg-overlay-list-bubble header button').first().click({ timeout: 5000 }).catch(() => {});
    if (!await visible(cards.first(), 10_000)) return { names: [] };
  }
  const listed = await cards.evaluateAll(nodes => nodes.slice(0, 40).map(node => ({
    name: node.querySelector('[class*="participant-names"]')?.innerText ?? '',
    last: node.querySelector('[class*="message-snippet"]')?.innerText ?? ''
  })));
  const replied = new Set(listed.filter(c => c.last.trim() && !/^you\s*:/i.test(c.last.trim())).map(c => plainName(c.name)));
  return { names: people.filter(p => replied.has(plainName(p.name))).map(p => p.name) };
}
