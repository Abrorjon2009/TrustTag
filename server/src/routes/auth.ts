import { Router } from 'express';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../db';
import { JWT_SECRET, requireAuth, AuthRequest } from '../middleware/auth';
import { hashPassword, verifyPassword } from '../utils/security';
import { newUserWalletCreate } from '../utils/wallet';
import { sendOtpEmail } from '../services/emailService';
import { sendSmsCode } from '../services/smsService';
import { consumeTelegramSession, issueTelegramSession } from '../services/telegramBotService';

const router = Router();
const googleOAuthClient = new OAuth2Client();

// Helper to cryptographically verify Telegram login data (HMAC-SHA256)
function verifyTelegramHash(data: Record<string, any>, botToken: string): boolean {
  try {
    const { hash, ...fields } = data;
    if (!hash || !botToken) return false;

    // Reject auth requests older than 24 hours
    const authDate = parseInt(fields.auth_date, 10);
    if (isNaN(authDate) || Date.now() / 1000 - authDate > 86400) {
      return false;
    }

    const checkString = Object.keys(fields)
      .sort()
      .map((k) => `${k}=${fields[k]}`)
      .join('\n');

    const secretKey = crypto.createHash('sha256').update(botToken).digest();
    const hmac = crypto.createHmac('sha256', secretKey).update(checkString).digest('hex');

    return hmac === hash;
  } catch (err) {
    console.error('Telegram HMAC verification error:', err);
    return false;
  }
}

// Helper to verify Google ID Token
async function verifyGoogleIdToken(idToken: string) {
  // 1. Try google-auth-library
  try {
    const ticket = await googleOAuthClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || undefined,
    });
    const payload = ticket.getPayload();
    if (payload && payload.sub && payload.email) {
      return {
        googleId: payload.sub,
        email: payload.email.trim().toLowerCase(),
        fullName: payload.name || payload.given_name || payload.email.split('@')[0],
        avatarUrl: payload.picture || null,
        isEmailVerified: Boolean(payload.email_verified),
      };
    }
  } catch (err: any) {
    // Fallback to tokeninfo endpoint
  }

  // 2. Fallback to Google's official tokeninfo endpoint
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (res.ok) {
      const data: any = await res.json();
      if (data.sub && data.email) {
        return {
          googleId: data.sub,
          email: data.email.trim().toLowerCase(),
          fullName: data.name || data.given_name || data.email.split('@')[0],
          avatarUrl: data.picture || null,
          isEmailVerified: data.email_verified === 'true' || data.email_verified === true,
        };
      }
    }
  } catch (e: any) {
    console.error('Google tokeninfo verification error:', e.message);
  }

  return null;
}

// Helper to verify Google Access Token
async function verifyGoogleAccessToken(accessToken: string) {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data: any = await res.json();
      if (data.sub && data.email) {
        return {
          googleId: data.sub,
          email: data.email.trim().toLowerCase(),
          fullName: data.name || data.given_name || data.email.split('@')[0],
          avatarUrl: data.picture || null,
          isEmailVerified: Boolean(data.email_verified),
        };
      }
    }
  } catch (err: any) {
    console.error('Google userinfo verification error:', err.message);
  }
  return null;
}

// Helper to exchange Google Authorization Code
async function exchangeGoogleAuthCode(code: string, redirectUri?: string) {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID || process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId) return null;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        ...(clientSecret ? { client_secret: clientSecret } : {}),
        redirect_uri: redirectUri || 'postmessage',
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (tokenRes.ok) {
      const tokenData: any = await tokenRes.json();
      if (tokenData.id_token) {
        return verifyGoogleIdToken(tokenData.id_token);
      }
      if (tokenData.access_token) {
        return verifyGoogleAccessToken(tokenData.access_token);
      }
    }
  } catch (err: any) {
    console.error('Google code exchange error:', err.message);
  }
  return null;
}

// Helper to normalize Uzbekistan phone number
function normalizeUzPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('998') && digits.length === 12) {
    return `+${digits}`;
  }
  if (digits.length === 9) {
    return `+998${digits}`;
  }
  return phone.startsWith('+') ? phone : `+${phone}`;
}

