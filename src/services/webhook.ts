export interface LeadStepPayload {
  sessionId: string;
  name?: string;
  birthdate?: string;
  phone?: string;
  completed?: boolean;
  notes?: string;
}

export function sanitizeField(value: string, maxLength = 120): string {
  return value
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export async function saveLeadStep(payload: LeadStepPayload): Promise<void> {
  const sanitizedSessionId = sanitizeField(payload.sessionId, 80);
  const sanitizedName = payload.name ? sanitizeField(payload.name, 80) : '';
  const sanitizedBirthdate = payload.birthdate ? sanitizeField(payload.birthdate, 80) : '';
  const sanitizedPhone = payload.phone
    ? sanitizeField(payload.phone.replace(/[^\d+]/g, ''), 24)
    : '';
  const sanitizedNotes = payload.notes ? sanitizeField(payload.notes, 240) : '';

  if (!sanitizedName && !sanitizedBirthdate && !sanitizedPhone && !payload.completed) {
    return;
  }

  try {
    await fetch('/api/leads', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sessionId: sanitizedSessionId,
        name: sanitizedName,
        birthDate: sanitizedBirthdate,
        phone: sanitizedPhone,
        completed: payload.completed === true,
        notes: sanitizedNotes,
      }),
      keepalive: true,
    });
  } catch {
    // Keep the poetic visitor experience uninterrupted on transient network errors
  }
}
