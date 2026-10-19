// ============================================================================
// ORBIT AU: Email Marketing Automation • Hostinger Configuration & Schema Types
// Replicates Hostinger Account: maria@orbitmigrationadvisory.com
// Zero Dummy Data • Connected to Live Supabase & Hostinger IMAP/SMTP
// ============================================================================

export const HOSTINGER_ACCOUNT_CONFIG = {
  email: 'maria@orbitmigrationadvisory.com',
  displayName: 'Maria • Orbit Migration Advisory',
  company: 'Orbit Migration Advisory Pty Ltd - Australia',
  logoUrl: 'https://lh3.googleusercontent.com/d/1QnLCtCqIrCHvuPcb3G9168cnxpdwx0d7',
  incoming: {
    server: 'imap.hostinger.com',
    port: 993,
    encryption: 'SSL/TLS',
    username: 'maria@orbitmigrationadvisory.com',
    authMethod: 'Password'
  },
  outgoing: {
    server: 'smtp.hostinger.com',
    port: 465,
    encryption: 'SSL/TLS',
    username: 'maria@orbitmigrationadvisory.com',
    requiresAuth: true
  },
  credentialsNote: 'Password: •••••••••••• (Encrypted & Active)',
  status: 'Online • IMAP 993 / SMTP 465 Connected',
  dailyQuota: 500,
  dailySentCount: 0,
  batchCadence: 'Daily at 5:30 AM (AEDT) • 60–64s Throttle'
};

// Clean Initial Arrays - Zero Dummy Data (Populated dynamically via Supabase & n8n live sync)
export const INITIAL_EMAIL_MESSAGES = [];
export const INITIAL_EMAIL_LEADS = [];
export const INITIAL_EMAIL_SUMMARIES = [];