// Generate JWT tokens
function generateTokens(user: { id: string; phoneNumber?: string | null; email?: string | null }) {
  const token = jwt.sign(
    { userId: user.id, phone: user.phoneNumber, email: user.email },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
  const refreshToken = jwt.sign(
    { userId: user.id, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
  return { token, refreshToken };
}

// Standardized user response shape
function formatUserResponse(user: any) {
  return {
    id: user.id,
    phoneNumber: user.phoneNumber,
    fullName: user.fullName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    isPhoneVerified: user.isPhoneVerified,
    isEmailVerified: user.isEmailVerified,
    isAdmin: user.isAdmin,
    isBanned: Boolean(user.isBanned),
    successfulSalesCount: user.successfulSalesCount ?? 0,
    successfulBuysCount: user.successfulBuysCount ?? 0,
    unresolvedReportsCount: user.unresolvedReportsCount ?? 0,
    preferredLang: user.preferredLang,
    authProvider: user.authProvider,
    telegramUsername: user.telegramUsername,
    wallet: user.wallet,
  };
}

const DEMO_TEST_PHONES = ['+998901234567', '+998939876543', '+998990000001'];
const IS_PROD = process.env.NODE_ENV === 'production';

// ==========================================
// OTP SECURITY HELPERS
// ==========================================

const PHONE_OTP_TTL_MS = 5 * 60 * 1000;
const EMAIL_OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5; // wrong guesses allowed per code before it is locked
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // min gap between codes for one phone/email
const OTP_MAX_PER_HOUR = 5; // max codes per phone/email per hour
const OTP_MAX_PER_IP_PER_HOUR = 30; // stops one client spamming SMS to many numbers

type OtpTarget = { phoneNumber: string } | { email: string };

function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

// In-memory per-IP send counter (single Render instance; resets on restart)
const otpSendsByIp = new Map<string, number[]>();

function isIpOverOtpLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  if (otpSendsByIp.size > 10000) {
    for (const [key, hits] of otpSendsByIp) {
      if (hits.every((t) => now - t >= windowMs)) otpSendsByIp.delete(key);
    }
  }
  const hits = (otpSendsByIp.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= OTP_MAX_PER_IP_PER_HOUR) {
    otpSendsByIp.set(ip, hits);
    return true;
  }
  hits.push(now);
  otpSendsByIp.set(ip, hits);
  return false;
}

// Returns an error message if sending another code is not allowed yet
async function checkOtpSendLimit(target: OtpTarget, ip: string): Promise<string | null> {
  const now = Date.now();
  const recent = await prisma.otpVerification.findMany({
    where: { ...target, createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
  });

  if (recent[0] && now - recent[0].createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - recent[0].createdAt.getTime())) / 1000);
    return `Yangi kod so'rashdan oldin ${waitSec} soniya kuting`;
  }
  if (recent.length >= OTP_MAX_PER_HOUR) {
    return 'Juda ko\'p kod so\'raldi. Iltimos, 1 soatdan keyin qayta urinib ko\'ring';
  }
  if (isIpOverOtpLimit(ip)) {
    return 'Juda ko\'p so\'rov yuborildi. Iltimos, keyinroq qayta urinib ko\'ring';
  }
  return null;
}

// Invalidates any older pending codes, then stores the new one
async function issueOtp(target: OtpTarget, code: string, ttlMs: number) {
  const now = new Date();
  await prisma.otpVerification.updateMany({
    where: { ...target, verified: false, expiresAt: { gt: now } },
    data: { expiresAt: now },
  });
  return prisma.otpVerification.create({
    data: { ...target, code, expiresAt: new Date(now.getTime() + ttlMs) },
  });
}

// Throws away a code that was saved but could not be delivered
async function discardOtp(id: string) {
  await prisma.otpVerification.update({ where: { id }, data: { expiresAt: new Date() } }).catch(() => {});
}

type OtpCheckResult = { ok: true } | { ok: false; status: number; error: string };

/**
 * Checks a code against the latest pending OTP for this phone/email.
 * Every check uses up one attempt (atomically), so parallel guessing can't
 * beat the limit. With consume=true a correct code is marked used exactly once.
 */
