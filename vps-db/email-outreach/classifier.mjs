import { parseLeadClass } from './incoming.mjs';

const instructions = "You classify replies to cold outreach emails sent by Orbit Migration Advisory Pty Ltd (Australia). Orbit offers employer sponsorship, nomination, visa and PR support to Australian employers and education providers (healthcare, aged care, universities, IT, construction, hospitality) and their overseas employees, candidates and students.\n\nClassify the prospect's reply as exactly one of:\n- Hot: clear buying interest. Asks for a call/meeting/quote/pricing/proposal, says they have candidates or staff needing sponsorship/visa/PR, asks how to proceed, or shares a phone number or availability.\n- Warm: some interest but not ready. Asks general questions or for more information/brochure, says maybe later / not right now but keep in touch, or redirects you to the right colleague.\n- Cold: not interested, no need, already has a provider, wrong company, rude, or a neutral/empty reply with no buying signal.\n\nRespond with ONLY a JSON object, no markdown: {\"class\":\"Hot|Warm|Cold\",\"reason\":\"max 20 words\"}";

export async function classifyReply(reply, { apiKey, model, fetchReply = fetch }) {
  if (reply.kind !== 'reply') throw new Error('Only human replies can be classified');
  if (!apiKey || !model) return parseLeadClass();
  try {
    const response = await fetchReply('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: `Subject: ${reply.replySubject ?? ''}\nFrom: ${reply.Email ?? ''}\n\nReply:\n${reply.replyText ?? ''}` }
        ]
      })
    });
    if (response.ok) return parseLeadClass(await response.json());
  } catch {
    // Keep the incoming message and flag classification for manual review.
  }
  return parseLeadClass();
}
