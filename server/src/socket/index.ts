import { Server, Socket } from 'socket.io';
import { prisma } from '../db';
import { verifyAccessToken } from '../middleware/auth';
import { sendPush } from '../services/pushService';

const MAX_MESSAGE_LENGTH = 2000;

interface SocketUser {
  userId: string;
  isAdmin: boolean;
}

/** Reads the identity established at handshake; null for anonymous sockets. */
function authedUser(socket: Socket): SocketUser | null {
  return (socket.data.user as SocketUser | undefined) ?? null;
}

async function canAccessTrade(user: SocketUser, tradeSessionId: string) {
  const trade = await prisma.tradeSession.findUnique({
    where: { id: tradeSessionId },
    select: { buyerId: true, sellerId: true },
  });
  if (!trade) return null;
  const isParticipant = trade.buyerId === user.userId || trade.sellerId === user.userId;
  return isParticipant || user.isAdmin ? trade : null;
}

export function setupSocketHandlers(io: Server) {
  // Handshake auth: clients pass `auth: { token }`. Anonymous sockets may still
  // connect (the web Telegram login flow listens before it has a token), but they
  // can't join rooms or send messages.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) return next();
    try {
      const userId = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, isAdmin: true, isBanned: true },
      });
      if (!user || user.isBanned) return next(new Error('UNAUTHORIZED'));
      socket.data.user = { userId: user.id, isAdmin: user.isAdmin } satisfies SocketUser;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = authedUser(socket);

    // Each authenticated socket gets its own notification room automatically.
    if (user) socket.join(`user_${user.userId}`);

    // Kept for older clients: the argument is ignored and only the caller's own room is joined.
    socket.on('join_user', () => {
      if (user) socket.join(`user_${user.userId}`);
    });
    socket.on('leave_user', () => {
      if (user) socket.leave(`user_${user.userId}`);
    });

    // Join a trade chat room (participants and admins only)
    socket.on('join_trade', async (tradeSessionId: unknown) => {
      if (!user || typeof tradeSessionId !== 'string' || !tradeSessionId) return;
      try {
        if (await canAccessTrade(user, tradeSessionId)) {
          socket.join(`trade_${tradeSessionId}`);
        }
      } catch (err) {
        console.error('Socket join_trade error:', err);
      }
    });

    socket.on('leave_trade', (tradeSessionId: unknown) => {
      if (typeof tradeSessionId === 'string') socket.leave(`trade_${tradeSessionId}`);
    });

    // Send a new message. The sender is always the authenticated user; any
    // client-supplied senderId is ignored.
    socket.on('send_message', async (data: { tradeSessionId?: unknown; text?: unknown }) => {
      if (!user || !data) return;
      const { tradeSessionId } = data;
      const text = typeof data.text === 'string' ? data.text.trim().slice(0, MAX_MESSAGE_LENGTH) : '';
      if (typeof tradeSessionId !== 'string' || !tradeSessionId || !text) return;
      const senderId = user.userId;

      try {
        const trade = await prisma.tradeSession.findUnique({
          where: { id: tradeSessionId },
          include: { product: { select: { title: true } } },
        });
        // Only the buyer and seller can post (admins can read but not speak as a party).
        if (!trade || (trade.buyerId !== senderId && trade.sellerId !== senderId)) {
          return;
        }

        const msg = await prisma.chatMessage.create({
          data: {
            tradeSessionId,
            senderId,
            messageText: text,
            isSystemEvent: false,
          },
          include: {
            sender: {
              select: {
                id: true,
                fullName: true,
                avatarUrl: true,
              },
            },
          },
        });

        await prisma.tradeSession.update({
          where: { id: tradeSessionId },
          data: { updatedAt: new Date() },
        });

        // Broadcast to all participants in this room
        io.to(`trade_${tradeSessionId}`).emit('new_message', msg);

        // Notify the recipient user's room for live badge updates
        const recipientId = trade.buyerId === senderId ? trade.sellerId : trade.buyerId;
        await prisma.notification.create({
          data: {
            userId: recipientId,
            title: `💬 ${msg.sender.fullName}`,
            message: `${trade.product.title}: ${text.slice(0, 80)}`,
            type: 'NEW_MESSAGE',
            linkId: tradeSessionId,
          },
        });
        io.to(`user_${recipientId}`).emit('notification', { tradeSessionId });

        // Phone push, unless the recipient already has this chat open.
        const inRoom = await io.in(`trade_${tradeSessionId}`).fetchSockets();
        const recipientWatching = inRoom.some(
          (s) => (s.data.user as SocketUser | undefined)?.userId === recipientId
        );
        if (!recipientWatching) {
          void sendPush([recipientId], {
            title: `💬 ${msg.sender.fullName}`,
            body: `${trade.product.title}: ${text.slice(0, 120)}`,
            data: { tradeId: tradeSessionId, type: 'NEW_MESSAGE' },
          });
        }
      } catch (err) {
        console.error('Socket send_message error:', err);
      }
    });
  });
}