async function checkOtp(target: OtpTarget, rawCode: unknown, consume: boolean): Promise<OtpCheckResult> {
  const invalid: OtpCheckResult = { ok: false, status: 400, error: 'Yaroqsiz yoki eskirgan tasdiqlash kodi' };
  const code = String(rawCode ?? '').trim();
  if (!/^\d{6}$/.test(code)) return invalid;

  const otp = await prisma.otpVerification.findFirst({
    where: { ...target, verified: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!otp) return invalid;

  const locked: OtpCheckResult = {
    ok: false,
    status: 429,
    error: 'Juda ko\'p noto\'g\'ri urinish. Iltimos, yangi kod so\'rang',
  };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return locked;

  const claimed = await prisma.otpVerification.updateMany({
    where: { id: otp.id, verified: false, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return locked;

  const matches =
    otp.code.length === code.length && crypto.timingSafeEqual(Buffer.from(otp.code), Buffer.from(code));
  if (!matches) {
    const left = OTP_MAX_ATTEMPTS - (otp.attempts + 1);
    return left > 0 ? { ok: false, status: 400, error: `Noto'g'ri kod. ${left} ta urinish qoldi` } : locked;
  }

  if (consume) {
    const used = await prisma.otpVerification.updateMany({
      where: { id: otp.id, verified: false, expiresAt: { gt: new Date() } },
      data: { verified: true },
    });
    if (used.count !== 1) return invalid;
  }
  return { ok: true };
}

// ==========================================
// 1. PHONE NUMBER + SMS OTP (FREE DEV MODE)
// ==========================================

// POST /api/auth/send-otp - Request SMS verification code
router.post('/send-otp', async (req, res) => {
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber) {
      return res.status(400).json({ error: 'Phone number is required' });
    }

    const cleanPhone = normalizeUzPhone(phoneNumber);
    if (!/^\+998\d{9}$/.test(cleanPhone)) {
      return res.status(400).json({ error: 'Please enter a valid Uzbekistan phone number (+998 XX XXX XX XX)' });
    }

    const limitError = await checkOtpSendLimit({ phoneNumber: cleanPhone }, req.ip || 'unknown');
    if (limitError) {
      return res.status(429).json({ error: limitError });
    }

    // Fixed code for demo/test accounts in non-production, random 6-digit for real users
    const isTestAccount = !IS_PROD && DEMO_TEST_PHONES.includes(cleanPhone);
    const code = isTestAccount ? '123456' : generateOtpCode();

    const otp = await issueOtp({ phoneNumber: cleanPhone }, code, PHONE_OTP_TTL_MS);

    // Send real SMS (via Eskiz.uz if configured, or dev mode fallback)
    const smsResult = await sendSmsCode(cleanPhone, code);

    // In production a code that was only logged (not sent) is useless — fail honestly
    if (IS_PROD && smsResult.provider !== 'ESKIZ') {
      await discardOtp(otp.id);
      return res.status(503).json({ error: 'SMS xizmati vaqtincha ishlamayapti. Iltimos, email yoki Telegram orqali kiring' });
    }

    res.json({
      success: true,
      message: `Tasdiqlash kodi ${cleanPhone} raqamiga yuborildi`,
      phoneNumber: cleanPhone,
      provider: smsResult.provider,
      // Only outside production, so local testing works without a real SMS
      devCode: IS_PROD ? undefined : code,
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ error: 'Failed to send verification code' });
  }
});

// POST /api/auth/verify-otp - Verify code & return JWT session
router.post('/verify-otp', async (req, res) => {
  try {
    const { phoneNumber, code, fullName } = req.body;
    if (!phoneNumber || !code) {
      return res.status(400).json({ error: 'Phone number and code are required' });
    }

    const cleanPhone = normalizeUzPhone(phoneNumber);

    // 123456 shortcut only for seeded demo accounts outside production
    const isDemoBypass = !IS_PROD && DEMO_TEST_PHONES.includes(cleanPhone) && String(code).trim() === '123456';
    if (!isDemoBypass) {
      const check = await checkOtp({ phoneNumber: cleanPhone }, code, true);
      if (!check.ok) {
        return res.status(check.status).json({ error: check.error });
      }
    }

    // Find existing user or register new one
    let user = await prisma.user.findUnique({
      where: { phoneNumber: cleanPhone },
      include: { wallet: true },
    });

    if (user?.isBanned) {
      return res.status(403).json({ error: 'Account suspended' });
    }

    const isNewUser = !user;

    if (!user) {
      user = await prisma.user.create({
        data: {
          phoneNumber: cleanPhone,
          fullName: fullName?.trim() || `User ${cleanPhone.slice(-4)}`,
          isPhoneVerified: true,
          authProvider: 'PHONE',
          avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(cleanPhone)}`,
          wallet: { create: newUserWalletCreate() },
        },
        include: { wallet: true },
      });
    } else if (!user.isPhoneVerified) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { isPhoneVerified: true },
        include: { wallet: true },
      });
    }

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser,
      user: formatUserResponse(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: 'Failed to verify code' });
  }
});

// ==========================================
// 2. OPTION A: GOOGLE SIGN-IN (FREE & EASY)
// ==========================================

// POST /api/auth/google
router.post('/google', async (req, res) => {
  try {
    const { idToken, accessToken, code, redirectUri, mode = 'LOGIN', googleId, email, fullName, avatarUrl } = req.body;

    let verifiedUser: {
      googleId: string;
      email: string;
      fullName: string;
      avatarUrl?: string | null;
      isEmailVerified: boolean;
    } | null = null;

    // 1. Verify Real Google Token
    if (idToken) {
      verifiedUser = await verifyGoogleIdToken(idToken);
    } else if (accessToken) {
      verifiedUser = await verifyGoogleAccessToken(accessToken);
    } else if (code) {
      verifiedUser = await exchangeGoogleAuthCode(code, redirectUri);
    } else if (IS_PROD || process.env.ALLOW_DEMO_AUTH !== 'true') {
      return res.status(401).json({ error: 'Google OAuth token is required' });
    }

    // If token was provided but failed verification
    if ((idToken || accessToken || code) && !verifiedUser) {
      return res.status(401).json({ error: 'Google hisobini tasdiqlash muvaffaqiyatsiz bo\'ldi (yaroqsiz yoki eskirgan token)' });
    }

    // Determine user profile (real verified Google data takes absolute precedence)
    const targetGoogleId = verifiedUser?.googleId || googleId || null;
    const targetEmail = verifiedUser?.email || (email ? email.trim().toLowerCase() : null);
    const targetFullName = verifiedUser?.fullName || (fullName?.trim() || (targetEmail ? targetEmail.split('@')[0] : 'Google User'));
    const targetAvatar = verifiedUser?.avatarUrl || avatarUrl || null;

    if (!targetGoogleId && !targetEmail) {
      return res.status(400).json({ error: 'Google hisob ma\'lumotlari (token yoki email) kiritilmadi' });
    }

    // Search user by googleId or email
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          ...(targetGoogleId ? [{ googleId: targetGoogleId }] : []),
          ...(targetEmail ? [{ email: targetEmail }] : []),
        ],
      },
      include: { wallet: true },
    });

    const isNewUser = !user;

    if (mode === 'SIGNUP' && user) {
      // User pressed SIGN UP with Google, but account already exists -> smooth login & Google sync
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId || targetGoogleId,
          avatarUrl: user.avatarUrl || targetAvatar,
          isEmailVerified: true,
        },
        include: { wallet: true },
      });
    } else if (!user) {
      // Create new user (Sign Up or first-time Log In)
      const generatedGoogleId = targetGoogleId || `google_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      user = await prisma.user.create({
        data: {
          googleId: generatedGoogleId,
          email: targetEmail,
          fullName: targetFullName,
          avatarUrl: targetAvatar || (targetEmail ? `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(targetEmail)}` : null),
          authProvider: 'GOOGLE',
          isEmailVerified: true,
          wallet: { create: newUserWalletCreate() },
        },
        include: { wallet: true },
      });
    } else {
      // Normal Login for existing user
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId || targetGoogleId,
          avatarUrl: targetAvatar || user.avatarUrl,
          isEmailVerified: true,
        },
        include: { wallet: true },
      });
    }

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: isNewUser
        ? `Google orqali yangi hisob yaratildi: ${user.fullName}`
        : `Google orqali kirdingiz: ${user.fullName}`,
    });
  } catch (error) {
    console.error('Google auth error:', error);
    res.status(500).json({ error: 'Google orqali tizimga kirishda xatolik yuz berdi' });
  }
});

