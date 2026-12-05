/**
 * The Rose Knight (شوالیه رز) — Google Apps Script Backend
 * ---------------------------------------------------------------------------
 * Deployment Instructions:
 * 1. Open your Google Sheet:
 *    https://docs.google.com/spreadsheets/d/1tUKbuwf_7kmYorSG4QbJUC1tU7Ed_OenKRfs0nJH3Q8/edit
 * 2. Go to Extensions -> Apps Script.
 * 3. Paste this entire file into Code.gs and save.
 * 4. Run `setupSheetsAndTrigger()` ONCE from the editor (select it in the top dropdown
 *    and click Run) to create the sheets and install the 11:59 PM nightly email trigger.
 * 5. Click Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 *    Copy the Web App URL (/exec) into VITE_GOOGLE_APPS_SCRIPT_URL in your frontend .env.
 */

const SPREADSHEET_ID = '1tUKbuwf_7kmYorSG4QbJUC1tU7Ed_OenKRfs0nJH3Q8';
const REPORT_EMAIL = 'farmeh9@gmail.com';
const TIMEZONE = 'Asia/Tehran';

const SHEET_LEADS = 'Leads';
const SHEET_VISITS = 'Visitors';
const SHEET_COMPLETIONS = 'Completions';

/**
 * Helper: format today's date key in Asia/Tehran (YYYY-MM-DD)
 */
function getDateKey_(date) {
  return Utilities.formatDate(date || new Date(), TIMEZONE, 'yyyy-MM-dd');
}

/**
 * Helper: format human-readable timestamp
 */
function getFormattedTimestamp_(date) {
  return Utilities.formatDate(date || new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
}

/**
 * Ensure required sheets and header columns exist.
 */
function ensureSheets_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);

  let leads = ss.getSheetByName(SHEET_LEADS);
  if (!leads) {
    leads = ss.insertSheet(SHEET_LEADS);
    leads.appendRow(['Timestamp', 'DateKey', 'SessionId', 'Name', 'Birthdate', 'PhoneNumber', 'CompletedLetter']);
    leads.getRange(1, 1, 1, 7).setFontWeight('bold');
    leads.setFrozenRows(1);
  }

  let visits = ss.getSheetByName(SHEET_VISITS);
  if (!visits) {
    visits = ss.insertSheet(SHEET_VISITS);
    visits.appendRow(['Timestamp', 'DateKey', 'SessionId']);
    visits.getRange(1, 1, 1, 3).setFontWeight('bold');
    visits.setFrozenRows(1);
  }

  let completions = ss.getSheetByName(SHEET_COMPLETIONS);
  if (!completions) {
    completions = ss.insertSheet(SHEET_COMPLETIONS);
    completions.appendRow(['Timestamp', 'DateKey', 'SessionId', 'Name']);
    completions.getRange(1, 1, 1, 4).setFontWeight('bold');
    completions.setFrozenRows(1);
  }

  return { ss, leads, visits, completions };
}

/**
 * Handle POST requests from The Rose Knight React frontend.
 * Supports actions:
 *   - "visit": Logs visitor entry (Scene 0 -> Scene 1)
 *   - "register": Saves Name, Birthdate, and Phone Number in real-time (Scene 6)
 *   - "complete": Marks letter completion (Scene 8 Page 3)
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
    let payload = {};
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch (_) {
        payload = (e && e.parameter) ? e.parameter : {};
      }
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const action = String(payload.action || 'register').trim();
    const sessionId = String(payload.sessionId || Utilities.getUuid()).trim();
    const now = new Date();
    const timestamp = getFormattedTimestamp_(now);
    const dateKey = getDateKey_(now);

    const { leads, visits, completions } = ensureSheets_();

    if (action === 'visit') {
      // Avoid duplicate visit logs for the same sessionId
      const existingVisits = visits.getDataRange().getValues();
      const alreadyLogged = existingVisits.some(function (row, idx) {
        return idx > 0 && String(row[2]) === sessionId;
      });
      if (!alreadyLogged) {
        visits.appendRow([timestamp, dateKey, sessionId]);
      }
      return jsonResponse_({ ok: true, action: 'visit', dateKey: dateKey });
    }

    if (action === 'register') {
      const name = String(payload.name || '').trim();
      const birthdate = String(payload.birthdate || '').trim();
      // Prefix phone with single quote if needed or store as clean string so leading zero is preserved
      const phoneRaw = String(payload.phone || '').trim();
      const phone = phoneRaw ? "'" + phoneRaw.replace(/^'/, '') : '';

      leads.appendRow([timestamp, dateKey, sessionId, name, birthdate, phone, 'No']);
      sendLeadToTelegram_({ name: name, phone: phoneRaw, birthDate: birthdate, timestamp: timestamp });
      return jsonResponse_({ ok: true, action: 'register', dateKey: dateKey });
    }

    if (action === 'complete') {
      const name = String(payload.name || '').trim();

      // Log unique completion for accurate daily count
      const existingCompletions = completions.getDataRange().getValues();
      const alreadyCompleted = existingCompletions.some(function (row, idx) {
        return idx > 0 && String(row[2]) === sessionId;
      });
      if (!alreadyCompleted) {
        completions.appendRow([timestamp, dateKey, sessionId, name]);
      }

      // Also update CompletedLetter column on the matching Leads row
      const leadValues = leads.getDataRange().getValues();
      for (var i = leadValues.length - 1; i >= 1; i--) {
        if (String(leadValues[i][2]) === sessionId) {
          leads.getRange(i + 1, 7).setValue('Yes');
          break;
        }
      }

      return jsonResponse_({ ok: true, action: 'complete', dateKey: dateKey });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Health check endpoint for GET requests.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'The Rose Knight Sanctuary Webhook',
    timestamp: getFormattedTimestamp_(new Date()),
  });
}

/**
 * Time-driven nightly report sent at 11:59 PM to farmeh9@gmail.com.
 * Reports:
 *   1. Total visitors today
 *   2. Total users who finished reading the letter today
 */
