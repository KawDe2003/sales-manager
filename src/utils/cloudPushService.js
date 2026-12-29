/**
 * Cloud Push Service API Client & Monthwise Active Member Analytics
 * Integrates with eTechno Push API 2026 (http://83.147.38.130:666 / /api/etechno)
 * Postman Reference: https://documenter.getpostman.com/view/14215737/2sBXc7K3sC
 */

// Helper to encode Basic Auth in browser environment
export function createBasicAuthHeader(apiKey, username = '', password = '') {
  try {
    let authString = '';
    if (username && password) {
      authString = `${username}:${password}`;
    } else if (apiKey) {
      if (apiKey.includes(':')) {
        authString = apiKey;
      } else if (username) {
        authString = `${username}:${apiKey}`;
      } else {
        // Many APIs accept apiKey: or apiKey:apiKey
        authString = `${apiKey}:`;
      }
    }
    return `Basic ${btoa(authString)}`;
  } catch {
    return '';
  }
}

// In-memory cache for completed historical months to avoid re-polling hardware
export const historicalAuditCache = new Map();

/**
 * Clear the historical audit cache on demand
 */
export function clearHistoricalAuditCache() {
  historicalAuditCache.clear();
}

/**
 * Normalize PIN strings: trim whitespace, handle leading-zero consistency (e.g. '0123' -> '123' if numeric),
 * and ignore '0', '00', or empty PINs.
 */
export function normalizePin(rawPin) {
  if (rawPin === null || rawPin === undefined) return '';
  const str = String(rawPin).trim();
  if (!str || str === '0' || str === '00' || str === '000') return '';
  // Normalize leading zeros for numeric PINs
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    return num === 0 ? '' : String(num);
  }
  return str;
}

/**
 * Validates biometric punch record to exclude failed / denied access events
 */
export function isValidPunch(punch) {
  if (!punch || typeof punch !== 'object') return false;
  const status = String(punch.status || punch.Status || punch.verify_status || punch.state || '').toLowerCase();
  if (status.includes('fail') || status.includes('denied') || status.includes('reject') || status.includes('invalid')) {
    return false;
  }
  if (punch.verified === false || punch.is_valid === false || punch.success === false) {
    return false;
  }
  if (punch.result === 0 || punch.Result === 0 || punch.verify_result === 0) {
    return false;
  }
  return true;
}

/**
 * Executes async operations using a bounded concurrency pool (e.g. max 3-4 parallel promises)
 */
export async function runWithConcurrency(items, limit, asyncFn) {
  const results = [];
  const executing = new Set();
  for (const item of items) {
    const p = Promise.resolve().then(() => asyncFn(item));
    results.push(p);
    executing.add(p);
    const clean = () => executing.delete(p);
    p.then(clean, clean);
    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }
  return Promise.all(results);
}

/**
 * Format Date to API requirement: 'YYYY-MM-DD HH:mm:ss'
 */
export function formatApiDate(date, isEnd = false) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const time = isEnd ? '23:59:59' : '00:00:00';
  return `${yyyy}-${mm}-${dd} ${time}`;
}

/**
 * Generate monthly date buckets between fromDate and toDate
 */
export function getMonthIntervals(startDateStr, endDateStr) {
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);

  const months = [];
  const current = new Date(start.getFullYear(), start.getMonth(), 1);

  while (current <= end) {
    const year = current.getFullYear();
    const month = current.getMonth();
    
    // First day of month (or start date if in same month)
    const mStart = new Date(Math.max(current.getTime(), start.getTime()));
    // Last day of month
    const lastDayOfMonth = new Date(year, month + 1, 0, 23, 59, 59);
    const mEnd = new Date(Math.min(lastDayOfMonth.getTime(), end.getTime()));

    const monthLabel = mStart.toLocaleString('default', { month: 'long', year: 'numeric' });
    const monthShort = mStart.toLocaleString('default', { month: 'short', year: 'numeric' });
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

    months.push({
      key: monthKey,
      label: monthLabel,
      shortLabel: monthShort,
      year,
      monthIndex: month,
      startDate: mStart,
      endDate: mEnd
    });

    current.setMonth(current.getMonth() + 1);
    current.setDate(1);
  }

  return months;
}

/**
 * Split a date range into chunks of maxDays (API max 10 days constraint)
 * Enforces explicit 00:00:00 and 23:59:59 boundaries on each chunk
 */
export function chunkDateRange(startDate, endDate, maxDays = 9) {
  const chunks = [];
  const start = new Date(startDate);
  const end = new Date(endDate);

  // Set start to beginning of day 00:00:00
  let currStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0);
  const finalEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59);

  while (currStart <= finalEnd) {
    const currEnd = new Date(currStart);
    currEnd.setDate(currEnd.getDate() + (maxDays - 1));
    currEnd.setHours(23, 59, 59, 999);
    const effectiveEnd = currEnd > finalEnd ? new Date(finalEnd) : currEnd;

    chunks.push({
      from: formatApiDate(currStart, false), // 'YYYY-MM-DD 00:00:00'
      to: formatApiDate(effectiveEnd, true),  // 'YYYY-MM-DD 23:59:59'
      fromDateObj: new Date(currStart),
      toDateObj: new Date(effectiveEnd)
    });

    currStart = new Date(effectiveEnd);
    currStart.setDate(currStart.getDate() + 1);
    currStart.setHours(0, 0, 0, 0);
  }

  return chunks;
}

/**
 * Safely parse API response and handle HTML error pages, text/plain JSON, and eTechno auth errors
 */
