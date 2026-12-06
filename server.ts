import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral fallback signing key when ADMIN_SESSION_SECRET is unset
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const DATA_DIR = path.resolve(__dirname, 'data');
const LEADS_FILE = path.resolve(DATA_DIR, 'leads.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');

interface ClaimedHash {
  salt: string;
  hash: string;
}

interface StoredLead {
  id: string;
  name: string;
  phone: string;
  birthdate: string;
  sessionId?: string;
  stage?: 'name' | 'birthdate' | 'phone' | 'completed';
  completed?: boolean;
  telegramNotified?: boolean;
  notes?: string;
  createdAtMs: number;
  updatedAtMs?: number;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadClaimedAdminHash(): ClaimedHash | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as Partial<ClaimedHash>;
    if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    // Ignore malformed auth file
  }
  return null;
}

function saveClaimedAdminHash(entry: ClaimedHash): void {
  ensureDataDir();
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(entry, null, 2), 'utf8');
}

function loadStoredLeads(): StoredLead[] {
  try {
    if (!fs.existsSync(LEADS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(LEADS_FILE, 'utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredLead =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as StoredLead).id === 'string' &&
        typeof (item as StoredLead).name === 'string' &&
        typeof (item as StoredLead).phone === 'string' &&
        typeof (item as StoredLead).birthdate === 'string' &&
        typeof (item as StoredLead).createdAtMs === 'number',
    );
  } catch {
    return [];
  }
}

function saveStoredLeads(leads: StoredLead[]): void {
  ensureDataDir();
  const tmpFile = `${LEADS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(leads, null, 2), 'utf8');
  fs.renameSync(tmpFile, LEADS_FILE);
}

let claimedAdminHash: ClaimedHash | null = loadClaimedAdminHash();

function cleanEnvSecret(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]|['"]$/g, '');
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

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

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

async function sendTelegramNotification(lead: {
  name: string;
  phone: string;
  birthdate: string;
}): Promise<{ ok: boolean; error?: string }> {
  const botToken = cleanEnvSecret(process.env.TELEGRAM_BOT_TOKEN);
  const chatId = cleanEnvSecret(process.env.TELEGRAM_CHAT_ID);

  if (!botToken || !chatId) {
    return { ok: false, error: 'TELEGRAM_NOT_CONFIGURED' };
  }

  const submittedAtFa = new Date().toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });
  const message =
    `🌹 *لید جدید در شوالیه رز* 🌹\n\n` +
    `👤 *نام:* ${escapeTelegramMarkdown(lead.name || 'ثبت نشده')}\n` +
    `📞 *شماره تماس:* \`${lead.phone.replace(/`/g, '') || 'ثبت نشده'}\`\n` +
    `🎂 *تاریخ تولد:* ${escapeTelegramMarkdown(lead.birthdate || 'ثبت نشده')}\n` +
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
      return { ok: false, error: 'TELEGRAM_SEND_FAILED' };
    }

    return { ok: true };
  } catch (err) {
    console.error('[Telegram] network error:', err instanceof Error ? err.name : 'ERROR');
    return { ok: false, error: 'TELEGRAM_NETWORK_ERROR' };
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  const verifyAttempts = new Map<string, number[]>();
  const leadRateWindow = new Map<string, number[]>();

  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const hasEnv = getConfiguredEnvPasscode().length > 0;
    const configured = hasEnv || claimedAdminHash !== null;
    const source = hasEnv ? 'env' : claimedAdminHash !== null ? 'claimed' : 'none';
    res.json({ configured, source });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (getConfiguredEnvPasscode().length > 0 || claimedAdminHash !== null) {
      res.status(409).json({ ok: false, error: 'Admin passcode is already configured.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 128) {
      res.status(400).json({ ok: false, error: 'Passcode must be between 4 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeWithSalt(passcode, salt);
    claimedAdminHash = { salt, hash };
    saveClaimedAdminHash(claimedAdminHash);

    res.json({ ok: true, token: issueSessionToken() });
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recent = (verifyAttempts.get(clientIp) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= 12) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a minute.' });
      return;
    }
    recent.push(now);
    verifyAttempts.set(clientIp, recent);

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

  app.get('/api/admin/session', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ ok: false });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/leads', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }

    const leads = loadStoredLeads().sort(
      (a, b) => (b.updatedAtMs ?? b.createdAtMs) - (a.updatedAtMs ?? a.createdAtMs),
    );
    res.json({ ok: true, leads });
  });

  app.delete('/api/admin/leads/:id', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }

    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
      res.status(400).json({ ok: false, error: 'Invalid lead ID.' });
      return;
    }

    const leads = loadStoredLeads();
    const nextLeads = leads.filter((item) => item.id !== id);
    if (nextLeads.length === leads.length) {
      res.status(404).json({ ok: false, error: 'Lead not found.' });
      return;
    }

    saveStoredLeads(nextLeads);
    res.json({ ok: true });
  });

  app.post('/api/leads', (req: Request, res: Response) => {
    const name = sanitizeLeadText(req.body?.name, 80);
    const birthdate = sanitizeLeadText(req.body?.birthDate ?? req.body?.birthdate, 80);
    const phone = sanitizeLeadText(req.body?.phone, 24).replace(/[^\d+]/g, '');
    const sessionId = sanitizeLeadText(req.body?.sessionId, 80).replace(/[^a-zA-Z0-9_-]/g, '_');
    const notes = sanitizeLeadText(req.body?.notes, 240);
    const completed = req.body?.completed === true;

    if (!sessionId && !name && birthdate.length < 2 && phone.length < 8) {
      res.status(400).json({ ok: false, error: 'INVALID_LEAD_PAYLOAD' });
      return;
    }
    if (!name && !birthdate && !phone && !completed) {
      res.status(400).json({ ok: false, error: 'EMPTY_LEAD_STEP' });
      return;
    }

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const recentTimestamps = (leadRateWindow.get(clientIp) || []).filter(
      (ts) => now - ts < 60_000,
    );
    if (recentTimestamps.length >= 30) {
      res.status(429).json({ ok: false, error: 'RATE_LIMITED' });
      return;
    }
    recentTimestamps.push(now);
    leadRateWindow.set(clientIp, recentTimestamps);

    const leads = loadStoredLeads();
    const existingIdx = sessionId
      ? leads.findIndex((item) => item.sessionId === sessionId || item.id === sessionId)
      : -1;
    const existing = existingIdx >= 0 ? leads[existingIdx] : null;

    const mergedName = name || existing?.name || '—';
    const mergedBirthdate = birthdate || existing?.birthdate || '';
    const mergedPhone = phone.length >= 8 ? phone : existing?.phone || '';
    const mergedCompleted = completed || existing?.completed === true;
    const mergedNotes = notes || existing?.notes;

    const stage: StoredLead['stage'] = mergedCompleted
      ? 'completed'
      : mergedPhone.length >= 8
        ? 'phone'
        : mergedBirthdate.length >= 2
          ? 'birthdate'
          : 'name';

    const shouldNotifyTelegram =
      mergedPhone.length >= 8 && existing?.telegramNotified !== true;

    const id =
      existing?.id ||
      (sessionId || `rk_${now}_${crypto.randomBytes(3).toString('hex')}`).replace(
        /[^a-zA-Z0-9_-]/g,
        '_',
      );

    const updatedRecord: StoredLead = {
      id,
      name: mergedName,
      phone: mergedPhone,
      birthdate: mergedBirthdate,
      ...(sessionId ? { sessionId } : existing?.sessionId ? { sessionId: existing.sessionId } : {}),
      stage,
      ...(mergedCompleted ? { completed: true } : {}),
      ...(shouldNotifyTelegram || existing?.telegramNotified ? { telegramNotified: true } : {}),
      ...(mergedNotes ? { notes: mergedNotes } : {}),
      createdAtMs: existing?.createdAtMs ?? now,
      updatedAtMs: now,
    };

    if (existingIdx >= 0) {
      leads.splice(existingIdx, 1);
    }
    leads.unshift(updatedRecord);
    saveStoredLeads(leads.slice(0, 2000));

    // Respond immediately so visitor navigation never waits on external networks
    res.json({ ok: true, id, stage });

    if (shouldNotifyTelegram) {
      void sendTelegramNotification({
        name: mergedName,
        phone: mergedPhone,
        birthdate: mergedBirthdate,
      });
    }
  });

  app.post('/api/leads/telegram', async (req: Request, res: Response) => {
    const name = sanitizeLeadText(req.body?.name, 80);
    const birthdate = sanitizeLeadText(req.body?.birthDate ?? req.body?.birthdate, 80);
    const phone = sanitizeLeadText(req.body?.phone, 24).replace(/[^\d+]/g, '');

    if (!name || phone.length < 8) {
      res.status(400).json({ ok: false, error: 'INVALID_LEAD_PAYLOAD' });
      return;
    }

    const tgResult = await sendTelegramNotification({ name, phone, birthdate });
    if (!tgResult.ok) {
      const statusCode = tgResult.error === 'TELEGRAM_NOT_CONFIGURED' ? 503 : 502;
      res.status(statusCode).json({ ok: false, error: tgResult.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/netlify-zip', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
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