function sendNightlyReport() {
  const { leads, visits, completions } = ensureSheets_();
  const todayKey = getDateKey_(new Date());

  const visitRows = visits.getDataRange().getValues();
  let totalVisitorsToday = 0;
  for (var i = 1; i < visitRows.length; i++) {
    if (String(visitRows[i][1]) === todayKey) {
      totalVisitorsToday++;
    }
  }

  const completionRows = completions.getDataRange().getValues();
  let totalCompletedToday = 0;
  for (var j = 1; j < completionRows.length; j++) {
    if (String(completionRows[j][1]) === todayKey) {
      totalCompletedToday++;
    }
  }

  const leadRows = leads.getDataRange().getValues();
  let totalLeadsToday = 0;
  for (var k = 1; k < leadRows.length; k++) {
    if (String(leadRows[k][1]) === todayKey) {
      totalLeadsToday++;
    }
  }

  const subject = 'The Rose Knight — Nightly Sanctuary Report (' + todayKey + ')';
  const plainBody =
    'The Rose Knight (شوالیه رز) — Nightly Report for ' + todayKey + '\n\n' +
    '• Total visitors today: ' + totalVisitorsToday + '\n' +
    '• Total users who finished reading the letter today: ' + totalCompletedToday + '\n' +
    '• Total contacts registered today: ' + totalLeadsToday + '\n\n' +
    'Sheet Link: https://docs.google.com/spreadsheets/d/' + SPREADSHEET_ID + '/edit\n';

  const htmlBody =
    '<div style="font-family: Georgia, serif; background:#12080A; color:#F5E6D3; padding:28px; border-radius:12px; max-width:560px; border:1px solid #8A6B32;">' +
      '<h2 style="color:#E5C687; margin-top:0;">The Rose Knight · Nightly Report</h2>' +
      '<p style="color:#CBB9A4; font-size:14px;">Date: <strong>' + todayKey + '</strong> (' + TIMEZONE + ')</p>' +
      '<hr style="border:none; border-top:1px solid rgba(197,160,89,0.25); margin:18px 0;" />' +
      '<table style="width:100%; border-collapse:collapse; font-size:16px;">' +
        '<tr><td style="padding:10px 0; color:#D8C6B0;">Total visitors today</td><td style="padding:10px 0; text-align:right; font-weight:bold; color:#F5E6D3;">' + totalVisitorsToday + '</td></tr>' +
        '<tr><td style="padding:10px 0; color:#D8C6B0;">Total users who finished reading the letter today</td><td style="padding:10px 0; text-align:right; font-weight:bold; color:#F5E6D3;">' + totalCompletedToday + '</td></tr>' +
        '<tr><td style="padding:10px 0; color:#D8C6B0;">Total contacts registered today</td><td style="padding:10px 0; text-align:right; font-weight:bold; color:#C5A059;">' + totalLeadsToday + '</td></tr>' +
      '</table>' +
      '<p style="margin-top:22px; font-size:13px;"><a href="https://docs.google.com/spreadsheets/d/' + SPREADSHEET_ID + '/edit" style="color:#E5C687;">Open Google Sheet →</a></p>' +
    '</div>';

  MailApp.sendEmail({
    to: REPORT_EMAIL,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
  });
}

/**
 * Run this function ONCE in the Apps Script editor to initialize sheets
 * and schedule the daily 11:59 PM trigger.
 */
function setupSheetsAndTrigger() {
  ensureSheets_();

  // Remove existing nightly report triggers to avoid duplicates
  const triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'sendNightlyReport') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  // Schedule daily at 11:59 PM (Apps Script runs within +/- 15 min window around 23:00-23:59)
  ScriptApp.newTrigger('sendNightlyReport')
    .timeBased()
    .everyDays(1)
    .atHour(23)
    .nearMinute(59)
    .create();
}

function escapeTelegramMd_(str) {
  return String(str || '').replace(/([_*`[\]])/g, '\\$1');
}

function sendLeadToTelegram_(leadData) {
  try {
    var props = PropertiesService.getScriptProperties();
    var botToken = (props.getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
    var chatId = (props.getProperty('TELEGRAM_CHAT_ID') || '').trim();
    if (!botToken || !chatId) return false;

    var msg =
      '🌹 *لید جدید در شوالیه رز* 🌹\n\n' +
      '👤 *نام:* ' + escapeTelegramMd_(leadData.name || 'ثبت نشده') + '\n' +
      '📞 *شماره تماس:* `' + String(leadData.phone || 'ثبت نشده').replace(/`/g, '') + '`\n' +
      '🎂 *تاریخ تولد:* ' + escapeTelegramMd_(leadData.birthDate || 'ثبت نشده') + '\n' +
      '⏰ *زمان ثبت:* ' + escapeTelegramMd_(leadData.timestamp || getFormattedTimestamp_(new Date()));

    var url = 'https://api.telegram.org/bot' + encodeURIComponent(botToken) + '/sendMessage';
    UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: chatId,
        text: msg,
        parse_mode: 'Markdown',
      }),
      muteHttpExceptions: true,
    });
    return true;
  } catch (err) {
    return false;
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
