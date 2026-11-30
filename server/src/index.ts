import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import http from 'http';
import cors from 'cors';
import path from 'path';
import { Server } from 'socket.io';
import locationsRouter from './routes/locations';
import productsRouter from './routes/products';
import tradesRouter from './routes/trades';
import disputesRouter from './routes/disputes';
import walletsRouter from './routes/wallets';
import usersRouter from './routes/users';
import authRouter from './routes/auth';
import paymentsRouter from './routes/payments';
import uploadRouter from './routes/upload';
import { setupSocketHandlers } from './socket';
import { startEscrowCronJobs } from './cron/escrowJob';
import { startTelegramBotPolling } from './services/telegramBotService';

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

// Allow CORS from web browser preview and mobile clients
export const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
  },
});

app.use(cors());
app.use(express.json());

// Serve uploaded media statically
// nosniff + sandbox CSP so a file can never execute as a page, even one uploaded
// before the type whitelist existed.
app.use(
  '/uploads',
  express.static(path.join(__dirname, '../uploads'), {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    },
  })
);

// API Routes
app.use('/api/auth', authRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/locations', locationsRouter);
app.use('/api/products', productsRouter);
app.use('/api/trades', tradesRouter);
app.use('/api/disputes', disputesRouter);
app.use('/api/wallets', walletsRouter);
app.use('/api/users', usersRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'TrustTag Marketplace Server', market: 'Uzbekistan (UZS)' });
});

// Global error handler (including Multer upload errors)
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled server error:', err);
  if (err?.name === 'MulterError' || err?.message === 'Only image files are allowed') {
    return res.status(400).json({ error: err.message || 'Invalid file upload' });
  }
  res.status(err?.status || 500).json({ error: err?.message || 'Internal server error' });
});

// Background jobs touch real money (escrow auto-release) and steal Telegram updates
// from any other process polling the same bot token. They default to ON only in
// production; locally they stay OFF unless explicitly enabled.
const IS_PROD = process.env.NODE_ENV === 'production';
const flag = (name: string, fallback: boolean) => {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return v === '1' || v.toLowerCase() === 'true';
};
const ENABLE_ESCROW_CRON = flag('ENABLE_ESCROW_CRON', IS_PROD);
const ENABLE_TELEGRAM_POLLING = flag('ENABLE_TELEGRAM_POLLING', IS_PROD);

setupSocketHandlers(io);

if (ENABLE_ESCROW_CRON) {
  startEscrowCronJobs();
} else {
  console.log('⏸️  Escrow cron disabled (set ENABLE_ESCROW_CRON=true to enable)');
}

if (ENABLE_TELEGRAM_POLLING) {
  startTelegramBotPolling(io);
} else {
  console.log('⏸️  Telegram bot polling disabled (set ENABLE_TELEGRAM_POLLING=true to enable)');
}

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`🚀 TrustTag Server is running on http://localhost:${PORT}`);
});

