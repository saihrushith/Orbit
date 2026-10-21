import { assertSameOrigin, rateLimit, requireTeamMember, sendError } from './_lib/server.js';
import { sendWhatsAppText } from './_lib/whatsapp.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    assertSameOrigin(req);
    const { member, db } = await requireTeamMember(req, ['admin', 'sales']);
    rateLimit(`wa:${member.id}`, 30, 60_000);

    const { conversationId, phone, body, businessPhoneNumberId } = req.body || {};
    const message = await sendWhatsAppText(db, {
      conversationId,
      phone,
      body,
      businessPhoneNumberId,
      senderName: member.name
    });
    return res.status(200).json({ success: true, message });
  } catch (err) {
    if (err.message_row) {
      return res.status(err.status).json({ success: false, error: err.message, message: err.message_row });
    }
    return sendError(res, err);
  }
}
