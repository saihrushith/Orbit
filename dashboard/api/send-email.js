import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://xpgmplgbqxmzphawhrnv.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhwZ21wbGdicXhtenBoYXdocm52Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1MDU2OTMsImV4cCI6MjEwNzA4MTY5M30.O7wQSz6xQlSRFpq8DWScLr6S5ix0ZDLj5poagCHVfQI';

export default async function handler(req, res) {
  // CORS configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, x-smtp-password'
  );

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { to, subject, html, text, inReplyTo, cc, senderName } = req.body || {};

  if (!to || !subject || (!html && !text)) {
    return res.status(400).json({ error: 'Missing required parameters: to, subject, and body' });
  }

  // 1. Resolve Hostinger SMTP Password:
  // Priority: 1. ENV variable, 2. Header, 3. Supabase app_settings table
  let smtpPassword = process.env.HOSTINGER_SMTP_PASSWORD || 
                     process.env.MARIA_EMAIL_PASSWORD || 
                     req.headers['x-smtp-password'] ||
                     '~@IY5/Fn2zA#';

  if (!smtpPassword) {
    try {
      const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
      const { data } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'hostinger_smtp_password')
        .maybeSingle();

      if (data && data.value) {
        smtpPassword = data.value.trim();
      }
    } catch (dbErr) {
      console.warn('Could not read hostinger_smtp_password from Supabase:', dbErr);
    }
  }

  if (!smtpPassword) {
    return res.status(400).json({
      success: false,
      error: 'SMTP password not configured',
      message: 'Please provide the password for maria@orbitmigrationadvisory.com to activate live Hostinger SMTP sending.'
    });
  }

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp.hostinger.com',
      port: 465,
      secure: true, // SSL/TLS
      auth: {
        user: 'maria@orbitmigrationadvisory.com',
        pass: smtpPassword
      },
      tls: {
        rejectUnauthorized: false
      }
    });

    const mailOptions = {
      from: `"${senderName || 'Maria • Orbit Migration Advisory'}" <maria@orbitmigrationadvisory.com>`,
      to: to,
      cc: cc || undefined,
      subject: subject,
      html: html || undefined,
      text: text || undefined,
      inReplyTo: inReplyTo || undefined,
      references: inReplyTo || undefined
    };

    const info = await transporter.sendMail(mailOptions);
    console.log('Dispatched email via Hostinger SMTP:', info.messageId);

    return res.status(200).json({
      success: true,
      messageId: info.messageId,
      envelope: info.envelope,
      response: info.response
    });
  } catch (error) {
    console.error('Hostinger SMTP delivery error:', error);
    return res.status(500).json({
      success: false,
      error: error.message || 'SMTP transmission failure'
    });
  }
}
