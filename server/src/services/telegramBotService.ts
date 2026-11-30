import crypto from 'crypto';
import { prisma } from '../db';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../middleware/auth';
import { newUserWalletCreate } from '../utils/wallet';

interface TelegramAuthSessionData {
  user: any;
  token: string;
  refreshToken: string;
  isNewUser: boolean;
  phoneNumber?: string | null;
  createdAt: number;
}

export type TelegramSessionKind = 'auth' | 'phone';

const SESSION_TTL_MS = 10 * 60 * 1000;
const MAX_ISSUED_SESSIONS = 5000;
const EXPIRED_LINK_REPLY =
  `⌛ Bu havola eskirgan yoki allaqachon ishlatilgan.\n\nIltimos, TrustTag ilovasini oching va Telegram orqali kirish tugmasini qaytadan bosing.`;

// Session IDs the server handed to an app instance (unguessable, single-use).
// The bot only acts on IDs found here, so nobody can complete someone else's login
// by guessing or reusing an ID.
const issuedSessions = new Map<string, { kind: TelegramSessionKind; createdAt: number }>();

// Completed logins waiting for the app to pick them up (consumed on first read).
const activeSessions = new Map<string, TelegramAuthSessionData>();

// chatId -> issued phone session awaiting the user's contact
const pendingPhoneSessions = new Map<number, { sessionId: string; createdAt: number }>();

function pruneExpired() {
  const now = Date.now();
  for (const [key, data] of issuedSessions) {
    if (now - data.createdAt > SESSION_TTL_MS) issuedSessions.delete(key);
  }
  for (const [key, data] of activeSessions) {
    if (now - data.createdAt > SESSION_TTL_MS) activeSessions.delete(key);
  }
  for (const [key, data] of pendingPhoneSessions) {
    if (now - data.createdAt > SESSION_TTL_MS) pendingPhoneSessions.delete(key);
  }
}

setInterval(pruneExpired, 60 * 1000).unref?.();

/** Issues a fresh session ID for the Telegram deep link, or null when the store is full. */
export function issueTelegramSession(kind: TelegramSessionKind): string | null {
  if (issuedSessions.size >= MAX_ISSUED_SESSIONS) {
    pruneExpired();
    if (issuedSessions.size >= MAX_ISSUED_SESSIONS) return null;
  }
  // 24 bytes -> 32 base64url chars; deep-link payload allows [A-Za-z0-9_-], max 64.
  const id = crypto.randomBytes(24).toString('base64url');
  issuedSessions.set(id, { kind, createdAt: Date.now() });
  return id;
}

/** Takes an issued session out of the pending set if it is valid for this flow. */
function claimIssuedSession(sessionId: string, kind: TelegramSessionKind): boolean {
  const s = issuedSessions.get(sessionId);
  if (!s || s.kind !== kind || Date.now() - s.createdAt > SESSION_TTL_MS) return false;
  issuedSessions.delete(sessionId);
  return true;
}

/** Returns a completed login once; later calls with the same ID get null. */
export function consumeTelegramSession(sessionId: string): TelegramAuthSessionData | null {
  if (!sessionId) return null;
  const data = activeSessions.get(sessionId);
  if (!data) return null;
  activeSessions.delete(sessionId);
  if (Date.now() - data.createdAt > SESSION_TTL_MS) return null;
  return data;
}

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
    isBanned: user.isBanned,
    successfulSalesCount: user.successfulSalesCount ?? 0,
    successfulBuysCount: user.successfulBuysCount ?? 0,
    unresolvedReportsCount: user.unresolvedReportsCount ?? 0,
    preferredLang: user.preferredLang,
    authProvider: user.authProvider,
    telegramUsername: user.telegramUsername,
    wallet: user.wallet,
  };
}

let isPolling = false;
let updateOffset = 0;

/**
 * Start lightweight Telegram Bot long polling
 */
export function startTelegramBotPolling() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log('ℹ️ Telegram Bot Token not set. Telegram Bot polling disabled.');
    return;
  }

  if (isPolling) return;
  isPolling = true;

  console.log(`🤖 Starting Telegram Bot polling for @${process.env.TELEGRAM_BOT_USERNAME || 'TrustTagUzAuthBot'}...`);

  // Polling loop
  const poll = async () => {
    while (isPolling) {
      try {
        const url = `https://api.telegram.org/bot${token}/getUpdates?offset=${updateOffset}&timeout=2`;
        const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!resp.ok) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }

        const data: any = await resp.json();
        if (data.ok && Array.isArray(data.result) && data.result.length > 0) {
          for (const update of data.result) {
            updateOffset = update.update_id + 1;
            await handleTelegramUpdate(update, token);
          }
        }
        await new Promise((r) => setTimeout(r, 300));
      } catch (err: any) {
        // Network timeout / connection error - wait and retry
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  };

  poll().catch((err) => {
    console.error('Telegram polling error:', err);
    isPolling = false;
    setTimeout(() => startTelegramBotPolling(), 3000);
  });
}

/**
 * Handle incoming Telegram messages (Text, Commands, Contact sharing)
 */