// ==========================================
// 3. OPTION B: TELEGRAM LOGIN & SIGN-UP
// ==========================================

// POST /api/auth/telegram/session - Issue a single-use session id for the bot deep link
router.post('/telegram/session', (req, res) => {
  const type = req.body?.type;
  if (type !== 'auth' && type !== 'phone') {
    return res.status(400).json({ error: 'type must be "auth" or "phone"', code: 'INVALID_TYPE' });
  }
  const sessionId = issueTelegramSession(type);
  if (!sessionId) {
    return res.status(503).json({ error: 'Too many pending Telegram logins, try again shortly', code: 'TRY_AGAIN_LATER' });
  }
  res.json({ sessionId });
});

// GET /api/auth/telegram/check-session - Poll a Telegram login started with POST /telegram/session.
// A completed session is handed out once and then deleted.
router.get('/telegram/check-session', (req, res) => {
  const { sessionId } = req.query;
  if (typeof sessionId !== 'string' || !sessionId) {
    return res.status(400).json({ error: 'sessionId is required', code: 'SESSION_ID_REQUIRED' });
  }

  const session = consumeTelegramSession(sessionId);
  if (!session) {
    return res.json({ authenticated: false });
  }

  res.json({
    authenticated: true,
    user: session.user,
    token: session.token,
    refreshToken: session.refreshToken,
    isNewUser: session.isNewUser,
    phoneNumber: session.phoneNumber,
  });
});