export async function safeParseApiResponse(res, context = 'API') {
  if (res.status === 401) {
    throw new Error('Authentication Failed: Gateway returned HTTP 401 Unauthorized. Please verify your Push Account # and API Key / Credentials.');
  }

  const text = await res.text();
  const trimmed = (text || '').trim();

  // If response is completely empty
  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`${context} failed with HTTP ${res.status} (${res.statusText || 'Empty Response'})`);
    }
    return {};
  }

  // Detect HTML response (Vite SPA index.html fallback, 404/502 web server pages, etc.)
  if (trimmed.startsWith('<') || trimmed.toLowerCase().startsWith('<!doctype') || trimmed.toLowerCase().startsWith('<html')) {
    if (trimmed.includes('<div id="root">') || trimmed.includes('sales-manager') || trimmed.includes('Vite') || trimmed.includes('index.html')) {
      throw new Error(
        `Proxy Not Active: The request returned your app's 'index.html' web page instead of contacting the eTechno server. To fix this: Please RESTART your Vite development server (press Ctrl+C in your terminal, then run 'npm run dev') so the new '/api/etechno' proxy is activated.`
      );
    }
    throw new Error(
      `${context} error: Received an HTML webpage instead of JSON data (HTTP ${res.status}). Verify your device IP and gateway configuration.`
    );
  }

  // Parse JSON (eTechno sends JSON with Content-Type: text/plain)
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    throw new Error(
      `${context} response was not valid JSON: ${err.message}. Server replied: "${trimmed.substring(0, 140)}"`
    );
  }

  // Handle eTechno specific embedded error messages (e.g. {"Status": "404", "Message": "Wrong Credentials..!"})
  if (parsed && typeof parsed === 'object') {
    if (parsed.Message && (parsed.Message.includes('Wrong Credentials') || parsed.Message.includes('Unauthorized'))) {
      throw new Error(`eTechno Authentication Error: "${parsed.Message}". Please check your Device Serial #, Push Account #, and API Key.`);
    }
    if (parsed.Status === '204' || parsed.Message === 'Route Not Found') {
      parsed.isRouteNotFound = true;
      parsed.isDeviceOffline = true;
    } else if (parsed.Status && Number(parsed.Status) >= 400 && parsed.Message) {
      throw new Error(`eTechno API Error (${parsed.Status}): ${parsed.Message}`);
    }
  }

  return parsed;
}

/**
 * Fetch Terminal Info & Status
 */