async function handleTelegramUpdate(update: any, token: string) {
  const message = update.message;
  if (!message) return;

  const chatId = message.chat.id;
  const from = message.from;
  const text = message.text ? message.text.trim() : '';

  // 1. Helper to send instant ⌛ response within milliseconds
  const sendInstantAck = async (): Promise<number | null> => {
    try {
      const ackRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: '⌛',
        }),
      });
      if (ackRes.ok) {
        const d: any = await ackRes.json();
        return d?.result?.message_id || null;
      }
    } catch (e) {
      // Ignore ack failure
    }
    return null;
  };

  // Helper to edit the ⌛ message to the final result, or send a new message
  const sendOrEditReply = async (msgId: number | null, replyText: string, replyMarkup?: any) => {
    if (msgId) {
      try {
        const editRes = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            message_id: msgId,
            text: replyText,
            parse_mode: 'HTML',
          }),
        });
        if (editRes.ok) return;
      } catch (e) {
        // Fallback to sending new message
      }
    }

    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: replyText,
        parse_mode: 'HTML',
        reply_markup: replyMarkup || { remove_keyboard: true },
      }),
    });
  };

  // 2. Handle Contact Sharing (100% Free Phone Number Verification)
  if (message.contact) {
    const ackId = await sendInstantAck();

    // Only the sender's own contact counts: a forwarded/shared contact card of
    // someone else would otherwise log the sender into that person's account.
    if (!from || message.contact.user_id !== from.id) {
      await sendOrEditReply(
        ackId,
        `⚠️ Iltimos, faqat <b>o'zingizning</b> telefon raqamingizni pastdagi tugma orqali yuboring.`
      );
      return;
    }

    const pending = pendingPhoneSessions.get(chatId);
    if (!pending || Date.now() - pending.createdAt > SESSION_TTL_MS) {
      pendingPhoneSessions.delete(chatId);
      await sendOrEditReply(
        ackId,
        `⌛ Sessiya topilmadi yoki muddati tugagan. Iltimos, TrustTag ilovasidan qaytadan "Telegram orqali tasdiqlash" tugmasini bosing.`
      );
      return;
    }
    const sessionId = pending.sessionId;

    let rawPhone = String(message.contact.phone_number || '').trim();
    if (!rawPhone.startsWith('+')) {
      rawPhone = '+' + rawPhone;
    }

    const tgId = String(from.id);
    const tgUsername = from?.username ? from.username.replace(/^@/, '').trim() : null;
    const tgFullName = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi';

    try {
      let user = await prisma.user.findFirst({
        where: {
          OR: [
            { phoneNumber: rawPhone },
            ...(tgId ? [{ telegramId: tgId }] : []),
          ],
        },
        include: { wallet: true },
      });

      if (user?.isBanned) {
        pendingPhoneSessions.delete(chatId);
        await sendOrEditReply(ackId, `⛔ Ushbu hisob bloklangan.`, { remove_keyboard: true });
        return;
      }

      const isNewUser = !user;

      if (!user) {
        user = await prisma.user.create({
          data: {
            phoneNumber: rawPhone,
            isPhoneVerified: true,
            telegramId: tgId,
            telegramUsername: tgUsername,
            fullName: tgFullName,
            authProvider: 'PHONE',
            avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(rawPhone)}`,
            wallet: { create: newUserWalletCreate() },
          },
          include: { wallet: true },
        });
      } else {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            phoneNumber: rawPhone,
            isPhoneVerified: true,
            telegramId: user.telegramId || tgId,
            telegramUsername: tgUsername || user.telegramUsername,
          },
          include: { wallet: true },
        });
      }

      const { token: userJwt, refreshToken } = generateTokens(user);

      await prisma.user.update({
        where: { id: user.id },
        data: { refreshToken },
      });

      const formattedUser = formatUserResponse(user);

      // Save to active sessions for frontend polling
      const sessionData: TelegramAuthSessionData = {
        user: formattedUser,
        token: userJwt,
        refreshToken,
        isNewUser,
        phoneNumber: rawPhone,
        createdAt: Date.now(),
      };

      // Picked up once by the app via GET /auth/telegram/check-session.
      activeSessions.set(sessionId, sessionData);
      pendingPhoneSessions.delete(chatId);

      const reply = `✅ <b>Telefon raqamingiz tasdiqlandi!</b>\n\n📱 <code>${rawPhone}</code>\n\n🛡️ TrustTag hisobingizga muvaffaqiyatli bog'landi. Endi ilovaga qaytishingiz mumkin — tizimga kirdingiz!`;
      await sendOrEditReply(ackId, reply, { remove_keyboard: true });

      console.log(`📱 Telegram Contact Verified: ${rawPhone} for session ${sessionId}`);
      return;
    } catch (err: any) {
      console.error('Error handling contact sharing:', err);
      await sendOrEditReply(ackId, `❌ Xatolik yuz berdi. Iltimos, birozdan so'ng qayta urinib ko'ring.`);
    }
    return;
  }

  // 3. Handle "/start phone_<sessionId>" - Prompt for contact sharing.
  // The id must be one the server issued via POST /auth/telegram/session.
  if (text.startsWith('/start phone_')) {
    const ackId = await sendInstantAck();
    const sessionId = text.slice('/start phone_'.length).trim();
    if (!sessionId || !claimIssuedSession(sessionId, 'phone')) {
      await sendOrEditReply(ackId, EXPIRED_LINK_REPLY, { remove_keyboard: true });
      return;
    }
    pendingPhoneSessions.set(chatId, { sessionId, createdAt: Date.now() });

    const promptText = `🛡️ <b>TrustTag Xavfsiz Savdo</b>\n\nTelefon raqamingizni bepul va 1 bosishda tasdiqlash uchun pastdagi <b>"📱 Telefon raqamimni yuborish"</b> tugmasini bosing:`;

    // Prompt needs keyboard markup, so send fresh message
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: promptText,
        parse_mode: 'HTML',
        reply_markup: {
          keyboard: [
            [
              {
                text: '📱 Telefon raqamimni yuborish',
                request_contact: true,
              },
            ],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }),
    });
    return;
  }

  // 4. Handle "/start auth_<sessionId>". The id must be one the server issued via
  // POST /auth/telegram/session; a bare "/start" just gets the welcome message.
  if (text.startsWith('/start auth_')) {
    const ackId = await sendInstantAck();
    const targetSessionId = text.slice('/start auth_'.length).trim();
    if (!from || !targetSessionId || !claimIssuedSession(targetSessionId, 'auth')) {
      await sendOrEditReply(ackId, EXPIRED_LINK_REPLY, { remove_keyboard: true });
      return;
    }

    try {
      const tgId = String(from.id);
      const tgUsername = from.username ? String(from.username).replace(/^@/, '').trim() : null;
      const tgFullName = [from.first_name, from.last_name].filter(Boolean).join(' ') || (tgUsername ? `@${tgUsername}` : 'Telegram User');

      // Match on the immutable Telegram id only: usernames can be changed and
      // re-claimed by someone else.
      let user = await prisma.user.findFirst({
        where: { telegramId: tgId },
        include: { wallet: true },
      });

      if (user?.isBanned) {
        await sendOrEditReply(ackId, `⛔ Ushbu hisob bloklangan.`, { remove_keyboard: true });
        return;
      }

      const isNewUser = !user;

      if (!user) {
        user = await prisma.user.create({
          data: {
            telegramId: tgId,
            telegramUsername: tgUsername,
            fullName: tgFullName,
            authProvider: 'TELEGRAM',
            avatarUrl: `https://api.dicebear.com/7.x/bottts/png?seed=${encodeURIComponent(tgUsername || tgId || 'user')}`,
            wallet: { create: newUserWalletCreate() },
          },
          include: { wallet: true },
        });
      } else {
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            telegramId: user.telegramId || tgId,
            telegramUsername: tgUsername || user.telegramUsername,
          },
          include: { wallet: true },
        });
      }

      const { token: userJwt, refreshToken } = generateTokens(user);

      await prisma.user.update({
        where: { id: user.id },
        data: { refreshToken },
      });

      const formattedUser = formatUserResponse(user);

      // Save to active sessions for polling check
      const sessionData: TelegramAuthSessionData = {
        user: formattedUser,
        token: userJwt,
        refreshToken,
        isNewUser,
        createdAt: Date.now(),
      };

      // Picked up once by the app via GET /auth/telegram/check-session.
      activeSessions.set(targetSessionId, sessionData);

      // Send confirmation message to user on Telegram (morphing ⌛ into the final reply)
      const replyText = `✅ <b>Assalomu alaykum, ${tgFullName}!</b>\n\n🛡️ TrustTag hisobingiz muvaffaqiyatli tasdiqlandi!\n\n${
        isNewUser ? '🎁 Sizga <b>1,200,000 UZS</b> xush kelibsiz start balansi taqdim etildi.\n\n' : ''
      }Endi ilovaga qaytishingiz mumkin — tizimga avtomatik tarzda kirdingiz.`;

      await sendOrEditReply(ackId, replyText, { remove_keyboard: true });

      console.log(`🤖 Telegram Bot Authenticated: ${tgFullName} (@${tgUsername || tgId}) for session ${targetSessionId}`);
    } catch (err: any) {
      console.error('Error in handleTelegramUpdate:', err);
      await sendOrEditReply(ackId, `❌ Xatolik yuz berdi. Iltimos, birozdan so'ng qayta urinib ko'ring.`);
    }
    return;
  }

  // 5. Default welcome when no session is waiting and user sends /start or any message
  if (text) {
    const ackId = await sendInstantAck();
    const welcome = `Assalomu alaykum! 🛡️ <b>TrustTag Xavfsiz Savdo</b> platformasining rasmiy autentifikatsiya botiga xush kelibsiz.\n\nPlatformada 1 bosishda kirish yoki ro'yxatdan o'tish uchun ilovadan ushbu botga o'ting.`;
    await sendOrEditReply(ackId, welcome, { remove_keyboard: true });
  }
}