// POST /api/auth/telegram
router.post('/telegram', async (req, res) => {
  try {
    const {
      id,
      first_name,
      last_name,
      username,
      photo_url,
      auth_date,
      hash,
      telegramId,
      fullName,
      avatarUrl,
      mode = 'LOGIN',
    } = req.body;

    const botToken = process.env.TELEGRAM_BOT_TOKEN;

    // Unsigned payloads are only accepted in local demo mode. Everywhere else the
    // Login Widget signature is mandatory; a missing bot token must not turn the
    // check off (that would let anyone log in as any Telegram id).
    const demoUnsigned = !IS_PROD && process.env.ALLOW_DEMO_AUTH === 'true' && !hash;
    if (!demoUnsigned) {
      if (!botToken) {
        return res.status(503).json({ error: 'Telegram login is not configured', code: 'TELEGRAM_NOT_CONFIGURED' });
      }
      const isValid = verifyTelegramHash(
        { id, first_name, last_name, username, photo_url, auth_date, hash },
        botToken
      );
      if (!isValid || !id) {
        return res.status(401).json({ error: 'Telegram ma\'lumotlari haqiqiyligi tasdiqlanmadi (yaroqsiz imzo)' });
      }
    }

    // Signed requests identify the user by the signed id only; the unsigned
    // telegramId / username fallbacks exist for local demo mode.
    const targetTelegramId = id ? String(id).trim() : (demoUnsigned && telegramId ? String(telegramId).trim() : null);
    const targetUsername = username ? username.replace(/^@/, '').trim() : null;
    const targetFullName =
      [first_name, last_name].filter(Boolean).join(' ') ||
      fullName?.trim() ||
      (targetUsername ? `@${targetUsername}` : 'Telegram User');
    const targetAvatar = photo_url || avatarUrl || null;

    if (!targetTelegramId && !targetUsername) {
      return res.status(400).json({ error: 'Telegram ID yoki username kiritilmadi' });
    }

    let user = await prisma.user.findFirst({
      where: {
        OR: [
          ...(targetTelegramId ? [{ telegramId: targetTelegramId }] : []),
          ...(demoUnsigned && targetUsername ? [{ telegramUsername: targetUsername }] : []),
        ],
      },
      include: { wallet: true },
    });

    if (user?.isBanned) {
      return res.status(403).json({ error: 'Hisobingiz bloklangan', code: 'ACCOUNT_BANNED' });
    }

    const isNewUser = !user;

    if (mode === 'SIGNUP' && user) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          telegramId: user.telegramId || targetTelegramId,
          telegramUsername: targetUsername || user.telegramUsername,
          avatarUrl: targetAvatar || user.avatarUrl,
        },
        include: { wallet: true },
      });
    } else if (!user) {
      const generatedTgId = targetTelegramId || `tg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
      user = await prisma.user.create({
        data: {
          telegramId: generatedTgId,
          telegramUsername: targetUsername,
          fullName: targetFullName,
          avatarUrl: targetAvatar || (targetUsername ? `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(targetUsername)}` : null),
          authProvider: 'TELEGRAM',
          wallet: { create: newUserWalletCreate() },
        },
        include: { wallet: true },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          telegramId: user.telegramId || targetTelegramId,
          telegramUsername: targetUsername || user.telegramUsername,
          avatarUrl: targetAvatar || user.avatarUrl,
        },
        include: { wallet: true },
      });
    }

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: isNewUser
        ? `Telegram orqali yangi hisob ochildi: ${user.fullName}`
        : `Telegram orqali kirdingiz: ${user.fullName}`,
    });
  } catch (error) {
    console.error('Telegram auth error:', error);
    res.status(500).json({ error: 'Telegram orqali tizimga kirishda xatolik yuz berdi' });
  }
});

// ==========================================
// 4. REAL EMAIL OTP AUTH (Brevo HTTPS API, SMTP fallback)
// ==========================================

// POST /api/auth/email/send-otp - Send 6-digit OTP code to email
router.post('/email/send-otp', async (req, res) => {
  try {
    const { email, fullName, mode = 'SIGNUP' } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email manzil kiritilishi shart' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Iltimos, to\'g\'ri email manzil kiriting' });
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    // If signing up and user already has an account with a password
    if (mode === 'SIGNUP' && existingUser && existingUser.passwordHash) {
      return res.status(400).json({
        error: 'Ushbu email bilan akkaunt allaqachon mavjud. Iltimos, parolingiz orqali tizimga kiring.',
        accountExists: true,
      });
    }

    // If resetting password and user does not exist
    if (mode === 'RESET_PASSWORD' && !existingUser) {
      return res.status(404).json({
        error: 'Ushbu email bilan akkaunt topilmadi. Iltimos, avval ro\'yxatdan o\'ting.',
      });
    }

    const isNewUser = !existingUser;

    const limitError = await checkOtpSendLimit({ email: cleanEmail }, req.ip || 'unknown');
    if (limitError) {
      return res.status(429).json({ error: limitError });
    }

    const code = generateOtpCode();
    const otp = await issueOtp({ email: cleanEmail }, code, EMAIL_OTP_TTL_MS);

    // Send real branded email (Brevo API, or SMTP fallback)
    let emailResult;
    try {
      emailResult = await sendOtpEmail({
        to: cleanEmail,
        code,
        fullName: fullName || existingUser?.fullName,
        isNewUser,
        purpose: mode === 'RESET_PASSWORD' ? 'RESET_PASSWORD' : (mode === 'SIGNUP' ? 'SIGNUP' : 'LOGIN'),
      });
    } catch (sendError) {
      await discardOtp(otp.id);
      throw sendError;
    }

    // In production a code that was only logged (not emailed) is useless — fail honestly
    if (IS_PROD && emailResult.simulated) {
      await discardOtp(otp.id);
      return res.status(503).json({ error: 'Email xizmati vaqtincha ishlamayapti. Iltimos, keyinroq urinib ko\'ring' });
    }

    res.json({
      success: true,
      message: `Tasdiqlash kodi ${cleanEmail} manziliga yuborildi`,
      email: cleanEmail,
      isNewUser,
      // Only outside production, when email is in simulation mode
      devCode: IS_PROD ? undefined : emailResult.devCode,
    });
  } catch (error: any) {
    console.error('Send Email OTP error:', error);
    res.status(500).json({ error: 'Emailga kod yuborishda xatolik yuz berdi' });
  }
});

// POST /api/auth/email/verify-code - Verify code validity before password creation
router.post('/email/verify-code', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'Email va tasdiqlash kodi kiritilishi shart' });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Pre-check only: counts an attempt but leaves the code usable for complete-signup
    const check = await checkOtp({ email: cleanEmail }, code, false);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    res.json({
      success: true,
      message: 'Email tasdiqlandi. Endi parolingizni yarating.',
      email: cleanEmail,
    });
  } catch (error: any) {
    console.error('Verify code error:', error);
    res.status(500).json({ error: 'Kodni tasdiqlashda xatolik yuz berdi' });
  }
});

// POST /api/auth/email/complete-signup - Finalize registration with verified code & new password
router.post('/email/complete-signup', async (req, res) => {
  try {
    const { email, code, password, fullName } = req.body;
    if (!email || !code || !password) {
      return res.status(400).json({ error: 'Email, tasdiqlash kodi va yangi parol kiritilishi shart' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo\'lishi kerak' });
    }

    const cleanEmail = email.trim().toLowerCase();

    const check = await checkOtp({ email: cleanEmail }, code, true);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    let user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { wallet: true },
    });

    const isNewUser = !user;
    const passwordHash = hashPassword(password);
    const targetFullName = fullName?.trim() || user?.fullName || cleanEmail.split('@')[0];

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: cleanEmail,
          fullName: targetFullName,
          passwordHash,
          isEmailVerified: true,
          authProvider: 'EMAIL',
          avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(cleanEmail)}`,
          wallet: { create: newUserWalletCreate() },
        },
        include: { wallet: true },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          fullName: targetFullName,
          isEmailVerified: true,
        },
        include: { wallet: true },
      });
    }

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: `Hisobingiz muvaffaqiyatli yaratildi! Xush kelibsiz, ${user.fullName}`,
    });
  } catch (error: any) {
    console.error('Complete email signup error:', error);
    res.status(500).json({ error: 'Ro\'yxatdan o\'tishda xatolik yuz berdi' });
  }
});

