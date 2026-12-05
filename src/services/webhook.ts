import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';

const LIVE_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbzJBhstJvl8VdpWlIYttUDaJBbEmo20CYDU4xk1_NY_YrojqKFhsIE33opdiJRXcp7VGA/exec';

const WEBHOOK_URL =
  (import.meta.env.VITE_GOOGLE_APPS_SCRIPT_URL as string | undefined)?.trim() || LIVE_WEBHOOK_URL;

export interface RegisterLeadPayload {
  sessionId: string;
  name: string;
  birthdate: string;
  phone: string;
  notes?: string;
}

export interface CompleteLetterPayload {
  sessionId: string;
  name: string;
}

export function sanitizeField(value: string, maxLength = 120): string {
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length >= 6 ? cleaned : `rk_${Date.now()}`;
}

async function saveLeadToFirestore(payload: {
  sessionId: string;
  name: string;
  birthdate: string;
  phone: string;
  notes?: string;
}): Promise<void> {
  const leadId = sanitizeDocId(`${payload.sessionId}_${Date.now()}`);
  const safeSessionId = sanitizeDocId(payload.sessionId).slice(0, 80);

  const docData: Record<string, unknown> = {
    name: payload.name.slice(0, 80),
    birthdate: payload.birthdate.slice(0, 80),
    phone: payload.phone.replace(/[^0-9+]/g, '').slice(0, 24),
    sessionId: safeSessionId,
    createdAt: serverTimestamp(),
  };

  if (payload.notes) {
    docData.notes = payload.notes.slice(0, 240);
  }

  try {
    await setDoc(doc(db, 'leads', leadId), docData);
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.CREATE, `leads/${leadId}`);
    }
    // Silently tolerate transient offline network issues so the visitor experience remains smooth
  }
}

async function saveCompletionToFirestore(payload: {
  sessionId: string;
  name: string;
}): Promise<void> {
  const completionId = sanitizeDocId(`${payload.sessionId}_${Date.now()}`);
  const safeSessionId = sanitizeDocId(payload.sessionId).slice(0, 80);

  const docData: Record<string, unknown> = {
    sessionId: safeSessionId,
    completedAt: serverTimestamp(),
  };

  if (payload.name) {
    docData.name = payload.name.slice(0, 80);
  }

  try {
    await setDoc(doc(db, 'completions', completionId), docData);
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.CREATE, `completions/${completionId}`);
    }
  }
}

async function postToAppsScript(body: Record<string, string>, maxWaitMs = 1400): Promise<void> {
  try {
    const fetchPromise = fetch(WEBHOOK_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(body),
      keepalive: true,
    });

    await Promise.race([
      fetchPromise,
      new Promise<void>((resolve) => window.setTimeout(resolve, maxWaitMs)),
    ]);
  } catch {
    // Keep the poetic experience intact on transient webhook network errors
  }
}

export async function trackVisitor(sessionId: string): Promise<void> {
  await postToAppsScript({
    action: 'visit',
    sessionId: sanitizeField(sessionId, 80),
  });
}

async function dispatchLeadToServer(payload: {
  sessionId: string;
  name: string;
  birthdate: string;
  phone: string;
  notes?: string;
}): Promise<void> {
  try {
    await Promise.race([
      fetch('/api/leads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: payload.sessionId,
          name: payload.name,
          birthDate: payload.birthdate,
          phone: payload.phone,
          notes: payload.notes || '',
        }),
        keepalive: true,
      }),
      new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
    ]);
  } catch {
    // Keep the poetic visitor experience uninterrupted on transient errors
  }
}

export async function submitLeadData(payload: RegisterLeadPayload): Promise<void> {
  const sanitizedName = sanitizeField(payload.name, 80);
  const sanitizedBirthdate = sanitizeField(payload.birthdate, 80);
  const sanitizedPhone = sanitizeField(payload.phone.replace(/[^\d+]/g, ''), 24);
  const sanitizedSessionId = sanitizeField(payload.sessionId, 80);
  const sanitizedNotes = sanitizeField(payload.notes || '', 240);

  const webhookBundle: Record<string, string> = {
    action: 'register',
    sessionId: sanitizedSessionId,
    name: sanitizedName,
    birthdate: sanitizedBirthdate,
    phone: sanitizedPhone,
    notes: sanitizedNotes,
    submittedAt: new Date().toISOString(),
  };

  // Persist on app server, Cloud Firestore, and Google Apps Script Webhook
  await Promise.all([
    dispatchLeadToServer({
      sessionId: sanitizedSessionId,
      name: sanitizedName,
      birthdate: sanitizedBirthdate,
      phone: sanitizedPhone,
      notes: sanitizedNotes || undefined,
    }),
    saveLeadToFirestore({
      sessionId: sanitizedSessionId,
      name: sanitizedName,
      birthdate: sanitizedBirthdate,
      phone: sanitizedPhone,
      notes: sanitizedNotes || undefined,
    }),
    postToAppsScript(webhookBundle, 1400),
    new Promise<void>((resolve) => window.setTimeout(resolve, 480)),
  ]);
}

export async function trackLetterCompleted(payload: CompleteLetterPayload): Promise<void> {
  const sanitizedName = sanitizeField(payload.name, 80);
  const sanitizedSessionId = sanitizeField(payload.sessionId, 80);

  await Promise.all([
    saveCompletionToFirestore({
      sessionId: sanitizedSessionId,
      name: sanitizedName,
    }),
    postToAppsScript({
      action: 'complete',
      sessionId: sanitizedSessionId,
      name: sanitizedName,
    }),
  ]);
}
