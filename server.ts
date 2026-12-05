import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'farmeh9@gmail.com';

// Ephemeral fallback signing key when ADMIN_SESSION_SECRET is unset
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    return typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    return '';
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

interface ClaimedHash {
  salt: string;
  hash: string;
}

interface PendingSmsOtp {
  phone: string;
  codeHash: string;
  salt: string;
  expiresAt: number;
  attemptsRemaining: number;
}

// Server-side in-memory claimed passcode hash when ADMIN_PASSCODE env is not yet configured
let claimedAdminHash: ClaimedHash | null = null;
let pendingSmsOtp: PendingSmsOtp | null = null;
let lastSmsRequestedAt = 0;

function normalizeIranPhone(raw: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const ascii = raw
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .replace(/[^\d+]/g, '');

  if (ascii.startsWith('+98')) return `0${ascii.slice(3)}`;
  if (ascii.startsWith('0098')) return `0${ascii.slice(4)}`;
  if (ascii.startsWith('98') && ascii.length === 12) return `0${ascii.slice(2)}`;
  if (ascii.startsWith('9') && ascii.length === 10) return `0${ascii}`;
  return ascii;
}

function normalizeAsciiDigits(raw: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .trim();
}

function getAllowedAdminPhone(): string {
  const envRaw = (process.env.ADMIN_PHONE || '').trim();
  if (envRaw) {
    const normalized = normalizeIranPhone(envRaw);
    if (/^09\d{9}$/.test(normalized)) {
      return normalized;
    }
  }
  return '09025998716';
}

function getConfiguredEnvPasscode(): string {
  return cleanEnvSecret(process.env.ADMIN_PASSCODE);
}