// POST /api/auth/email/reset-password - Reset password using verified email OTP
router.post('/email/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;
    if (!email || !code || !newPassword) {
      return res.status(400).json({ error: 'Email, tasdiqlash kodi va yangi parol kiritilishi shart' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo\'lishi kerak' });
    }

    const cleanEmail = email.trim().toLowerCase();

    let user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { wallet: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'Ushbu email bilan akkaunt topilmadi' });
    }

    const check = await checkOtp({ email: cleanEmail }, code, true);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    const passwordHash = hashPassword(newPassword);
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        isEmailVerified: true,
      },
      include: { wallet: true },
    });

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: 'Parolingiz muvaffaqiyatli yangilandi!',
    });
  } catch (error: any) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Parolni tiklashda xatolik yuz berdi' });
  }
});

// POST /api/auth/email/verify-otp - Legacy fallback: Verify code & log in or sign up
router.post('/email/verify-otp', async (req, res) => {
  try {
    const { email, code, fullName, mode = 'LOGIN' } = req.body;
    if (!email || !code) {
      return res.status(400).json({ error: 'Email va tasdiqlash kodi kiritilishi shart' });
    }

    const cleanEmail = email.trim().toLowerCase();

    const check = await checkOtp({ email: cleanEmail }, code, true);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    let user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { wallet: true },
    });

    const isNewUser = !user;

    if (!user) {
      const defaultName = fullName?.trim() || cleanEmail.split('@')[0];
      user = await prisma.user.create({
        data: {
          email: cleanEmail,
          fullName: defaultName,
          isEmailVerified: true,
          authProvider: 'EMAIL',
          avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(cleanEmail)}`,
          wallet: { create: newUserWalletCreate() },
        },
        include: { wallet: true },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          isEmailVerified: true,
          fullName: fullName?.trim() || user.fullName,
        },
        include: { wallet: true },
      });
    }

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: isNewUser
        ? `Xush kelibsiz! Email orqali yangi hisob yaratildi: ${user.fullName}`
        : `Email orqali tizimga kirdingiz: ${user.fullName}`,
    });
  } catch (error) {
    console.error('Verify Email OTP error:', error);
    res.status(500).json({ error: 'Email kodini tasdiqlashda xatolik yuz berdi' });
  }
});

// ==========================================
// 4. OPTION C: EMAIL + PASSWORD (FREE & EASY)
// ==========================================

// POST /api/auth/register-email
router.post('/register-email', async (req, res) => {
  try {
    const { email, password, fullName } = req.body;
    if (!email || !password || !fullName) {
      return res.status(400).json({ error: 'Email, parol va ism-familiya kiritilishi shart' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Iltimos, to\'g\'ri email manzil kiriting' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo\'lishi kerak' });
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existingUser) {
      return res.status(400).json({ error: 'Ushbu email bilan akkaunt allaqachon mavjud. Iltimos, tizimga kiring.' });
    }

    const user = await prisma.user.create({
      data: {
        email: cleanEmail,
        fullName: fullName.trim(),
        passwordHash: hashPassword(password),
        authProvider: 'EMAIL',
        avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(cleanEmail)}`,
        wallet: { create: newUserWalletCreate() },
      },
      include: { wallet: true },
    });

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser: true,
      user: formatUserResponse(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('Email register error:', error);
    res.status(500).json({ error: 'Ro\'yxatdan o\'tishda xatolik yuz berdi' });
  }
});

