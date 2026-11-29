import nodemailer from 'nodemailer';

interface SendOtpEmailOptions {
  to: string;
  code: string;
  fullName?: string;
  isNewUser?: boolean;
  purpose?: 'SIGNUP' | 'RESET_PASSWORD' | 'LOGIN';
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  devCode?: string;
  simulated?: boolean;
}

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_SENDER_NAME = 'TrustTag';

interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Sender address: EMAIL_FROM (must be a verified sender in Brevo), else SMTP_USER. */
function getSender(): { name: string; email: string } | null {
  const email = (process.env.EMAIL_FROM || process.env.SMTP_USER || '').trim();
  if (!email) return null;
  const name = (process.env.EMAIL_FROM_NAME || DEFAULT_SENDER_NAME).trim();
  return { name, email };
}

/**
 * Brevo transactional email over HTTPS. Preferred in production because
 * Render's free plan blocks outbound SMTP ports (25/465/587).
 */
async function sendViaBrevo(apiKey: string, mail: OutgoingEmail): Promise<string | undefined> {
  const sender = getSender();
  if (!sender) {
    throw new Error('EMAIL_FROM is not set (verified Brevo sender address required)');
  }

  const res = await fetch(BREVO_API_URL, {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: [{ email: mail.to }],
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Brevo ${res.status}: ${body?.message || body?.code || 'unknown error'}`);
  }
  return body?.messageId;
}

/** SMTP fallback (local dev or a paid Render instance). */
function createSmtpTransport() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS ? process.env.SMTP_PASS.replace(/\s+/g, '') : undefined;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
}

async function sendViaSmtp(
  transporter: NonNullable<ReturnType<typeof createSmtpTransport>>,
  mail: OutgoingEmail
): Promise<string | undefined> {
  const sender = getSender();
  const from = sender ? `"${sender.name}" <${sender.email}>` : process.env.SMTP_FROM;
  const info = await transporter.sendMail({
    from,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
  return info.messageId;
}

/**
 * Send branded 6-digit verification code email
 */
export async function sendOtpEmail(options: SendOtpEmailOptions): Promise<SendEmailResult> {
  const { to, code, fullName, isNewUser, purpose } = options;
  const cleanEmail = to.trim().toLowerCase();

  const greeting = fullName ? `Hurmatli <b>${escapeHtml(fullName)}</b>,` : 'Assalomu alaykum,';

  let emailSubject = `[${code}] - TrustTag tasdiqlash kodi`;
  let actionText = "TrustTag xizmatidan foydalanish uchun quyidagi tasdiqlash kodidan foydalaning:";

  if (purpose === 'SIGNUP' || isNewUser) {
    emailSubject = `[${code}] - TrustTag ro'yxatdan o'tish kodi`;
    actionText = "TrustTag xavfsiz P2P bozorida yangi hisob ochish va parolingizni o'rnatish uchun quyidagi tasdiqlash kodidan foydalaning:";
  } else if (purpose === 'RESET_PASSWORD') {
    emailSubject = `[${code}] - TrustTag parolni tiklash kodi`;
    actionText = "TrustTag hisobingiz parolini yangilash uchun quyidagi bir martalik tasdiqlash kodidan foydalaning:";
  }

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TrustTag Tasdiqlash Kodi</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F3F4F6; margin: 0; padding: 24px 12px; color: #1F2937;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 520px; margin: 0 auto; background-color: #FFFFFF; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); border: 1px solid #E5E7EB;">
    <!-- Header -->
    <tr>
      <td style="padding: 28px 24px 20px; text-align: center; background: linear-gradient(135deg, #0F172A 0%, #1E3A8A 100%);">
        <h1 style="color: #FFFFFF; margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">🛡️ TrustTag</h1>
        <p style="color: #93C5FD; margin: 6px 0 0; font-size: 13px;">O'zbekistonning Kafolatlangan P2P Bozor Platformasi</p>
      </td>
    </tr>

    <!-- Body Content -->
    <tr>
      <td style="padding: 32px 28px 24px;">
        <p style="font-size: 15px; margin: 0 0 12px; color: #374151;">${greeting}</p>
        <p style="font-size: 14px; line-height: 22px; margin: 0 0 24px; color: #4B5563;">${actionText}</p>

        <!-- OTP Code Box -->
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin: 0 0 24px;">
          <tr>
            <td style="background-color: #F8FAFC; border: 2px dashed #3B82F6; border-radius: 12px; padding: 20px; text-align: center;">
              <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #6B7280; font-weight: 700; display: block; margin-bottom: 8px;">Bir martalik tasdiqlash kodi:</span>
              <span style="font-size: 34px; font-weight: 900; letter-spacing: 8px; color: #1E40AF; font-family: monospace;">${code}</span>
              <span style="font-size: 12px; color: #EF4444; display: block; margin-top: 8px; font-weight: 600;">⏱️ Ushbu kod 10 daqiqa davomida amal qiladi</span>
            </td>
          </tr>
        </table>

        <!-- Security Warning -->
        <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 12px 14px; border-radius: 6px; margin-bottom: 24px;">
          <p style="font-size: 12px; color: #92400E; margin: 0; line-height: 18px;">
            <b>Diqqat:</b> Ushbu kodni hech kimga, hatto TrustTag ma'muriyati yoki sotuvchilarga ham bermang. TrustTag xodimlari sizdan hech qachon kod so'ramaydi.
          </p>
        </div>

        <p style="font-size: 13px; color: #6B7280; margin: 0; line-height: 19px;">
          Agar siz ushbu amalni bajarmagan bo'lsangiz, ushbu xatni e'tiborsiz qoldiring yoki xavfsizlik maqsadida parolingizni yangilang.
        </p>
      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="padding: 16px 24px 24px; text-align: center; border-top: 1px solid #F3F4F6; background-color: #FAFAFA;">
        <p style="font-size: 11px; color: #9CA3AF; margin: 0;">
          © ${new Date().getFullYear()} TrustTag P2P Marketplace. Barcha huquqlar himoyalangan.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>
`;

  const mail: OutgoingEmail = {
    to: cleanEmail,
    subject: emailSubject,
    html: htmlContent,
    text: `Sizning TrustTag tasdiqlash kodingiz: ${code}. Kod 10 daqiqa davomida amal qiladi. Kodni hech kimga bermang.`,
  };

  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const smtpTransport = brevoKey ? null : createSmtpTransport();

  // No provider configured: simulate and log for local testing
  if (!brevoKey && !smtpTransport) {
    console.log(`
📬 ========================================================`);
    console.log(`📧 [EMAIL OTP DEV SIMULATION]`);
    console.log(`   To: ${cleanEmail}`);
    console.log(`   Verification Code: [ ${code} ]`);
    console.log(`   Action: ${purpose || (isNewUser ? 'New Registration' : 'Log In')}`);
    console.log(`   (Set BREVO_API_KEY + EMAIL_FROM in server/.env to send real emails)`);
    console.log(`========================================================
`);

    return {
      success: true,
      devCode: code,
      simulated: true,
    };
  }

  try {
    const messageId = brevoKey
      ? await sendViaBrevo(brevoKey, mail)
      : await sendViaSmtp(smtpTransport!, mail);

    // Never log the code itself — logs are not a safe place for credentials.
    console.log(`✉️ Email OTP sent to ${cleanEmail} via ${brevoKey ? 'Brevo' : 'SMTP'} (Message ID: ${messageId || 'n/a'})`);

    return {
      success: true,
      messageId,
    };
  } catch (error: any) {
    console.error(`Failed to send email via ${brevoKey ? 'Brevo' : 'SMTP'}:`, error?.message || error);
    throw new Error(`Email yuborishda xatolik yuz berdi: ${error?.message || 'unknown'}`);
  }
}
