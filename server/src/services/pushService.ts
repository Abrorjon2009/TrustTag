import { prisma } from '../db';

/**
 * Push notifications through the free Expo push service (which relays to FCM / APNs).
 *
 * Token storage: each user's Expo push token is kept in the `User.firebaseUid` column
 * (String? @unique, previously unused). This avoids a schema migration on the prod DB.
 * One device per user: the last device that registers wins. If multi-device support is
 * needed later, move tokens to a dedicated PushToken table (needs a migration).
 */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH_SIZE = 100; // Expo's per-request limit
const ACCESS_TOKEN = process.env.EXPO_ACCESS_TOKEN || '';

export const PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[^\]]+\]$/;

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/** Saves the caller's push token, taking it away from any other account that had it. */
export async function registerPushToken(userId: string, token: string): Promise<void> {
  await prisma.$transaction([
    prisma.user.updateMany({
      where: { firebaseUid: token, id: { not: userId } },
      data: { firebaseUid: null },
    }),
    prisma.user.update({ where: { id: userId }, data: { firebaseUid: token } }),
  ]);
}

export async function clearPushToken(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { firebaseUid: null } });
}

/**
 * Sends a push to every listed user that has a registered device.
 * Fire-and-forget safe: never throws, so callers can skip awaiting it.
 */
export async function sendPush(userIds: string[], payload: PushPayload): Promise<void> {
  try {
    const ids = [...new Set(userIds)].filter(Boolean);
    if (ids.length === 0) return;

    const users = await prisma.user.findMany({
      where: { id: { in: ids }, firebaseUid: { not: null }, isBanned: false },
      select: { firebaseUid: true },
    });
    const tokens = users
      .map((u) => u.firebaseUid as string)
      .filter((t) => PUSH_TOKEN_PATTERN.test(t));
    if (tokens.length === 0) return;

    const messages = tokens.map((to) => ({
      to,
      title: payload.title,
      body: payload.body.length > 180 ? `${payload.body.slice(0, 177)}...` : payload.body,
      data: payload.data ?? {},
      sound: 'default',
      channelId: 'default',
      priority: 'high',
    }));

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (ACCESS_TOKEN) headers.Authorization = `Bearer ${ACCESS_TOKEN}`;

    for (let i = 0; i < messages.length; i += BATCH_SIZE) {
      const batch = messages.slice(i, i + BATCH_SIZE);
      const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.warn(`[push] Expo push API returned ${res.status}: ${text.slice(0, 300)}`);
        continue;
      }
      const json = (await res.json().catch(() => null)) as { data?: ExpoTicket[] } | null;
      const tickets = json?.data ?? [];

      // Tokens for uninstalled apps come back as DeviceNotRegistered: forget them.
      const dead = batch
        .filter((_, idx) => tickets[idx]?.details?.error === 'DeviceNotRegistered')
        .map((m) => m.to);
      if (dead.length > 0) {
        await prisma.user.updateMany({ where: { firebaseUid: { in: dead } }, data: { firebaseUid: null } });
      }
      const otherErrors = tickets.filter((t) => t.status === 'error' && t.details?.error !== 'DeviceNotRegistered');
      if (otherErrors.length > 0) {
        console.warn('[push] Expo ticket errors:', otherErrors.map((t) => t.details?.error || t.message).join(', '));
      }
    }
  } catch (err) {
    console.warn('[push] send failed (non-blocking):', err);
  }
}
