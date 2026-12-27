// Settings normalization, GitHub billing API access and usage maths. No UI code here.

const PLAN_ALLOWANCE = { free: 50, pro: 300, proplus: 1500, business: 300, enterprise: 1000 };

const DEFAULTS = {
  username: '',
  token: '',
  source: 'auto', // auto | billing (personal) | copilot (enterprise/managed)
  plan: 'pro',
  customAllowance: 300,
  refreshMinutes: 15,
  warnBelow: 30,
  criticalBelow: 10,
  displayMode: 'remaining', // remaining | used
  secondary: 'counts', // counts | reset | none
};

function num(v, fallback, min, max) {
  const n = Number(v);
  if (!isFinite(n) || v === '' || v === null || v === undefined) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeSettings(raw) {
  const s = Object.assign({}, DEFAULTS, raw || {});
  s.username = String(s.username || '').trim();
  s.token = String(s.token || '').trim();
  s.refreshMinutes = num(s.refreshMinutes, DEFAULTS.refreshMinutes, 1, 1440);
  s.warnBelow = num(s.warnBelow, DEFAULTS.warnBelow, 0, 100);
  s.criticalBelow = num(s.criticalBelow, DEFAULTS.criticalBelow, 0, 100);
  if (s.criticalBelow > s.warnBelow) s.criticalBelow = s.warnBelow;
  s.customAllowance = num(s.customAllowance, DEFAULTS.customAllowance, 1, 1000000);
  return s;
}

function allowanceFor(s) {
  return s.plan === 'custom' ? s.customAllowance : (PLAN_ALLOWANCE[s.plan] || PLAN_ALLOWANCE.pro);
}

class UsageError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Billing months are UTC. Returns days until the 1st of next month 00:00 UTC.
function daysUntilReset(now = new Date(), resetAt) {
  const parsed = resetAt ? Date.parse(resetAt) : NaN;
  const next = isFinite(parsed) ? parsed : Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.max(0, Math.ceil((next - now.getTime()) / 86400000));
}

// Premium request usage for the current month (documented REST endpoint, user scope).
async function fetchPremiumUsed(username, token) {
  const now = new Date();
  const url = 'https://api.github.com/users/' + encodeURIComponent(username) +
    '/settings/billing/premium_request/usage?year=' + now.getUTCFullYear() +
    '&month=' + (now.getUTCMonth() + 1);
  let resp;
  try {
    resp = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
  } catch (e) {
    throw new UsageError('net', 'Network error: ' + e.message);
  }
  let detail = '';
  if (!resp.ok) { try { detail = ' - ' + ((await resp.clone().json()).message || ''); } catch (e) { /* no body */ } }
  if (resp.status === 401) throw new UsageError('auth', 'Token rejected (401)' + detail);
  if (resp.status === 403 || resp.status === 429) throw new UsageError('auth', 'Forbidden or rate limited (' + resp.status + ')' + detail);
  if (resp.status === 404) throw new UsageError('user', 'User or billing data not found (404)' + detail);
  if (!resp.ok) throw new UsageError('http', 'HTTP ' + resp.status + detail + ' [' + url + ']');
  const body = await resp.json();
  const items = Array.isArray(body.usageItems) ? body.usageItems : [];
  let used = 0;
  for (const it of items) {
    if (it.product && !/copilot/i.test(it.product)) continue;
    used += Number(it.grossQuantity != null ? it.grossQuantity : it.quantity) || 0;
  }
  return used;
}

// Pure snapshot maths. Thresholds always apply to the REMAINING percentage.
function buildSnapshot(used, allowance, extra) {
  const remainingPct = Math.max(0, Math.min(100, ((allowance - used) / allowance) * 100));
  return {
    used,
    allowance,
    remainingPct,
    usedPct: Math.min(100, (used / allowance) * 100),
    over: Math.max(0, used - allowance),
    fetchedAt: Date.now(),
    ...(extra || {}),
  };
}

function levelFor(remainingPct, s) {
  if (remainingPct < s.criticalBelow) return 'critical';
  if (remainingPct < s.warnBelow) return 'warn';
  return 'ok';
}

// Copilot quota endpoint (what editors show). Undocumented; parsed defensively.
// Enterprise-managed accounts have no user billing API, so this is their data source.
async function fetchCopilotQuota(token) {
  let resp;
  try {
    resp = await fetch('https://api.github.com/copilot_internal/user', {
      headers: { Accept: 'application/json', Authorization: 'token ' + token },
    });
  } catch (e) {
    throw new UsageError('net', 'Network error: ' + e.message);
  }
  if (!resp.ok) {
    let detail = '';
    try { detail = ' - ' + ((await resp.clone().json()).message || ''); } catch (e) { /* no body */ }
    throw new UsageError(resp.status === 401 || resp.status === 403 ? 'auth' : 'http', 'Copilot quota HTTP ' + resp.status + detail);
  }
  const body = await resp.json();
  const q = body && body.quota_snapshots && body.quota_snapshots.premium_interactions;
  if (!q) {
    // Log field names only, never values.
    throw new UsageError('http', 'Copilot quota: no premium_interactions; fields=' + Object.keys(body || {}).join(','));
  }
  if (q.unlimited) return buildSnapshot(0, 1, { unlimited: true, resetAt: body.quota_reset_date, source: 'copilot' });
  const allowance = Number(q.entitlement);
  const remaining = Number(q.remaining);
  if (!(allowance > 0) || !isFinite(remaining)) {
    throw new UsageError('http', 'Copilot quota: unexpected values; fields=' + Object.keys(q).join(','));
  }
  return buildSnapshot(Math.max(0, allowance - remaining), allowance, { resetAt: body.quota_reset_date, source: 'copilot' });
}

async function fetchBilling(s) {
  if (!s.username) throw new UsageError('config', 'Username required for personal accounts');
  return buildSnapshot(await fetchPremiumUsed(s.username, s.token), allowanceFor(s), { source: 'billing' });
}

// Picks the data source per the Account type setting.
// Auto tries the Copilot quota endpoint first (needs no plan), then the billing API.
async function loadSnapshot(s) {
  if (s.source === 'billing') return fetchBilling(s);
  if (s.source === 'copilot') return fetchCopilotQuota(s.token);
  try {
    return await fetchCopilotQuota(s.token);
  } catch (e) {
    if (e.code === 'net') throw e;
    try { return await fetchBilling(s); }
    catch (e2) { throw new UsageError(e2.code, 'quota: ' + e.message + ' | billing: ' + e2.message); }
  }
}