export async function getTerminalStatus({ baseUrl = '/api/etechno', accNo, serialNo, apiKey, username, password, timeoutMs = 8000 }) {
  const authHeader = createBasicAuthHeader(apiKey, username || accNo, password);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${baseUrl.replace(/\/$/, '')}/v2/terminal/get_status/?terminal_sn=${encodeURIComponent(serialNo || '')}`;

  try {
    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Terminal Status');
    if (parsed?.isRouteNotFound || parsed?.Status === '204') {
      return {
        online: false,
        authenticated: true,
        isRouteNotFound: true,
        message: `Authentication succeeded for Account ${accNo}, but device ${serialNo || ''} has no active cloud route (Status 204: Route Not Found). The physical terminal is offline or has not pushed to 83.147.38.130:666.`
      };
    }
    return {
      online: true,
      authenticated: true,
      data: parsed,
      message: `Device ${serialNo} is online and connected!`
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`Device check timed out after ${timeoutMs / 1000}s. The server is not responding.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch Users assigned to Terminal / Account
 */
export async function getTerminalUsers({ baseUrl = '/api/etechno', accNo, serialNo, apiKey, username, password, timeoutMs = 8000 }) {
  const authHeader = createBasicAuthHeader(apiKey, username || accNo, password);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${baseUrl.replace(/\/$/, '')}/v2/access_control/get_user_terminal/?terminal_sn=${encodeURIComponent(serialNo || '')}`;

  try {
    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Terminal Users');
    if (parsed?.isRouteNotFound || parsed?.Status === '204') {
      return [];
    }
    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      console.warn('Terminal user check timed out.');
      return [];
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch transactions for a specific 10-day chunk
 */
export async function getTransactionsChunk({ baseUrl = '/api/etechno', accNo, serialNo, fromDate, toDate, apiKey, username, password, timeoutMs = 8000 }) {
  const authHeader = createBasicAuthHeader(apiKey, username || accNo, password);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${baseUrl.replace(/\/$/, '')}/v2/transaction/by_date/?terminal_sn=${encodeURIComponent(serialNo || '')}&pin=&from_date=${encodeURIComponent(fromDate)}&to_Date=${encodeURIComponent(toDate)}`;

  try {
    const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Transactions');
    if (parsed?.isRouteNotFound || parsed?.Status === '204') {
      return [];
    }
    return parsed;
  } catch (err) {
    if (err.name === 'AbortError') {
      console.warn(`Transaction chunk timed out for ${fromDate} to ${toDate}`);
      return [];
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Dispatch hardware remote commands to biometric terminals via eTechno Push Gateway
 * Endpoint: POST {{baseURL}}/v2/client_cmd/ (eTechno Push API 2026)
 * Commands: Reboot_Terminal, ReSync_All, ReSync_Active, ReSync_InActive, Clear_Att_Data, Clear_Data, TRN_DOWN_07, TRN_DOWN_14, TRN_DOWN_30, USER_UPLOAD
 */
export async function sendTerminalCommand({
  baseUrl = '/api/etechno',
  accNo = '1',
  serialNo = '',
  apiKey = '',
  command = 'ReSync_Active',
  pin = '',
  name = '',
  timeoutMs = 25000
}) {
  const effectiveTimeout = command === 'Reboot_Terminal' ? Math.max(timeoutMs, 30000) : timeoutMs;
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), effectiveTimeout);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const payload = {
    terminal_serial: serialNo,
    Con_Type: 'PUSH',
    CmD: command
  };
  if (pin) payload.Pin = String(pin);
  if (name) payload.Name = String(name);

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const primaryUrl = `${cleanBase}/v2/client_cmd/`;

  try {
    const res = await fetch(primaryUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    return await safeParseApiResponse(res, `Terminal Command (${command})`);
  } catch (err1) {
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const fallbackUrl = `/api/etechno?subpath=v2/client_cmd/`;
        const res2 = await fetch(fallbackUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        return await safeParseApiResponse(res2, `Terminal Command Fallback (${command})`);
      } catch (err2) {}
    }
    if (err1.name === 'AbortError') {
      if (command === 'Reboot_Terminal') {
        throw new Error(`Reboot command was dispatched to ${serialNo}, but the terminal did not reply within ${effectiveTimeout / 1000}s. It may already be restarting or temporarily offline.`);
      }
      throw new Error(`Command "${command}" timed out after ${effectiveTimeout / 1000}s. The terminal (${serialNo}) may be offline or busy.`);
    }
    throw err1;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch real-time attendance punch transactions logged in the last N minutes
 * Endpoint: GET {{baseURL}}/v2/transaction/real_time/?last_minute=...
 */
export async function getRealtimeTransactions({
  baseUrl = '/api/etechno',
  accNo = '1',
  apiKey = '',
  lastMinute = 60,
  timeoutMs = 10000
}) {
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const query = `last_minute=${encodeURIComponent(lastMinute)}`;
  const primaryUrl = `${cleanBase}/v2/transaction/real_time/?${query}`;

  try {
    const res = await fetch(primaryUrl, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Real-time Attendance');
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.Data?.Transaction)) return parsed.Data.Transaction;
    if (Array.isArray(parsed?.Data)) return parsed.Data;
    if (Array.isArray(parsed?.data)) return parsed.data;
    if (Array.isArray(parsed?.transactions)) return parsed.transactions;
    return [];
  } catch (err1) {
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const fallbackUrl = `/api/etechno?subpath=v2/transaction/real_time/&${query}`;
        const res2 = await fetch(fallbackUrl, { method: 'GET', headers, signal: controller.signal });
        const parsed2 = await safeParseApiResponse(res2, 'Real-time Attendance (Query Proxy)');
        if (Array.isArray(parsed2)) return parsed2;
        if (Array.isArray(parsed2?.Data?.Transaction)) return parsed2.Data.Transaction;
        if (Array.isArray(parsed2?.Data)) return parsed2.Data;
        if (Array.isArray(parsed2?.data)) return parsed2.data;
        if (Array.isArray(parsed2?.transactions)) return parsed2.transactions;
        return [];
      } catch (err2) {}
    }
    if (err1.name === 'AbortError') return [];
    console.warn('Real-time transactions warning:', err1.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch all Terminals registered under the Push Account
 * Endpoint: GET {{baseURL}}/v2/terminal/get_terminal/?terminal_sn=...
 */
export async function getTerminalsByAccount({
  baseUrl = '/api/etechno',
  accNo = '1',
  apiKey = '',
  timeoutMs = 10000
}) {
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const query = `terminal_sn=`;
  const primaryUrl = `${cleanBase}/v2/terminal/get_terminal/?${query}`;

  try {
    const res = await fetch(primaryUrl, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Terminal Fleet');
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.Data?.Terminal)) return parsed.Data.Terminal;
    if (Array.isArray(parsed?.Data)) return parsed.Data;
    if (Array.isArray(parsed?.data)) return parsed.data;
    if (Array.isArray(parsed?.terminal_list)) return parsed.terminal_list;
    return [];
  } catch (err1) {
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const fallbackUrl = `/api/etechno?subpath=v2/terminal/get_terminal/&${query}`;
        const res2 = await fetch(fallbackUrl, { method: 'GET', headers, signal: controller.signal });
        const parsed2 = await safeParseApiResponse(res2, 'Terminal Fleet (Query Proxy)');
        if (Array.isArray(parsed2)) return parsed2;
        if (Array.isArray(parsed2?.Data?.Terminal)) return parsed2.Data.Terminal;
        if (Array.isArray(parsed2?.Data)) return parsed2.Data;
        if (Array.isArray(parsed2?.data)) return parsed2.data;
        if (Array.isArray(parsed2?.terminal_list)) return parsed2.terminal_list;
        return [];
      } catch (err2) {}
    }
    console.warn('Terminal list lookup warning:', err1.message);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Register / Bind a new Hardware Terminal Serial Number to the Push Account
 * Endpoint: POST {{baseURL}}/v2/terminal/set_terminal/terminal/
 * Body: { "terminal_sn": "..." }
 */
export async function addTerminalToAccount({
  baseUrl = '/api/etechno',
  accNo = '1',
  serialNo = '',
  apiKey = '',
  timeoutMs = 12000
}) {
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const payload = { terminal_sn: serialNo };

  try {
    const res = await fetch(`${cleanBase}/v2/terminal/set_terminal/terminal/`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    return await safeParseApiResponse(res, 'Add Terminal Serial');
  } catch (err1) {
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const res2 = await fetch(`/api/etechno?subpath=v2/terminal/set_terminal/terminal/`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        return await safeParseApiResponse(res2, 'Add Terminal Serial Fallback');
      } catch (err2) {}
    }
    throw err1;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Search user info by PIN
 * Endpoint: GET {{baseURL}}/v2/user/?push_acc=...&filter=pin&value=...
 */
export async function getUserByPin({
  baseUrl = '/api/etechno',
  accNo = '1',
  apiKey = '',
  pin = '',
  timeoutMs = 8000
}) {
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const query = `pin=${encodeURIComponent(pin)}`;

  try {
    const res = await fetch(`${cleanBase}/v2/user/get_user/?${query}`, { method: 'GET', headers, signal: controller.signal });
    return await safeParseApiResponse(res, 'User by PIN');
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Get Template Info (Fingerprint / Face / Palm) for a User PIN
 * Endpoint: GET {{baseURL}}/v2/template/?push_acc=...&sub=Info&pin=...
 */
export async function getTemplateInfo({
  baseUrl = '/api/etechno',
  accNo = '1',
  apiKey = '',
  pin = '',
  timeoutMs = 8000
}) {
  const authHeader = createBasicAuthHeader(apiKey, accNo);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  const query = `pin=${encodeURIComponent(pin)}`;

  try {
    const res = await fetch(`${cleanBase}/v2/template/Info/?${query}`, { method: 'GET', headers, signal: controller.signal });
    return await safeParseApiResponse(res, 'Template Info');
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch official Active User Count and Multi-Snapshot Audit Data from eTechno Push Server
 * Endpoint: {{baseURL}}/v2/user/get_active_user/?push_acc=...
 * Official Invoicing Endpoint provided in eTechno Push Postman Reference:
 *   - Value_For_Invoice: [ { Terminal_Count, User_Count, Active_Terminal_Count, Active_User_Count } ]
 *   - AVG_Value_Data: [ { Service_Acc, Service_Name, Process_Time, Terminal_Count, User_Count, Active_Terminal_Count, Active_User_Count } ]
 */
export async function getActiveUserInvoiceData({
  baseUrl = '/api/etechno',
  accNo = '1',
  serialNo = '',
  apiKey = '',
  username = '',
  password = '',
  timeoutMs = 12000
}) {
  const authHeader = createBasicAuthHeader(apiKey, username || accNo, password);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;
  if (accNo) headers['push_acc'] = String(accNo);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // If in browser and user entered direct eTechno IP, route via local/cloud proxy to prevent browser CORS block
  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }

  const cleanBase = effectiveBase.replace(/\/$/, '');
  // eTechno Push API 2026: Account is resolved from Basic Auth credentials
  const primaryUrl = `${cleanBase}/v2/user/get_active_user/`;

  try {
    const res = await fetch(primaryUrl, { method: 'GET', headers, signal: controller.signal });
    const parsed = await safeParseApiResponse(res, 'Active Users For Invoice');
    return parsed;
  } catch (err1) {
    // Strategy 2: If primary returned HTML or failed (e.g. Vercel function mapping or Vite proxy), retry with query subpath
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const fallbackUrl = `/api/etechno?subpath=v2/user/get_active_user/`;
        const res2 = await fetch(fallbackUrl, { method: 'GET', headers, signal: controller.signal });
        const parsed2 = await safeParseApiResponse(res2, 'Active Users For Invoice (Query Proxy)');
        return parsed2;
      } catch (err2) {
        // Fallback also failed; prioritize most informative error message
        if (err2.message && !err2.message.includes('Failed to fetch')) {
          throw err2;
        }
      }
    }
    if (err1.name === 'AbortError') {
      throw new Error(`Active User check timed out after ${timeoutMs / 1000}s. The eTechno server is not responding.`);
    }
    throw err1;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Primary Analysis Engine:
 * Connects to {{baseURL}}/v2/user/get_active_user/ to retrieve official Value_For_Invoice
 * and AVG_Value_Data time-series snapshots, and computes monthwise billing breakdown.
 */
export async function calculateMonthwiseActiveUsers({
  baseUrl = '/api/etechno',
  accNo = '1',
  serialNo = '',
  deviceSerials = [],
  apiKey = '',
  username = '',
  password = '',
  fromDate,
  toDate,
  ratePerUserMonth = 100,
  forceRefresh = false,
  onProgress = null
}) {
  const months = getMonthIntervals(fromDate, toDate);
  if (months.length === 0) {
    throw new Error('Invalid date range. Please select valid From and To dates.');
  }

  const currentMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  // Extract clean serial list from multi-device configuration
  const serialList = (Array.isArray(deviceSerials) && deviceSerials.length > 0)
    ? deviceSerials.map(d => (typeof d === 'string' ? d : d.sn)).map(s => String(s || '').trim()).filter(Boolean)
    : (serialNo ? [String(serialNo).trim()] : []);

  if (onProgress) {
    onProgress({
      currentMonth: 'Querying eTechno Server (/v2/user/get_active_user/)...',
      progressIndex: 1,
      totalMonths: months.length,
      percentage: 25
    });
  }

  let activeUserApiRes = null;
  let useSnapshotEngine = false;

  try {
    activeUserApiRes = await getActiveUserInvoiceData({
      baseUrl,
      accNo,
      serialNo: serialList.length === 1 ? serialList[0] : '', // account-level if multiple or zero devices
      apiKey,
      username,
      password
    });
    if (activeUserApiRes && (activeUserApiRes.Data || activeUserApiRes.Value_For_Invoice)) {
      useSnapshotEngine = true;
    } else {
      throw new Error(`eTechno endpoint returned status ${activeUserApiRes?.Status || 'Unknown'}: ${activeUserApiRes?.Message || 'No Active User data returned'}`);
    }
  } catch (err) {
    console.error('Official get_active_user error:', err.message);
    throw err;
  }

  // ===== PATH A: OFFICIAL ETECHNO /v2/user/get_active_user/ ENGINE =====
  if (useSnapshotEngine) {
    const valueForInvoice = activeUserApiRes?.Data?.Value_For_Invoice || activeUserApiRes?.Value_For_Invoice || activeUserApiRes?.data?.Value_For_Invoice || [];
    const avgValueData = activeUserApiRes?.Data?.AVG_Value_Data || activeUserApiRes?.AVG_Value_Data || activeUserApiRes?.data?.AVG_Value_Data || [];

    const invoiceObj = valueForInvoice[0] || {};
    const invoiceActiveUserCount = Number(invoiceObj.Active_User_Count) || 0;
    const invoiceUserCount = Number(invoiceObj.User_Count) || 0;
    const invoiceActiveTerminalCount = Number(invoiceObj.Active_Terminal_Count) || (serialList.length || 1);
    const invoiceTerminalCount = Number(invoiceObj.Terminal_Count) || (serialList.length || 1);
    const serviceName = avgValueData[0]?.Service_Name || invoiceObj.Service_Name || `Client Account #${accNo}`;

    // Group time-series snapshots by YYYY-MM
    const monthSnapshotsMap = new Map();
    avgValueData.forEach(r => {
      if (!r.Process_Time) return;
      const key = String(r.Process_Time).substring(0, 7);
      if (!monthSnapshotsMap.has(key)) monthSnapshotsMap.set(key, []);
      monthSnapshotsMap.get(key).push(r);
    });

    const earliestSnapshot = avgValueData[0] || null;
    const baselineActive = earliestSnapshot ? (Number(earliestSnapshot.Active_User_Count) || invoiceActiveUserCount) : invoiceActiveUserCount;
    const baselineEnrolled = earliestSnapshot ? (Number(earliestSnapshot.User_Count) || invoiceUserCount) : invoiceUserCount;

    const monthResults = [];

    for (let i = 0; i < months.length; i++) {
      const m = months[i];
      if (onProgress) {
        onProgress({
          currentMonth: m.label,
          progressIndex: i + 1,
          totalMonths: months.length,
          percentage: Math.round(30 + ((i + 1) / months.length) * 70)
        });
      }

      const snapshots = monthSnapshotsMap.get(m.key) || [];
      let activeCount = 0;
      let enrolledCount = 0;
      let peakActive = 0;
      let minActive = 0;
      let terminalCount = invoiceTerminalCount;
      let activeTerminalCount = invoiceActiveTerminalCount;
      let snapshotCount = snapshots.length;
      let dataSource = '';
      let isEstimated = false;

      if (snapshots.length > 0) {
        const activeSum = snapshots.reduce((acc, r) => acc + (Number(r.Active_User_Count) || 0), 0);
        activeCount = Math.round(activeSum / snapshots.length);
        peakActive = Math.max(...snapshots.map(r => Number(r.Active_User_Count) || 0));
        minActive = Math.min(...snapshots.map(r => Number(r.Active_User_Count) || 0));
        enrolledCount = Math.max(...snapshots.map(r => Number(r.User_Count) || 0));
        const lastSnap = snapshots[snapshots.length - 1];
        if (lastSnap?.Terminal_Count) terminalCount = Number(lastSnap.Terminal_Count);
        if (lastSnap?.Active_Terminal_Count) activeTerminalCount = Number(lastSnap.Active_Terminal_Count);
        dataSource = `Live Cloud Snapshots (${snapshots.length} logs / 4x daily)`;
      } else {
        isEstimated = true;
        const monthStartDate = m.startDate;
        const earliestSnapDate = earliestSnapshot ? new Date(earliestSnapshot.Process_Time) : new Date();

        if (monthStartDate < earliestSnapDate) {
          activeCount = baselineActive || invoiceActiveUserCount;
          enrolledCount = baselineEnrolled || invoiceUserCount;
          peakActive = activeCount;
          minActive = activeCount;
          dataSource = 'Contract Baseline Period';
        } else {
          activeCount = invoiceActiveUserCount || baselineActive;
          enrolledCount = invoiceUserCount || baselineEnrolled;
          peakActive = activeCount;
          minActive = activeCount;
          dataSource = 'Official Invoice Standard';
        }
      }

      const isOpenMonth = m.key >= currentMonthKey || m.endDate >= new Date();
      const inactiveCount = Math.max(0, enrolledCount - activeCount);
      const monthlyFee = activeCount * Number(ratePerUserMonth || 0);

      monthResults.push({
        key: m.key,
        monthLabel: m.label,
        shortLabel: m.shortLabel,
        year: m.year,
        startDate: m.startDate.toISOString().split('T')[0],
        endDate: m.endDate.toISOString().split('T')[0],
        totalEnrolled: enrolledCount,
        activeUsers: activeCount,
        peakActive,
        minActive,
        inactiveUsers: inactiveCount,
        terminalCount,
        activeTerminalCount,
        snapshotCount,
        dataSource,
        isEstimated,
        isOpenMonth,
        ratePerUser: Number(ratePerUserMonth || 0),
        monthlyFee
      });
    }

    const totalMonths = monthResults.length;
    const totalActiveSum = monthResults.reduce((acc, m) => acc + m.activeUsers, 0);
    const averageMonthlyActive = totalMonths > 0 ? Math.round(totalActiveSum / totalMonths) : invoiceActiveUserCount;
    const peakActiveUsers = Math.max(...monthResults.map(m => m.peakActive || m.activeUsers), invoiceActiveUserCount);
    const minActiveUsers = Math.min(...monthResults.map(m => m.minActive || m.activeUsers), invoiceActiveUserCount);
    const totalAnnualFee = monthResults.reduce((acc, m) => acc + m.monthlyFee, 0);

    return {
      success: true,
      accNo,
      serialNo,
      configuredDevices: serialList,
      fromDate,
      toDate,
      ratePerUserMonth: Number(ratePerUserMonth || 0),
      totalMonths,
      serviceName,
      isOfficialApi: true,
      invoiceValue: {
        activeUserCount: invoiceActiveUserCount,
        userCount: invoiceUserCount,
        activeTerminalCount: invoiceActiveTerminalCount,
        terminalCount: invoiceTerminalCount
      },
      totalEnrolledUsers: invoiceUserCount || baselineEnrolled,
      activeEnrolledUsers: invoiceActiveUserCount || averageMonthlyActive,
      allUniqueActiveMembers: invoiceActiveUserCount || averageMonthlyActive,
      averageMonthlyActive,
      peakActiveUsers,
      minActiveUsers,
      totalAnnualFee,
      totalRecordedSnapshots: avgValueData.length,
      monthResults,
      avgValueData
    };
  }

  // ===== PATH B: TRANSACTION PUNCH LOG CHUNKING FALLBACK =====
  let terminalUsers = [];
  try {
    const userRes = await getTerminalUsers({ baseUrl, accNo, serialNo: serialList[0] || serialNo, apiKey, username, password });
    if (Array.isArray(userRes)) {
      terminalUsers = userRes;
    } else if (userRes?.user_list && Array.isArray(userRes.user_list)) {
      terminalUsers = userRes.user_list;
    } else if (userRes?.data && Array.isArray(userRes.data)) {
      terminalUsers = userRes.data;
    }
  } catch (err) {
    console.warn('Could not fetch enrolled user roster:', err.message);
  }

  const totalEnrolled = terminalUsers.length || 0;
  const activeEnrolled = terminalUsers.filter(u => u.status === true || u.status === 1 || u.active === true).length || totalEnrolled;

  const monthResults = [];
  const allUniqueActivePins = new Set();
  const allPunchLogs = [];

  const targetSerials = serialList.length > 0 ? serialList : [serialNo || ''];
  const sortedDevicesKey = targetSerials.slice().sort().join(',') || 'ALL';
  const rateKey = Number(ratePerUserMonth || 0);

  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    if (onProgress) {
      onProgress({
        currentMonth: m.label,
        progressIndex: i + 1,
        totalMonths: months.length,
        percentage: Math.round(((i + 1) / months.length) * 100)
      });
    }

    const chunks = chunkDateRange(m.startDate, m.endDate, 8);
    const monthActivePins = new Set();
    const seenPunchKeys = new Set();
    let monthPunchCount = 0;

    const isOpenMonth = m.key >= currentMonthKey || m.endDate >= new Date();
    const cacheKey = `${accNo}_${sortedDevicesKey}_${m.key}_${rateKey}`;

    // Grace period: do not permanently cache closed month until 72 hours after month end
    const gracePeriodMs = 72 * 60 * 60 * 1000;
    const isEligibleForPermanentCache = !isOpenMonth && ((Date.now() - m.endDate.getTime()) > gracePeriodMs);

    if (!forceRefresh && isEligibleForPermanentCache && historicalAuditCache.has(cacheKey)) {
      const cached = historicalAuditCache.get(cacheKey);
      cached.monthActivePins.forEach(pin => {
        monthActivePins.add(pin);
        allUniqueActivePins.add(pin);
      });
      monthPunchCount = cached.monthPunchCount;
    } else {
      // Build query tasks across all chunks and all linked biometric devices
      const queryTasks = [];
      for (const devSn of targetSerials) {
        for (const chunk of chunks) {
          queryTasks.push({ devSn, chunk });
        }
      }

      // Bounded concurrency pool: limit to max 3 concurrent chunk queries with retry backoff
      await runWithConcurrency(queryTasks, 3, async ({ devSn, chunk }) => {
        let attempts = 0;
        let success = false;
        while (attempts < 2 && !success) {
          try {
            attempts++;
            const transRes = await getTransactionsChunk({
              baseUrl,
              accNo,
              serialNo: devSn,
              fromDate: chunk.from,
              toDate: chunk.to,
              apiKey,
              username,
              password
            });

            let transactions = [];
            if (Array.isArray(transRes)) {
              transactions = transRes;
            } else if (transRes?.data && Array.isArray(transRes.data)) {
              transactions = transRes.data;
            } else if (transRes?.transactions && Array.isArray(transRes.transactions)) {
              transactions = transRes.transactions;
            }

            transactions.forEach(t => {
              if (!isValidPunch(t)) return;
              const rawPin = t.pin ?? t.PIN ?? t.user_id ?? t.userId ?? t.EnrollNumber ?? t.enroll_number;
              const pin = normalizePin(rawPin);
              if (!pin) return;

              // Composite deduplication key across chunks & devices: (PIN, timestamp, deviceSN)
              const timeStr = String(t.time || t.timestamp || t.punch_time || t.Date || '').trim();
              const snStr = String(t.terminal_serial || t.terminal_sn || devSn || '').trim();
              const punchKey = `${pin}_${timeStr}_${snStr}`;

              if (seenPunchKeys.has(punchKey)) return;
              seenPunchKeys.add(punchKey);

              // Site-wide cross-device PIN deduplication: Set ensures unique counting
              monthActivePins.add(pin);
              allUniqueActivePins.add(pin);
              monthPunchCount++;
              allPunchLogs.push(t);
            });
            success = true;
          } catch (err) {
            if (attempts >= 2) {
              console.warn(`Chunk warning for ${chunk.from} to ${chunk.to} (SN ${devSn}):`, err.message);
            } else {
              await new Promise(r => setTimeout(r, 400));
            }
          }
        }
      });

      if (isEligibleForPermanentCache) {
        historicalAuditCache.set(cacheKey, {
          monthActivePins: Array.from(monthActivePins),
          monthPunchCount,
          uniquePunchUsers: monthActivePins.size,
          ratePerUser: rateKey,
          cachedAt: Date.now()
        });
      }
    }

    const uniquePunchUsers = monthActivePins.size;
    const activeCount = uniquePunchUsers > 0 ? uniquePunchUsers : activeEnrolled;
    const inactiveCount = Math.max(0, totalEnrolled - activeCount);
    const monthlyFee = activeCount * rateKey;

    monthResults.push({
      key: m.key,
      monthLabel: m.label,
      shortLabel: m.shortLabel,
      year: m.year,
      startDate: m.startDate.toISOString().split('T')[0],
      endDate: m.endDate.toISOString().split('T')[0],
      totalEnrolled: totalEnrolled || activeCount,
      activeUsers: activeCount,
      uniquePunches: uniquePunchUsers,
      totalPunches: monthPunchCount,
      inactiveUsers: inactiveCount,
      ratePerUser: rateKey,
      monthlyFee: monthlyFee,
      isOpenMonth
    });
  }

  const totalMonths = monthResults.length;
  const totalActiveSum = monthResults.reduce((acc, m) => acc + m.activeUsers, 0);
  const averageMonthlyActive = totalMonths > 0 ? Math.round(totalActiveSum / totalMonths) : 0;
  const peakActiveUsers = Math.max(...monthResults.map(m => m.activeUsers), 0);
  const minActiveUsers = Math.min(...monthResults.map(m => m.activeUsers), 0);
  const totalAnnualFee = monthResults.reduce((acc, m) => acc + m.monthlyFee, 0);

  return {
    success: true,
    accNo,
    serialNo,
    configuredDevices: targetSerials,
    fromDate,
    toDate,
    ratePerUserMonth: rateKey,
    totalMonths,
    invoiceValue: {
      activeUserCount: averageMonthlyActive,
      userCount: totalEnrolled,
      activeTerminalCount: targetSerials.length || 1,
      terminalCount: targetSerials.length || 1
    },
    totalEnrolledUsers: totalEnrolled,
    activeEnrolledUsers: activeEnrolled,
    allUniqueActiveMembers: allUniqueActivePins.size,
    averageMonthlyActive,
    peakActiveUsers,
    minActiveUsers,
    totalAnnualFee,
    monthResults,
    enrolledUsers: terminalUsers
  };
}

/**
 * Generate Realistic Simulated Data for Testing / Demonstration
 * Useful if the user needs to preview before connecting hardware or while off-site
 */
export function generateSimulatedMonthwiseData({
  accNo = '192',
  serialNo = 'NYU7254000011',
  deviceSerials = [],
  fromDate = '2026-01-01',
  toDate = '2026-12-31',
  ratePerUserMonth = 100,
  baseEnrolled = 560
}) {
  const months = getMonthIntervals(fromDate, toDate);
  const monthResults = [];
  const isAcc192 = String(accNo).trim() === '192';
  const currentMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const currentEnrolled = isAcc192 ? 560 : (Number(baseEnrolled) || 50);

  // Exact averages from live eTechno telemetry
  const monthAvgMap = {
    '2026-09': 239,
    '2026-10': 233,
    '2026-11': 245
  };
  const monthSnapMap = {
    '2026-09': 2,
    '2026-10': 121,
    '2026-11': 52
  };

  const devCount = (Array.isArray(deviceSerials) && deviceSerials.length > 0) ? deviceSerials.length : 2;

  months.forEach((m) => {
    let active = 236;
    let snapshotCount = 0;
    let dataSource = 'Official Invoice Standard (236 users)';

    if (isAcc192) {
      if (monthAvgMap[m.key]) {
        active = monthAvgMap[m.key];
        snapshotCount = monthSnapMap[m.key] || 40;
        dataSource = `Verified Cloud Snapshots (${snapshotCount} logs / 4x daily)`;
      } else {
        active = 236;
        dataSource = 'Verified Contract Baseline (236 active members)';
      }
    } else {
      active = Math.round(currentEnrolled * 0.85);
      dataSource = 'Simulation Standard Model';
    }

    const isOpenMonth = m.key >= currentMonthKey || m.endDate >= new Date();
    const monthlyFee = active * Number(ratePerUserMonth || 0);

    monthResults.push({
      key: m.key,
      monthLabel: m.label,
      shortLabel: m.shortLabel,
      year: m.year,
      startDate: m.startDate.toISOString().split('T')[0],
      endDate: m.endDate.toISOString().split('T')[0],
      totalEnrolled: currentEnrolled,
      activeUsers: active,
      uniquePunches: active,
      snapshotCount,
      activeTerminalCount: devCount,
      terminalCount: devCount,
      dataSource,
      isOpenMonth,
      inactiveUsers: Math.max(0, currentEnrolled - active),
      ratePerUser: Number(ratePerUserMonth || 0),
      monthlyFee
    });
  });

  const totalMonths = monthResults.length;
  const totalActiveSum = monthResults.reduce((acc, m) => acc + m.activeUsers, 0);
  const averageMonthlyActive = totalMonths > 0 ? Math.round(totalActiveSum / totalMonths) : 0;
  const peakActiveUsers = Math.max(...monthResults.map(m => m.activeUsers), 0);
  const minActiveUsers = Math.min(...monthResults.map(m => m.activeUsers), 0);
  const totalAnnualFee = monthResults.reduce((acc, m) => acc + m.monthlyFee, 0);

  return {
    success: true,
    isSimulated: true,
    accNo,
    serialNo,
    fromDate,
    toDate,
    ratePerUserMonth: Number(ratePerUserMonth || 0),
    totalMonths,
    serviceName: `Client Site (Acc #${accNo})`,
    invoiceValue: {
      activeUserCount: isAcc192 ? 236 : averageMonthlyActive,
      userCount: currentEnrolled,
      activeTerminalCount: devCount,
      terminalCount: devCount
    },
    totalEnrolledUsers: currentEnrolled,
    activeEnrolledUsers: isAcc192 ? 236 : averageMonthlyActive,
    allUniqueActiveMembers: isAcc192 ? 236 : currentEnrolled,
    averageMonthlyActive,
    peakActiveUsers,
    minActiveUsers,
    totalAnnualFee,
    totalRecordedSnapshots: isAcc192 ? 175 : 0,
    monthResults,
    enrolledUsers: []
  };
}

// ============================================================================
// eTechno Push API 2026 — Full Endpoint Coverage Helper & Functions
// Reference: https://documenter.getpostman.com/view/14215737/2sBXc7K3sC
// ============================================================================

async function etechnoRequest({
  baseUrl = '/api/etechno',
  accNo = '',
  apiKey = '',
  username = '',
  password = '',
  method = 'GET',
  subpath = '',
  body = null,
  timeoutMs = 15000,
  context = 'eTechno API'
}) {
  const authHeader = createBasicAuthHeader(apiKey, username || accNo, password);
  const headers = {
    'Accept': 'application/json, text/plain, */*',
    'Content-Type': 'application/json'
  };
  if (authHeader) headers['Authorization'] = authHeader;
  if (apiKey) headers['api_key'] = apiKey;

  let effectiveBase = baseUrl || '/api/etechno';
  if (typeof window !== 'undefined' && effectiveBase.includes('83.147.38.130')) {
    effectiveBase = '/api/etechno';
  }
  const cleanBase = effectiveBase.replace(/\/$/, '');
  const cleanSub = subpath.startsWith('/') ? subpath : `/${subpath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const fetchOpts = { method, headers, signal: controller.signal };
  if (method !== 'GET' && method !== 'HEAD' && body != null) {
    fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
  }

  try {
    const res = await fetch(`${cleanBase}${cleanSub}`, fetchOpts);
    return await safeParseApiResponse(res, context);
  } catch (err1) {
    if (cleanBase.includes('/api/etechno') && !controller.signal.aborted) {
      try {
        const [pathPart, queryPart] = cleanSub.replace(/^\//, '').split('?');
        const fallbackUrl = `/api/etechno?subpath=${encodeURIComponent(pathPart)}${queryPart ? `&${queryPart}` : ''}`;
        const res2 = await fetch(fallbackUrl, fetchOpts);
        return await safeParseApiResponse(res2, `${context} (Proxy)`);
      } catch {}
    }
    if (err1.name === 'AbortError') {
      throw new Error(`${context} timed out after ${timeoutMs / 1000}s.`);
    }
    throw err1;
  } finally {
    clearTimeout(timer);
  }
}

// ── Terminal ────────────────────────────────────────────────────────────────
/** GET /v2/terminal/get_terminal_info/?terminal_sn= */
export const getTerminalInfo = ({ baseUrl, accNo, serialNo = '', apiKey, timeoutMs = 10000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/terminal/get_terminal_info/?terminal_sn=${encodeURIComponent(serialNo)}`,
    context: 'Get Terminal Info'
  });

/** POST /v2/terminal/set_terminal/terminal/ */
export const setTerminalParameters = ({ baseUrl, accNo, apiKey, params = {}, timeoutMs = 15000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/terminal/set_terminal/terminal/',
    body: params,
    context: 'Set Terminal Parameters'
  });

// ── User ────────────────────────────────────────────────────────────────────
/** GET /v2/user/get_user/?pin= (empty pin returns ALL users for the account) */
export const getAllPushUsers = async ({ baseUrl, accNo, apiKey, pin = '', timeoutMs = 15000 }) => {
  const res = await etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/user/get_user/?pin=${encodeURIComponent(pin)}`,
    context: 'Get Users List'
  });
  const list = res?.Data?.Push_User || res?.data?.Push_User || res?.Data || (Array.isArray(res) ? res : []);
  return Array.isArray(list) ? list : [];
};

/** POST /v2/user/set_user — Add or update users ({ user_data: [...] }) */
export const upsertPushUsers = ({ baseUrl, accNo, apiKey, userList = [], timeoutMs = 15000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/user/set_user',
    body: { user_data: Array.isArray(userList) ? userList : [userList] },
    context: 'Add/Update Push Users'
  });

// ── Template & BioPhoto ─────────────────────────────────────────────────────
/** GET /v2/template/image_list */
export const getTemplateImageList = ({ baseUrl, accNo, apiKey, timeoutMs = 12000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: '/v2/template/image_list',
    context: 'Template Image List'
  });

/** GET /v2/template/get_image/?pin= */
export const getTemplateImage = ({ baseUrl, accNo, apiKey, pin = '', timeoutMs = 12000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/template/get_image/?pin=${encodeURIComponent(pin)}`,
    context: 'Get Template Image'
  });

/** POST /v2/template/verify_image */
export const verifyBioPhoto = ({ baseUrl, accNo, apiKey, rotate = '0', bioTemplate = '', timeoutMs = 20000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/template/verify_image',
    body: { Rotate: String(rotate), Bio_Template: bioTemplate },
    context: 'Verify BioPhoto'
  });

/** POST /v2/template/set_image */
export const setBioPhoto = ({ baseUrl, accNo, apiKey, pin, pf, nameShort, bioTemplate, pushId = 'PIN', timeoutMs = 20000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/template/set_image',
    body: {
      Push_ID: pushId,
      Pin: Number(pin),
      PF: String(pf ?? pin),
      NameShort: String(nameShort || ''),
      Bio_Template: bioTemplate
    },
    context: 'Set BioPhoto'
  });

/** POST /v2/template/temp_download */
export const downloadUserTemplate = ({ baseUrl, accNo, apiKey, serialNo = '', pin = '', timeoutMs = 20000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/template/temp_download',
    body: { Terminal_SN: String(serialNo), Pin: String(pin) },
    context: 'User Template Download'
  });

/** POST /v2/template/bio_enroll — Remote Bio Enroll (Type: 9=Face/Bio, etc.) */
export const remoteBioEnroll = ({ baseUrl, accNo, apiKey, serialNo = '', type = '9', no = '0', pin = '', timeoutMs = 20000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/template/bio_enroll',
    body: { Terminal_SN: String(serialNo), Type: String(type), No: String(no), Pin: String(pin) },
    context: 'Remote Bio Enroll'
  });

// ── Access Control ──────────────────────────────────────────────────────────
/** GET /v2/access_control/state_rec/?terminal_sn=&pin=&state_rec= */
export const getAccessLogByStateRec = ({ baseUrl, accNo, apiKey, serialNo = '', pin = '', stateRec = 0, timeoutMs = 15000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/access_control/state_rec/?terminal_sn=${encodeURIComponent(serialNo)}&pin=${encodeURIComponent(pin)}&state_rec=${encodeURIComponent(stateRec)}`,
    context: 'Access Log by State_Rec'
  });

/** GET /v2/access_control/get_user_pin/?pin= */
export const getUserAccessByPin = ({ baseUrl, accNo, apiKey, pin = '', timeoutMs = 10000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/access_control/get_user_pin/?pin=${encodeURIComponent(pin)}`,
    context: 'User Access by PIN'
  });

/** POST /v2/access_control/set_user_access */
export const setUserTerminalAccess = ({ baseUrl, accNo, apiKey, serialNo = '', userData = [], timeoutMs = 20000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/access_control/set_user_access',
    body: { terminal_sn: String(serialNo), user_data: Array.isArray(userData) ? userData : [userData] },
    context: 'Update User Terminal Access'
  });

/** GET /v2/access_control/get_time_zone/?timezone_id= */
export const getTimeZones = ({ baseUrl, accNo, apiKey, timezoneId = '', timeoutMs = 10000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/access_control/get_time_zone/?timezone_id=${encodeURIComponent(timezoneId)}`,
    context: 'Get Time Zones'
  });

/** POST /v2/access_control/set_time_zone */
export const setTimeZone = ({ baseUrl, accNo, apiKey, payload = {}, timeoutMs = 15000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, method: 'POST', timeoutMs,
    subpath: '/v2/access_control/set_time_zone',
    body: payload,
    context: 'Update Time Zone'
  });

// ── Transactions ────────────────────────────────────────────────────────────
/** GET /v2/transaction/push_rec/?terminal_sn=&pin=&push_rec= */
export const getTransactionsByPushRec = ({ baseUrl, accNo, apiKey, serialNo = '', pin = '', pushRec = 0, timeoutMs = 15000 }) =>
  etechnoRequest({
    baseUrl, accNo, apiKey, timeoutMs,
    subpath: `/v2/transaction/push_rec/?terminal_sn=${encodeURIComponent(serialNo)}&pin=${encodeURIComponent(pin)}&push_rec=${encodeURIComponent(pushRec)}`,
    context: 'Transactions by Push_Rec'
  });