function hashPasscodeWithSalt(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function issueSessionToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 2 * 60 * 60 * 1000, // 2 hours
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!constantTimeCompareStrings(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function cleanEnvSecret(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]|['"]$/g, '');
}

async function sendKavenegarOtpSms(
  phone: string,
  code: string,
): Promise<{ ok: boolean; error?: string; kavenegarStatus?: number; detail?: string }> {
  const apiKey = cleanEnvSecret(process.env.KAVENEGAR_API_KEY);
  if (!apiKey) {
    return { ok: false, error: 'KAVENEGAR_NOT_CONFIGURED' };
  }

  const template = cleanEnvSecret(process.env.KAVENEGAR_TEMPLATE);
  const sender = cleanEnvSecret(process.env.KAVENEGAR_SENDER);

  const endpoint = template
    ? `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`
    : `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/sms/send.json`;

  const params = new URLSearchParams();
  params.set('receptor', phone);

  if (template) {
    params.set('template', template);
    params.set('token', code);
  } else {
    if (sender) {
      params.set('sender', sender);
    }
    params.set('message', `کد ورود شما به تالار شوالیه رز: ${code}`);
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await resp.json().catch(() => null)) as {
      return?: { status?: number; message?: string };
    } | null;

    const kStatus = data?.return?.status;
    const kMsg = data?.return?.message;

    if (!resp.ok || kStatus !== 200) {
      console.error('[Kavenegar] SMS failed:', {
        httpStatus: resp.status,
        kStatus,
        kMsg,
        mode: template ? 'lookup' : 'send',
      });
      return {
        ok: false,
        error: 'KAVENEGAR_SEND_FAILED',
        kavenegarStatus: typeof kStatus === 'number' ? kStatus : resp.status,
        detail: typeof kMsg === 'string' ? kMsg : undefined,
      };
    }

    return { ok: true };
  } catch (err) {
    const reason = err instanceof Error ? err.name : 'NETWORK_ERROR';
    console.error('[Kavenegar] Network error:', reason);
    return { ok: false, error: 'KAVENEGAR_NETWORK_ERROR', detail: reason };
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const hasEnv = getConfiguredEnvPasscode().length > 0;
    const configured = hasEnv || claimedAdminHash !== null;
    const source = hasEnv ? 'env' : claimedAdminHash !== null ? 'claimed' : 'none';
    const smsEnabled = cleanEnvSecret(process.env.KAVENEGAR_API_KEY).length > 0;
    const hasKavenegarTemplate = cleanEnvSecret(process.env.KAVENEGAR_TEMPLATE).length > 0;
    const hasKavenegarSender = cleanEnvSecret(process.env.KAVENEGAR_SENDER).length > 0;
    const hasCustomAdminPhone = (process.env.ADMIN_PHONE || '').trim().length > 0;
    res.json({
      configured,
      source,
      smsEnabled,
      hasKavenegarTemplate,
      hasKavenegarSender,
      hasCustomAdminPhone,
    });
  });

  app.post('/api/admin/sms/request', async (req: Request, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const normalizedPhone = normalizeIranPhone(rawPhone);

    if (!/^09\d{9}$/.test(normalizedPhone)) {
      res.status(400).json({ ok: false, error: 'INVALID_PHONE' });
      return;
    }

    const allowedPhone = getAllowedAdminPhone();
    if (!constantTimeCompareStrings(normalizedPhone, allowedPhone)) {
      res.status(403).json({ ok: false, error: 'UNAUTHORIZED_PHONE' });
      return;
    }

    const now = Date.now();
    if (now - lastSmsRequestedAt < 45_000 && pendingSmsOtp && pendingSmsOtp.expiresAt > now) {
      res.status(429).json({ ok: false, error: 'RATE_LIMITED' });
      return;
    }

    const code = crypto.randomInt(1000, 10000).toString();
    const smsResult = await sendKavenegarOtpSms(normalizedPhone, code);
    if (!smsResult.ok) {
      const statusCode = smsResult.error === 'KAVENEGAR_NOT_CONFIGURED' ? 503 : 502;
      res.status(statusCode).json({
        ok: false,
        error: smsResult.error || 'SMS_FAILED',
        kavenegarStatus: smsResult.kavenegarStatus,
        detail: smsResult.detail,
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    pendingSmsOtp = {
      phone: normalizedPhone,
      codeHash: hashPasscodeWithSalt(code, salt),
      salt,
      expiresAt: now + 3 * 60 * 1000,
      attemptsRemaining: 5,
    };
    lastSmsRequestedAt = now;

    res.json({ ok: true, expiresInSeconds: 180 });
  });

  app.post('/api/admin/sms/verify', (req: Request, res: Response) => {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const normalizedPhone = normalizeIranPhone(rawPhone);
    const normalizedCode = normalizeAsciiDigits(rawCode);

    if (!/^09\d{9}$/.test(normalizedPhone) || !/^\d{4}$/.test(normalizedCode)) {
      res.status(400).json({ ok: false, error: 'INVALID_CODE_OR_PHONE' });
      return;
    }

    if (!pendingSmsOtp || Date.now() > pendingSmsOtp.expiresAt) {
      pendingSmsOtp = null;
      res.status(401).json({ ok: false, error: 'OTP_EXPIRED' });
      return;
    }

    if (!constantTimeCompareStrings(normalizedPhone, pendingSmsOtp.phone)) {
      res.status(403).json({ ok: false, error: 'UNAUTHORIZED_PHONE' });
      return;
    }

    if (pendingSmsOtp.attemptsRemaining <= 0) {
      pendingSmsOtp = null;
      res.status(429).json({ ok: false, error: 'TOO_MANY_ATTEMPTS' });
      return;
    }

    const candidateHash = hashPasscodeWithSalt(normalizedCode, pendingSmsOtp.salt);
    if (!constantTimeCompareStrings(candidateHash, pendingSmsOtp.codeHash)) {
      pendingSmsOtp.attemptsRemaining -= 1;
      if (pendingSmsOtp.attemptsRemaining <= 0) {
        pendingSmsOtp = null;
      }
      res.status(401).json({ ok: false, error: 'INVALID_CODE' });
      return;
    }

    pendingSmsOtp = null;
    res.json({ ok: true, token: issueSessionToken() });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (getConfiguredEnvPasscode().length > 0 || claimedAdminHash !== null) {
      res.status(409).json({ ok: false, error: 'Admin passcode is already configured.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ ok: false, error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeWithSalt(passcode, salt);
    claimedAdminHash = { salt, hash };

    res.json({ ok: true, token: issueSessionToken() });
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || passcode.length > 128) {
      res.status(400).json({ ok: false, error: 'Invalid passcode format.' });
      return;
    }

    const envPasscode = getConfiguredEnvPasscode();
    let valid = false;

    if (envPasscode.length > 0) {
      valid = constantTimeCompareStrings(passcode, envPasscode);
    } else if (claimedAdminHash !== null) {
      const candidateHash = hashPasscodeWithSalt(passcode, claimedAdminHash.salt);
      valid = constantTimeCompareStrings(candidateHash, claimedAdminHash.hash);
    } else {
      res.status(409).json({ ok: false, error: 'Passcode not claimed yet.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ ok: false, error: 'Incorrect passcode.' });
      return;
    }

    res.json({ ok: true, token: issueSessionToken() });
  });

  // Allows the verified Firebase Google Admin (farmeh9@gmail.com) to unlock directly
  // and optionally set/reset the preview passcode if ADMIN_PASSCODE env is unset.
  app.post('/api/admin/google-unlock', async (req: Request, res: Response) => {
    if (!adminApp) {
      res.status(503).json({ ok: false, error: 'Firebase project is not configured.' });
      return;
    }

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ ok: false, error: 'Missing Google ID token.' });
      return;
    }

    try {
      const decoded = await getAdminAuth(adminApp).verifyIdToken(idToken);
      if (decoded.email !== ADMIN_EMAIL || decoded.email_verified !== true) {
        res.status(403).json({ ok: false, error: 'Unauthorized Google account.' });
        return;
      }

      const newPasscode =
        typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
      if (newPasscode && getConfiguredEnvPasscode().length === 0) {
        if (newPasscode.length < 6 || newPasscode.length > 128) {
          res.status(400).json({ ok: false, error: 'Passcode must be 6-128 characters.' });
          return;
        }
        const salt = crypto.randomBytes(16).toString('hex');
        claimedAdminHash = { salt, hash: hashPasscodeWithSalt(newPasscode, salt) };
      }

      res.json({ ok: true, token: issueSessionToken() });
    } catch {
      res.status(401).json({ ok: false, error: 'Invalid Google session.' });
    }
  });

  app.get('/api/admin/session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true });
  });

  const telegramRateWindow = new Map<string, number[]>();
  const recentLeadKeys = new Map<string, number>();

  function escapeTelegramMarkdown(text: string): string {
    return text.replace(/([_*`[\]])/g, '\\$1');
  }

  function sanitizeLeadText(raw: unknown, maxLen = 80): string {
    if (typeof raw !== 'string') return '';
    return raw
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  app.post('/api/leads/telegram', async (req: Request, res: Response) => {
    const botToken = cleanEnvSecret(process.env.TELEGRAM_BOT_TOKEN);
    const chatId = cleanEnvSecret(process.env.TELEGRAM_CHAT_ID);

    if (!botToken || !chatId) {
      res.status(503).json({ ok: false, error: 'TELEGRAM_NOT_CONFIGURED' });
      return;
    }

    const name = sanitizeLeadText(req.body?.name, 80);
    const birthDate = sanitizeLeadText(req.body?.birthDate ?? req.body?.birthdate, 80);
    const phone = sanitizeLeadText(req.body?.phone, 24).replace(/[^\d+]/g, '');
    const sessionId = sanitizeLeadText(req.body?.sessionId, 80);

    if (!name || phone.length < 8) {
      res.status(400).json({ ok: false, error: 'INVALID_LEAD_PAYLOAD' });
      return;
    }

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recentTimestamps = (telegramRateWindow.get(clientIp) || []).filter(
      (ts) => now - ts < 60_000,
    );
    if (recentTimestamps.length >= 6) {
      res.status(429).json({ ok: false, error: 'RATE_LIMITED' });
      return;
    }
    recentTimestamps.push(now);
    telegramRateWindow.set(clientIp, recentTimestamps);

    if (sessionId) {
      const dedupKey = `${sessionId}:${phone}`;
      const lastSent = recentLeadKeys.get(dedupKey) || 0;
      if (now - lastSent < 60_000) {
        res.json({ ok: true, deduplicated: true });
        return;
      }
      recentLeadKeys.set(dedupKey, now);
    }

    const submittedAtFa = new Date().toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
    const message =
      `🌹 *لید جدید در شوالیه رز* 🌹\n\n` +
      `👤 *نام:* ${escapeTelegramMarkdown(name || 'ثبت نشده')}\n` +
      `📞 *شماره تماس:* \`${phone.replace(/`/g, '') || 'ثبت نشده'}\`\n` +
      `🎂 *تاریخ تولد:* ${escapeTelegramMarkdown(birthDate || 'ثبت نشده')}\n` +
      `⏰ *زمان ثبت:* ${escapeTelegramMarkdown(submittedAtFa)}`;

    try {
      const tgResp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: 'Markdown',
        }),
        signal: AbortSignal.timeout(8000),
      });

      const tgData = (await tgResp.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
      } | null;

      if (!tgResp.ok || !tgData?.ok) {
        console.error('[Telegram] sendMessage failed:', {
          status: tgResp.status,
          description: tgData?.description,
        });
        res.status(502).json({ ok: false, error: 'TELEGRAM_SEND_FAILED' });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('[Telegram] network error:', err instanceof Error ? err.name : 'ERROR');
      res.status(502).json({ ok: false, error: 'TELEGRAM_NETWORK_ERROR' });
    }
  });

  app.get('/api/admin/netlify-zip', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }

    const zipPath = path.resolve(__dirname, 'netlify-export', 'rose-knight-netlify.zip');
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ ok: false, error: 'Package not found.' });
      return;
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="rose-knight-netlify.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(zipPath);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`The Rose Knight server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
