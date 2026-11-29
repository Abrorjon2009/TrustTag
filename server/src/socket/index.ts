import { Server, Socket } from 'socket.io';
import { prisma } from '../db';

export function setupSocketHandlers(io: Server) {
  io.on('connection', (socket: Socket) => {
    // Join a user-specific notification room
    socket.on('join_user', (userId: string) => {
      if (userId) {
        socket.join(`user_${userId}`);
      }
    });

    socket.on('leave_user', (userId: string) => {
      if (userId) {
        socket.leave(`user_${userId}`);
      }
    });

    // Join a specific trade chat room
    socket.on('join_trade', (tradeSessionId: string) => {
      socket.join(`trade_${tradeSessionId}`);
      console.log(`Socket ${socket.id} joined trade room: trade_${tradeSessionId}`);
    });

    // Leave a trade chat room
    socket.on('leave_trade', (tradeSessionId: string) => {
      socket.leave(`trade_${tradeSessionId}`);
    });

    // Send a new message
    socket.on('send_message', async (data: { tradeSessionId: string; senderId: string; text: string }) => {
      const { tradeSessionId, senderId, text } = data;
      if (!tradeSessionId || !senderId || !text?.trim()) return;

      try {
        const trade = await prisma.tradeSession.findUnique({
          where: { id: tradeSessionId },
          include: { product: { select: { title: true } } },
        });
        if (!trade || (trade.buyerId !== senderId && trade.sellerId !== senderId)) {
          return;
        }

        const msg = await prisma.chatMessage.create({
          data: {
            tradeSessionId,
            senderId,
            messageText: text.trim(),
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
            message: `${trade.product.title}: ${text.trim().slice(0, 80)}`,
            type: 'NEW_MESSAGE',
            linkId: tradeSessionId,
          },
        });
        io.to(`user_${recipientId}`).emit('notification', { tradeSessionId });
      } catch (err) {
        console.error('Socket send_message error:', err);
      }
    });

    socket.on('disconnect', () => {
      // Clean up
    });
  });
}

