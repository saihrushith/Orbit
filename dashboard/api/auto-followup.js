// Server-side WhatsApp auto follow-up job.
// Trigger it on a schedule (n8n Schedule node, Vercel Cron on Pro, or any cron
// service) with:  Authorization: Bearer <CRON_SECRET>
// (scheduled runs also need SUPABASE_SERVICE_ROLE_KEY, since no user is signed in).
// Signed-in admins can run it from the dashboard with their own login; no setup needed.
import { timingSafeEqual } from 'node:crypto';
import { BRANCHES, determineLeadBranch } from '../src/lib/branches.js';
import { FOLLOWUP_CONFIG, evaluateConversationFollowup, generateFollowupMessage } from '../src/lib/followupRules.js';
import { getAdminClient, sendError, HttpError, requireTeamMember } from './_lib/server.js';
import { sendWhatsAppText } from './_lib/whatsapp.js';

export const config = { maxDuration: 60 };

const MAX_SENDS_PER_RUN = 20;
const PAUSE_BETWEEN_SENDS_MS = 1000;

function hasCronSecret(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.authorization || '';
  const provided = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

// Returns the database client to run the job with
async function authorize(req) {
  if (hasCronSecret(req)) {
    const admin = getAdminClient();
    if (!admin) throw new HttpError(503, 'Scheduled runs need SUPABASE_SERVICE_ROLE_KEY. Use "Scan & Send Now" in the dashboard instead.');
    return admin;
  }
  const { db } = await requireTeamMember(req, ['admin']);
  return db;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const supabase = await authorize(req);

    const { data: setting } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'auto_followup_enabled')
      .maybeSingle();
    if (setting?.value !== 'true') {
      return res.status(200).json({ success: true, status: 'disabled', sent: 0 });
    }

    const now = Date.now();
    const windowStart = new Date(now - FOLLOWUP_CONFIG.MAX_WINDOW_HOURS * 3600_000).toISOString();
    const gapCutoff = new Date(now - FOLLOWUP_CONFIG.GAP_HOURS * 3600_000).toISOString();

    const { data: candidates, error } = await supabase
      .from('conversations')
      .select('*')
      .gt('last_inbound_at', windowStart)
      .lt('last_message_at', gapCutoff)
      .order('last_inbound_at', { ascending: true })
      .limit(500);
    if (error) throw new HttpError(500, `Could not load conversations: ${error.message}`);

    const results = [];
    for (const conv of candidates || []) {
      if (results.filter(r => r.status === 'sent').length >= MAX_SENDS_PER_RUN) break;

      const evaluation = evaluateConversationFollowup(conv, now);
      if (!evaluation.eligible) continue;

      // Atomic claim: only one concurrent run can win a given conversation.
      const { data: followupNumber, error: claimErr } = await supabase.rpc('claim_auto_followup', {
        p_conversation_id: conv.id,
        p_gap_hours: FOLLOWUP_CONFIG.GAP_HOURS,
        p_window_hours: FOLLOWUP_CONFIG.MAX_WINDOW_HOURS
      });
      if (claimErr) throw new HttpError(500, `claim_auto_followup failed: ${claimErr.message}`);
      if (!followupNumber) continue;

      const branch = determineLeadBranch(conv);
      const businessPhoneNumberId = conv.business_phone_number_id || BRANCHES[branch]?.businessPhoneNumberId;

      try {
        await sendWhatsAppText(supabase, {
          conversationId: conv.id,
          phone: conv.phone,
          body: generateFollowupMessage(followupNumber),
          businessPhoneNumberId,
          senderName: 'Orbit Auto-Followup',
          senderType: 'ai'
        });
        results.push({ id: conv.id, followupNumber, status: 'sent' });
      } catch (err) {
        results.push({ id: conv.id, followupNumber, status: 'failed', error: err.message });
      }
      await new Promise(r => setTimeout(r, PAUSE_BETWEEN_SENDS_MS));
    }

    return res.status(200).json({
      success: true,
      status: 'active',
      sent: results.filter(r => r.status === 'sent').length,
      failed: results.filter(r => r.status === 'failed').length,
      results
    });
  } catch (err) {
    return sendError(res, err);
  }
}
