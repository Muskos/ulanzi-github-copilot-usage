// One instance per key on the deck: owns settings, refresh timer, last snapshot and drawing.

const COLORS = {
  ok: '#3fb950',
  warn: '#d29922',
  critical: '#f85149',
  idle: '#6e7681',
  bg: '#0d1117',
  track: '#21262d',
  text: '#f0f6fc',
  muted: '#8b949e',
};
const MIN_MANUAL_GAP_MS = 5000;

// Share one request between keys that use the same account (e.g. two keys, different display modes).
const inflight = new Map();
function sharedFetch(s) {
  const k = [s.source, s.username, s.token, s.plan, s.customAllowance].join('|');
  if (!inflight.has(k)) {
    inflight.set(k, loadSnapshot(s).finally(() => setTimeout(() => inflight.delete(k), 2000)));
  }
  return inflight.get(k);
}

class CopilotKey {
  constructor(context) {
    this.context = context;
    this.settings = normalizeSettings({});
    this.snapshot = null;
    this.error = null; // {code, message}
    this.loading = false;
    this.active = true;
    this.timer = null;
    this.lastRequestAt = 0;
    this.draw();
  }

  setSettings(raw) {
    const prev = this.settings;
    this.settings = normalizeSettings(raw);
    const s = this.settings;
    const accountChanged = prev.username !== s.username || prev.token !== s.token;
    if (accountChanged) { this.snapshot = null; }
    if (accountChanged || prev.plan !== s.plan || prev.source !== s.source || prev.customAllowance !== s.customAllowance) {
      this.refresh(true);
    } else {
      this.draw();
      this.schedule();
    }
  }

  setActive(active) {
    this.active = !!active;
    if (!this.active) { clearTimeout(this.timer); return; }
    const stale = !this.snapshot || Date.now() - this.snapshot.fetchedAt > this.settings.refreshMinutes * 60000;
    if (stale) this.refresh(); else { this.draw(); this.schedule(); }
  }

  onPress() {
    if (Date.now() - this.lastRequestAt < MIN_MANUAL_GAP_MS) return; // debounce mashing
    this.refresh(true);
  }

  schedule() {
    clearTimeout(this.timer);
    if (!this.active) return;
    this.timer = setTimeout(() => this.refresh(), this.settings.refreshMinutes * 60000);
  }

  async refresh(manual) {
    const s = this.settings;
    clearTimeout(this.timer);
    const needsUser = s.source === 'billing';
    if (!s.token || (needsUser && !s.username)) {
      this.error = { code: 'config', message: 'Set the token (and username for personal accounts)' };
      this.draw();
      return;
    }
    this.lastRequestAt = Date.now();
    this.loading = true;
    this.draw();
    try {
      this.snapshot = await sharedFetch(s);
      this.error = null;
    } catch (e) {
      this.error = { code: e.code || 'net', message: e.message };
      $UD.logMessage('refresh failed: ' + e.message, 'warn');
      if (manual) $UD.showAlert(this.context);
    }
    this.loading = false;
    this.draw();
    this.schedule();
  }

  destroy() { clearTimeout(this.timer); this.timer = null; }

  // ---- drawing (196x196, the documented key size): title, big %, label, bar, footer ----
  draw() {
    const S = 196, M = 16, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const s = this.settings, snap = this.snapshot;
    g.fillStyle = COLORS.bg; g.fillRect(0, 0, S, S);

    let color = COLORS.idle, frac = 0, big = '...', label = '', sub = '';
    if (snap) {
      const level = levelFor(snap.remainingPct, s);
      color = COLORS[level];
      const pct = s.displayMode === 'used' ? snap.usedPct : snap.remainingPct;
      frac = pct / 100;
      big = snap.unlimited ? '\u221e' : Math.round(pct) + '%';
      label = s.displayMode === 'used' ? 'USED' : 'LEFT';
      if (snap.unlimited) sub = 'Unlimited';
      else if (s.secondary === 'counts') sub = snap.over > 0 ? '+' + this.fmt(snap.over) + ' over' : this.fmt(snap.used) + '/' + this.fmt(snap.allowance);
      else if (s.secondary === 'reset') sub = daysUntilReset(new Date(), snap.resetAt) + 'd to reset';
    } else if (this.error) {
      big = '!';
      color = COLORS.critical;
      label = ({ config: 'SETUP NEEDED', auth: 'CHECK TOKEN', user: 'CHECK USER', net: 'OFFLINE' })[this.error.code] || 'ERROR';
    }

    const font = 'system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    g.textBaseline = 'middle';

    // header: status dot + title
    g.fillStyle = color; g.beginPath(); g.arc(M + 9, 30, 9, 0, Math.PI * 2); g.fill();
    g.textAlign = 'left'; g.fillStyle = COLORS.text; g.font = '700 24px ' + font;
    g.fillText('COPILOT', M + 28, 31);
    if (snap && this.error) this.dot(g, S - M - 4, 30, COLORS.critical); // stale: last refresh failed
    else if (this.loading) this.dot(g, S - M - 4, 30, COLORS.muted);

    // big value + label
    g.textAlign = 'center';
    g.fillStyle = COLORS.text; g.font = '800 ' + (big.length > 3 ? 54 : 64) + 'px ' + font; g.fillText(big, S / 2, 84);
    g.fillStyle = COLORS.muted; g.font = '600 19px ' + font; g.fillText(label, S / 2, 123);

    // bar
    const bx = M, by = 138, bw = S - 2 * M, bh = 14;
    g.fillStyle = COLORS.track; this.pill(g, bx, by, bw, bh);
    if (frac > 0) { g.fillStyle = color; this.pill(g, bx, by, Math.max(bh, bw * Math.min(1, frac)), bh); }

    // footer
    if (sub) { g.fillStyle = COLORS.muted; g.font = '600 21px ' + font; g.fillText(sub, S / 2, 174); }

    $UD.setBaseDataIcon(this.context, c.toDataURL('image/png'));
  }

  pill(g, x, y, w, h) {
    const r = h / 2;
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill();
  }
  dot(g, x, y, color) { g.fillStyle = color; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  fmt(n) { return Number.isInteger(n) ? String(n) : n.toFixed(1); }
}