// POST /api/auth/login-email - Direct login with email and password (no verification code sent)
// Password brute-force guard: failed logins are counted per email and per IP in a
// sliding window (in memory; single Render instance, resets on restart).
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS_PER_EMAIL = 10;
const LOGIN_MAX_FAILS_PER_IP = 30;
const loginFails = new Map<string, number[]>();

function recentLoginFails(key: string, now: number): number[] {
  const hits = (loginFails.get(key) || []).filter((t) => now - t < LOGIN_WINDOW_MS);
  if (hits.length) loginFails.set(key, hits);
  else loginFails.delete(key);
  return hits;
}

function isLoginLocked(emailKey: string, ipKey: string): boolean {
  const now = Date.now();
  return (
    recentLoginFails(emailKey, now).length >= LOGIN_MAX_FAILS_PER_EMAIL ||
    recentLoginFails(ipKey, now).length >= LOGIN_MAX_FAILS_PER_IP
  );
}

function recordLoginFail(emailKey: string, ipKey: string) {
  const now = Date.now();
  if (loginFails.size > 20000) {
    for (const key of loginFails.keys()) recentLoginFails(key, now);
  }
  for (const key of [emailKey, ipKey]) {
    loginFails.set(key, [...recentLoginFails(key, now), now]);
  }
}

router.post('/login-email', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Email va parol kiritilishi shart' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const emailKey = `email:${cleanEmail}`;
    const ipKey = `ip:${req.ip || 'unknown'}`;
    if (isLoginLocked(emailKey, ipKey)) {
      return res.status(429).json({
        error: 'Juda ko\'p noto\'g\'ri urinish. Iltimos, 15 daqiqadan keyin qayta urinib ko\'ring yoki parolni tiklang.',
        code: 'TOO_MANY_ATTEMPTS',
      });
    }

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { wallet: true },
    });

    if (!user) {
      recordLoginFail(emailKey, ipKey);
      return res.status(401).json({ error: 'Ushbu email bilan akkaunt topilmadi. Iltimos, avval ro\'yxatdan o\'ting.' });
    }

    if (user.isBanned) {
      return res.status(403).json({ error: 'Hisobingiz bloklangan' });
    }

    if (!user.passwordHash) {
      return res.status(400).json({
        error: `Ushbu akkaunt ${user.authProvider || 'ijtimoiy tarmoq'} orqali ochilgan. Iltimos, "Parolni unutdingizmi?" orqali parolingizni o'rnating yoki o'sha tarmoq orqali kiring.`,
        needsPasswordSetup: true,
      });
    }

    const isMatch = verifyPassword(password, user.passwordHash);
    if (!isMatch) {
      recordLoginFail(emailKey, ipKey);
      return res.status(401).json({ error: 'Noto\'g\'ri parol kiritildi' });
    }
    loginFails.delete(emailKey);

    const { token, refreshToken } = generateTokens(user);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      isNewUser: false,
      user: formatUserResponse(user),
      token,
      refreshToken,
      message: `Xush kelibsiz, ${user.fullName}!`,
    });
  } catch (error) {
    console.error('Email login error:', error);
    res.status(500).json({ error: 'Tizimga kirishda xatolik yuz berdi' });
  }
});

// ==========================================
// 5. PROFILE & ACCOUNT MANAGEMENT
// ==========================================

// GET /api/auth/me - Get current session
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      include: {
        wallet: true,
        _count: {
          select: {
            productsListed: true,
            buyerTrades: true,
            sellerTrades: true,
            reviewsReceived: true,
          },
        },
      },
    });

    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(formatUserResponse(user));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user session' });
  }
});

// PUT /api/auth/profile - Update user profile
router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { fullName, email, avatarUrl, preferredLang } = req.body ?? {};

    // Email is a login identifier (Google login matches by email), so it can only be
    // set through the verified email OTP / Google flows — never through this endpoint.
    if (email !== undefined && email !== null) {
      const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const current = (req.user?.email || '').toLowerCase();
      if (normalized !== current) {
        return res.status(400).json({ error: 'Email cannot be changed here', code: 'EMAIL_CHANGE_NOT_ALLOWED' });
      }
    }

    let nextName: string | undefined;
    if (fullName !== undefined) {
      if (typeof fullName !== 'string' || !fullName.trim() || fullName.trim().length > 80) {
        return res.status(400).json({ error: 'Full name must be 1-80 characters', code: 'INVALID_NAME' });
      }
      nextName = fullName.trim();
    }

    let nextAvatar: string | undefined;
    if (avatarUrl !== undefined && avatarUrl !== null && avatarUrl !== '') {
      if (typeof avatarUrl !== 'string' || avatarUrl.length > 1000 || !/^https?:\/\//i.test(avatarUrl)) {
        return res.status(400).json({ error: 'Invalid avatar URL', code: 'INVALID_AVATAR_URL' });
      }
      nextAvatar = avatarUrl;
    }

    let nextLang: string | undefined;
    if (preferredLang !== undefined && preferredLang !== null && preferredLang !== '') {
      if (!['uz', 'ru', 'en'].includes(preferredLang)) {
        return res.status(400).json({ error: 'Unsupported language', code: 'INVALID_LANG' });
      }
      nextLang = preferredLang;
    }

    const updated = await prisma.user.update({
      where: { id: req.userId },
      data: {
        ...(nextName !== undefined && { fullName: nextName }),
        ...(nextAvatar !== undefined && { avatarUrl: nextAvatar }),
        ...(nextLang !== undefined && { preferredLang: nextLang }),
      },
      include: { wallet: true },
    });

    res.json(formatUserResponse(updated));
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/auth/demo-login - Quick demo account switcher (dev/non-production only)
router.post('/demo-login', async (req, res) => {
  try {
    if (IS_PROD && process.env.ALLOW_DEMO_AUTH !== 'true') {
      return res.status(403).json({ error: 'Demo switcher disabled in production' });
    }
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { wallet: true },
    });
    if (!user || user.isBanned) {
      return res.status(404).json({ error: 'Demo user not found or suspended' });
    }

    const { token, refreshToken } = generateTokens(user);
    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken },
    });

    res.json({
      success: true,
      user: formatUserResponse(user),
      token,
      refreshToken,
    });
  } catch (error) {
    console.error('Demo login error:', error);
    res.status(500).json({ error: 'Failed to switch demo user' });
  }
});

// POST /api/auth/delete-account - Google Play Store mandated account deletion
router.post('/delete-account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const activeTrades = await prisma.tradeSession.findMany({
      where: {
        OR: [{ buyerId: req.userId }, { sellerId: req.userId }],
        status: 'MONEY_IN_SAFE_HOLD',
      },
    });

    if (activeTrades.length > 0) {
      return res.status(400).json({
        error: 'Cannot delete account with active Safe Trades in progress. Please complete or cancel trades first.',
      });
    }

    await prisma.user.update({
      where: { id: req.userId },
      data: {
        fullName: 'Deleted User',
        phoneNumber: null,
        email: null,
        avatarUrl: null,
        googleId: null,
        telegramId: null,
        telegramUsername: null,
        firebaseUid: null, // holds the Expo push token
        isBanned: true,
        refreshToken: null,
      },
    });

    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Account deletion error:', error);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

export default router;
