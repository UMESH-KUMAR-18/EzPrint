/* EzPrint Ops admin panel — dependency-free SPA talking to /api/v1/admin. */
(() => {
  'use strict';

  const API = '/api/v1';
  const KEYS = { access: 'ezprint.admin.access', refresh: 'ezprint.admin.refresh' };
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = (paise) => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
  const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  const STATUS = {
    awaiting_payment: 'Awaiting payment',
    confirmed: 'Confirmed',
    printing: 'Printing',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };
  const PAYMENT = { pending: 'Unpaid', verifying: 'Verify payment', paid: 'Paid', failed: 'Failed', refunded: 'Refunded' };
  const NEXT_STEP = {
    confirmed: ['printing', 'Start printing'],
    printing: ['out_for_delivery', 'Hand to delivery'],
    out_for_delivery: ['delivered', 'Mark delivered'],
  };
  const ICONS = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    grip: '<svg viewBox="0 0 24 24"><path d="M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01"/></svg>',
    upload: '<svg viewBox="0 0 24 24"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 20h16"/></svg>',
    rupee: '<svg viewBox="0 0 24 24"><path d="M6 4h12M6 9h12M14 20 7 13h2a4 4 0 0 0 0-9"/></svg>',
    box: '<svg viewBox="0 0 24 24"><path d="M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="3"/></svg>',
    users: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
  };
  const SERVICE_ICONS = {
    'document-printing': '<svg viewBox="0 0 24 24"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6"/></svg>',
    'photo-printing': ICONS.image,
    'id-photos': '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17a3.5 3.5 0 0 1 7 0M15 9h3M15 13h3"/></svg>',
    polaroids: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="1.5"/><rect x="7" y="6" width="10" height="9"/></svg>',
    'project-binding': '<svg viewBox="0 0 24 24"><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM9 7h6M9 11h6"/><path d="M4 6h3M4 10h3M4 14h3M4 18h3"/></svg>',
    lamination: '<svg viewBox="0 0 24 24"><path d="M12 3 3 8l9 5 9-5zM3 13l9 5 9-5"/></svg>',
    stickers: '<svg viewBox="0 0 24 24"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9.5L21 14.5V5a2 2 0 0 0-2-2z"/><path d="M15 21v-4a2 2 0 0 1 2-2h4"/></svg>',
    menus: '<svg viewBox="0 0 24 24"><path d="M3 2v7c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V2M6 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/></svg>',
    labels: '<svg viewBox="0 0 24 24"><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/></svg>',
    'qr-cards': '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1"/></svg>',
    flyers: '<svg viewBox="0 0 24 24"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
  };

  // ------------------------------------------------------------------ API client
  const tokens = {
    get access() { return localStorage.getItem(KEYS.access); },
    get refresh() { return localStorage.getItem(KEYS.refresh); },
    set(data) { localStorage.setItem(KEYS.access, data.access_token); localStorage.setItem(KEYS.refresh, data.refresh_token); },
    clear() { localStorage.removeItem(KEYS.access); localStorage.removeItem(KEYS.refresh); },
  };

  function errorMessage(payload, status) {
    const detail = payload && payload.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail.length) return detail.map((d) => d.msg?.replace(/^Value error, /, '')).join(' · ');
    return `Request failed (${status})`;
  }

  let refreshing = null;
  async function refreshSession() {
    if (!tokens.refresh) return false;
    refreshing = refreshing || fetch(`${API}/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: tokens.refresh }),
    }).then(async (r) => { if (!r.ok) return false; tokens.set(await r.json()); return true; }).catch(() => false).finally(() => { setTimeout(() => { refreshing = null; }, 0); });
    return refreshing;
  }

  async function api(path, { method = 'GET', body, retry = true } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (tokens.access) headers.Authorization = `Bearer ${tokens.access}`;
    const res = await fetch(`${API}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    if (res.status === 401 && retry && (await refreshSession())) return api(path, { method, body, retry: false });
    if (res.status === 401) { tokens.clear(); showLogin(); throw new Error('Your session expired. Sign in again.'); }
    if (res.status === 204) return null;
    const payload = await res.json().catch(() => null);
    if (!res.ok) throw new Error(errorMessage(payload, res.status));
    return payload;
  }

  // ------------------------------------------------------------------ UI primitives
  function toast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    $('#toast-root').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3200);
  }

  function layer(rootId, className, html) {
    const root = $(rootId);
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const panel = document.createElement('div');
    panel.className = className;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.innerHTML = html;
    root.append(overlay, panel);
    let closed = false;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() {
      if (closed) return; closed = true;
      overlay.classList.add('closing'); panel.classList.add('closing');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => { overlay.remove(); panel.remove(); }, 230);
    }
    overlay.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    $$('[data-close]', panel).forEach((b) => b.addEventListener('click', close));
    setTimeout(() => panel.querySelector('input,select,textarea,button:not([data-close])')?.focus(), 60);
    return { el: panel, close };
  }
  const openDrawer = (html) => layer('#drawer-root', 'drawer', html);
  const openModal = ({ title, body, foot }) => layer('#modal-root', 'modal', `
    <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${ICONS.close}</button></div>
    <div class="modal-body">${body}</div>
    ${foot ? `<div class="modal-foot">${foot}</div>` : ''}`);

  function confirmDialog(message, { confirmLabel = 'Delete', danger = true } = {}) {
    return new Promise((resolve) => {
      const m = openModal({
        title: 'Are you sure?',
        body: `<p style="margin:0">${esc(message)}</p>`,
        foot: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-brand'}" id="confirm-yes">${esc(confirmLabel)}</button>`,
      });
      let answered = false;
      $('#confirm-yes', m.el).addEventListener('click', () => { answered = true; resolve(true); m.close(); });
      const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); if (!answered) resolve(false); } });
      obs.observe($('#modal-root'), { childList: true });
    });
  }

  async function withBusy(button, fn) {
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<span class="spinner"></span>';
    try { return await fn(); } finally { button.disabled = false; button.innerHTML = label; }
  }

  const badge = (cls, label) => `<span class="badge b-${esc(cls)}">${esc(label)}</span>`;
  const skeletonRows = (cols, rows = 6) => Array.from({ length: rows }, () => `<tr>${Array.from({ length: cols }, (_, i) => `<td><div class="sk" style="width:${50 + ((i * 37) % 45)}%"></div></td>`).join('')}</tr>`).join('');
  const emptyState = (icon, title, text) => `<div class="empty"><div class="empty-icon">${icon}</div><b>${esc(title)}</b><span>${esc(text)}</span></div>`;

  function slaTimer(deadline, status) {
    if (!deadline || ['delivered', 'cancelled', 'awaiting_payment'].includes(status)) return '';
    return `<span class="sla-timer" data-deadline="${esc(deadline)}"></span>`;
  }
  function tickTimers() {
    const now = Date.now();
    $$('[data-deadline]').forEach((el) => {
      const ms = new Date(el.dataset.deadline).getTime() - now;
      const abs = Math.abs(ms);
      const h = Math.floor(abs / 3.6e6), m = Math.floor((abs % 3.6e6) / 6e4), s = Math.floor((abs % 6e4) / 1000);
      const text = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      el.textContent = ms < 0 ? `Late ${text}` : `${text} left`;
      el.className = `sla-timer ${ms < 0 ? 'late' : ms < 4 * 3.6e6 ? 'warn' : 'ok'}`;
    });
  }
  setInterval(tickTimers, 1000);

  // ------------------------------------------------------------------ auth screens
  function showLogin() {
    $('#app-view').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
  }

  $$('[data-toggle-pw]').forEach((btn) => btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.togglePw);
    input.type = input.type === 'password' ? 'text' : 'password';
    btn.textContent = input.type === 'password' ? 'Show' : 'Hide';
  }));

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#login-error');
    err.classList.add('hidden');
    const email = $('#login-email').value.trim();
    const password = $('#login-password').value;
    if (!email || password.length < 8) { err.textContent = 'Enter your email and a password of at least 8 characters.'; err.classList.remove('hidden'); return; }
    await withBusy($('#login-submit'), async () => {
      try {
        const res = await fetch(`${API}/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(errorMessage(data, res.status));
        tokens.set(data);
        await boot();
      } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
    });
  });

  $('#logout-btn').addEventListener('click', async () => {
    const refresh = tokens.refresh;
    tokens.clear();
    if (refresh) fetch(`${API}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: refresh }) }).catch(() => {});
    showLogin();
  });
  $('#menu-btn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));

  // ------------------------------------------------------------------ router
  const VIEWS = {
    overview: { title: 'Overview', subtitle: 'Today across every live area', render: renderOverview },
    orders: { title: 'Orders', subtitle: 'Verify payments and move prints through the 24-hour pipeline', render: renderOrders },
    banners: { title: 'Dashboard banners', subtitle: 'The slideshow customers see on the home screen', render: renderBanners },
    areas: { title: 'Service areas', subtitle: 'Customers can only order to addresses inside a live area', render: renderAreas },
    services: { title: 'Services & pricing', subtitle: 'Rates are in rupees and apply to new quotes instantly', render: renderServices },
    users: { title: 'Customers', subtitle: 'Everyone who has signed up', render: renderUsers },
  };

  function route() {
    const name = (location.hash.replace(/^#\//, '') || 'overview').split('?')[0];
    const view = VIEWS[name] || VIEWS.overview;
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
    $('#sidebar').classList.remove('open');
    $('#page-title').textContent = view.title;
    $('#page-subtitle').textContent = view.subtitle;
    $('#page-actions').innerHTML = '';
    const container = $('#view');
    container.innerHTML = '';
    container.style.animation = 'none'; void container.offsetWidth; container.style.animation = '';
    view.render(container).catch((ex) => { container.innerHTML = `<div class="alert alert-error">${esc(ex.message)}</div>`; });
  }
  window.addEventListener('hashchange', () => { if (tokens.access) route(); });

  async function refreshVerifyBadge() {
    try {
      const s = await api('/admin/stats');
      const b = $('#nav-verify-badge');
      b.textContent = s.payments_to_verify;
      b.classList.toggle('hidden', !s.payments_to_verify);
      return s;
    } catch { return null; }
  }

  async function boot() {
    if (!tokens.access && !tokens.refresh) return showLogin();
    try {
      const me = await api('/admin/me');
      $('#me-name').textContent = me.full_name || 'Admin';
      $('#me-email').textContent = me.email;
      $('#me-avatar').textContent = (me.full_name || me.email).trim()[0].toUpperCase();
      $('#login-view').classList.add('hidden');
      $('#app-view').classList.remove('hidden');
      refreshVerifyBadge();
      route();
    } catch (ex) {
      tokens.clear();
      showLogin();
      if (!/expired/.test(ex.message)) { $('#login-error').textContent = ex.message; $('#login-error').classList.remove('hidden'); }
    }
  }

  // ------------------------------------------------------------------ overview
  async function renderOverview(root) {
    root.innerHTML = `<div class="kpis">${Array.from({ length: 6 }, () => '<div class="card kpi"><div class="sk" style="width:50%"></div><div class="sk" style="height:30px;width:70%"></div></div>').join('')}</div>`;
    const [s, recent] = await Promise.all([api('/admin/stats'), api('/admin/orders?page_size=6')]);
    const kpi = (label, value, sub, icon, cls = '') => `<div class="card kpi ${cls}"><div class="kpi-icon">${icon}</div><div class="label">${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
    const maxStatus = Math.max(1, ...Object.values(s.orders_by_status));
    root.innerHTML = `
      <div class="kpis">
        ${kpi('Orders today', s.orders_today, `${s.orders_total} all-time`, ICONS.box)}
        ${kpi('Paid today', rupees(s.revenue_today_paise), `${rupees(s.revenue_paise)} all-time`, ICONS.rupee)}
        ${kpi('Payments to verify', s.payments_to_verify, 'Customers who say they paid', ICONS.clock, s.payments_to_verify ? 'alert' : '')}
        ${kpi('SLA breaches', s.sla_breaches, 'Paid orders past 24 hours', ICONS.alert, s.sla_breaches ? 'danger' : '')}
        ${kpi('Live areas', `${s.active_zones}<small class="muted" style="font-size:14px"> / ${s.total_zones}</small>`, s.deliveries_paused ? 'New orders paused' : `<span class="dot dot-live"></span> 24-hr SLA active`, ICONS.pin, s.deliveries_paused ? 'alert' : '')}
        ${kpi('Customers', s.users_total, `${s.active_banners} banners live`, ICONS.users)}
      </div>
      <div class="overview-grid">
        <div class="card">
          <div class="card-head"><h3>Recent orders</h3><a class="btn btn-ghost btn-sm" href="#/orders">View all</a></div>
          <div class="table-wrap">${recent.items.length ? `<table><tbody>${recent.items.map(orderRow).join('')}</tbody></table>` : emptyState(ICONS.box, 'No orders yet', 'New orders appear here the moment they are placed.')}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Pipeline</h3></div>
          <div class="status-bars">
            ${Object.entries(s.orders_by_status).map(([k, v]) => `<div class="status-bar"><span>${STATUS[k]}</span><div class="track"><div class="fill" style="width:${(v / maxStatus) * 100}%;background:${k === 'delivered' ? 'var(--sla)' : k === 'printing' ? 'var(--amber)' : k === 'cancelled' ? 'var(--error)' : 'var(--primary-bright)'}"></div></div><b class="num">${v}</b></div>`).join('')}
          </div>
          ${s.active_zones === 0 ? `<div style="padding:0 20px 20px"><div class="alert alert-warn">No live delivery areas yet, so customers can browse but can't order. <a href="#/areas">Add an area</a></div></div>` : ''}
          ${s.deliveries_paused ? `<div style="padding:0 20px 20px"><div class="alert alert-warn">New orders are paused. <a href="#/areas">Resume</a></div></div>` : ''}
        </div>
      </div>`;
    bindOrderRows(root);
    tickTimers();
  }

  // ------------------------------------------------------------------ orders
  const orderState = { status: '', payment: '', q: '', page: 1 };

  function orderRow(o) {
    const c = o.customer || {};
    return `<tr class="clickable" data-order="${o.id}">
      <td><div class="mono">${esc(o.code)}</div><div class="cell-sub">${fmtDate(o.created_at)}</div></td>
      <td><div class="cell-main">${esc(c.full_name || o.address?.full_name || '—')}</div><div class="cell-sub">${esc(c.email || '')}</div></td>
      <td><div class="cell-main">${esc(o.service_name)}</div><div class="cell-sub">${esc(o.quote?.summary || '')} · ${esc(o.pin_code)}</div></td>
      <td class="num cell-main">${rupees(o.total_paise)}</td>
      <td>${badge(o.payment_status, PAYMENT[o.payment_status] || o.payment_status)}</td>
      <td>${badge(o.status, STATUS[o.status] || o.status)}<div>${slaTimer(o.sla_deadline, o.status)}</div></td>
    </tr>`;
  }
  function bindOrderRows(root) {
    $$('[data-order]', root).forEach((tr) => tr.addEventListener('click', () => openOrder(Number(tr.dataset.order))));
  }

  async function renderOrders(root) {
    const stats = await api('/admin/stats').catch(() => null);
    const counts = stats?.orders_by_status || {};
    root.innerHTML = `
      <div class="toolbar">
        <div class="search">${ICONS.search}<input id="order-q" placeholder="Search code, email, name or pin" value="${esc(orderState.q)}" /></div>
        <select id="order-pay" aria-label="Payment filter">
          <option value="">All payments</option>
          ${Object.entries(PAYMENT).map(([k, v]) => `<option value="${k}" ${orderState.payment === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div class="chips" style="margin-bottom:16px" id="order-chips">
        <button class="chip ${!orderState.status ? 'active' : ''}" data-status="">All <span class="count">${stats?.orders_total ?? ''}</span></button>
        ${Object.entries(STATUS).map(([k, v]) => `<button class="chip ${orderState.status === k ? 'active' : ''}" data-status="${k}">${v} <span class="count">${counts[k] ?? ''}</span></button>`).join('')}
      </div>
      <div class="card"><div class="table-wrap"><table>
        <thead><tr><th>Order</th><th>Customer</th><th>Service</th><th>Total</th><th>Payment</th><th>Status / SLA</th></tr></thead>
        <tbody id="order-body">${skeletonRows(6)}</tbody></table></div>
        <div class="pager hidden" id="order-pager"></div>
      </div>`;
    const load = async () => {
      const params = new URLSearchParams({ page: orderState.page, page_size: 20 });
      if (orderState.status) params.set('status', orderState.status);
      if (orderState.payment) params.set('payment', orderState.payment);
      if (orderState.q) params.set('q', orderState.q);
      const body = $('#order-body', root);
      body.innerHTML = skeletonRows(6);
      const data = await api(`/admin/orders?${params}`);
      body.innerHTML = data.items.length ? data.items.map(orderRow).join('') : `<tr><td colspan="6">${emptyState(ICONS.box, 'No matching orders', 'Try a different filter or search.')}</td></tr>`;
      bindOrderRows(body);
      tickTimers();
      const pages = Math.ceil(data.total / data.page_size);
      const pager = $('#order-pager', root);
      pager.classList.toggle('hidden', pages <= 1);
      pager.innerHTML = `<span class="muted tiny">Page ${data.page} of ${pages} · ${data.total} orders</span><span style="display:flex;gap:8px"><button class="btn btn-ghost btn-sm" id="pg-prev" ${data.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn btn-ghost btn-sm" id="pg-next" ${data.page >= pages ? 'disabled' : ''}>Next</button></span>`;
      $('#pg-prev', pager)?.addEventListener('click', () => { orderState.page--; load(); });
      $('#pg-next', pager)?.addEventListener('click', () => { orderState.page++; load(); });
    };
    root._reload = load;
    $('#order-q', root).addEventListener('input', debounce((e) => { orderState.q = e.target.value.trim(); orderState.page = 1; load(); }));
    $('#order-pay', root).addEventListener('change', (e) => { orderState.payment = e.target.value; orderState.page = 1; load(); });
    $$('#order-chips .chip', root).forEach((chip) => chip.addEventListener('click', () => {
      $$('#order-chips .chip', root).forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      orderState.status = chip.dataset.status; orderState.page = 1; load();
    }));
    await load();
  }

  function prefsList(prefs) {
    return Object.entries(prefs || {}).map(([k, v]) => `<dt>${esc(k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()))}</dt><dd>${esc(v)}</dd>`).join('');
  }

  async function openOrder(id) {
    const d = openDrawer(`<div class="drawer-head"><div style="flex:1"><div class="sk" style="width:40%;height:20px"></div></div><button class="icon-btn" data-close>${ICONS.close}</button></div><div class="drawer-body">${'<div class="sk"></div>'.repeat(8)}</div>`);
    let o;
    try { o = await api(`/admin/orders/${id}`); } catch (ex) { toast(ex.message, 'error'); d.close(); return; }
    const paint = () => {
      const a = o.address || {};
      const next = NEXT_STEP[o.status];
      const canVerify = ['pending', 'verifying', 'failed'].includes(o.payment_status) && o.status !== 'cancelled';
      d.el.innerHTML = `
        <div class="drawer-head">
          <div style="flex:1;display:grid;gap:6px">
            <div class="muted tiny">Order</div>
            <h2 class="mono">${esc(o.code)}</h2>
            <div style="display:flex;gap:6px;flex-wrap:wrap">${badge(o.status, STATUS[o.status])}${badge(o.payment_status, PAYMENT[o.payment_status])}${slaTimer(o.sla_deadline, o.status)}</div>
          </div>
          <button class="icon-btn" data-close aria-label="Close">${ICONS.close}</button>
        </div>
        <div class="drawer-body">
          ${o.payment_status === 'verifying' ? `<div class="alert alert-warn">Customer says they paid${o.payment_ref ? ` · UTR <b class="mono">${esc(o.payment_ref)}</b>` : ''}. Check your UPI app/bank for ${rupees(o.total_paise)} with note “${esc(o.code)}”.</div>` : ''}
          <div><div class="section-title">Customer</div><dl class="kv">
            <dt>Name</dt><dd>${esc(o.customer?.full_name || a.full_name || '—')}</dd>
            <dt>Email</dt><dd>${esc(o.customer?.email || '—')}</dd>
            <dt>Phone</dt><dd><a href="tel:${esc(a.phone)}">${esc(a.phone || '—')}</a></dd>
            <dt>Deliver to</dt><dd>${esc([a.line1, a.line2, a.landmark, a.city, a.state].filter(Boolean).join(', '))} <b class="num">${esc(a.pin_code)}</b>${a.zone ? ` · ${esc(a.zone)}` : ''}${a.latitude != null ? `<br><a class="btn btn-soft btn-sm map-link" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${a.latitude},${a.longitude}`)}" target="_blank" rel="noopener">${ICONS.pin} Navigate to the pin</a>` : ''}</dd>
          </dl></div>
          <div><div class="section-title">${esc(o.service_name)}</div><dl class="kv">${prefsList(o.preferences)}</dl>${o.notes ? `<p class="alert alert-info" style="margin:10px 0 0">“${esc(o.notes)}”</p>` : ''}</div>
          ${o.files.length ? `<div><div class="section-title">Files (${o.files.length})</div><div class="grid" style="gap:8px">${o.files.map((f) => `
            <div class="file-row"><span class="ficon ${f.content_type?.startsWith('image') ? 'img' : ''}">${f.content_type?.startsWith('image') ? 'IMG' : 'PDF'}</span>
              <div><b>${esc(f.name)}</b><span class="tiny muted">${f.page_count ? `${f.page_count} pages · ` : ''}${f.size_bytes ? (f.size_bytes / 1048576).toFixed(1) + ' MB' : ''}</span></div>
              <button class="btn btn-soft btn-sm" data-file="${esc(f.upload_id)}">${ICONS.download} Open</button></div>`).join('')}</div></div>` : ''}
          <div><div class="section-title">Bill</div><div class="lines">
            ${(o.quote.lines || []).map((l) => `<div><span>${esc(l.label)}</span><span class="num">${rupees(l.amount)}</span></div>`).join('')}
            <div><span>${esc(o.quote.delivery_label || 'Delivery')}</span><span class="num">${o.quote.delivery_fee ? rupees(o.quote.delivery_fee) : 'FREE'}</span></div>
            <div class="total"><span>Total</span><span class="num">${rupees(o.total_paise)}</span></div>
          </div></div>
          <div><div class="section-title">Timeline</div><div class="timeline">${(o.status_history || []).map((h) => `<div class="tl"><i></i><div><b>${esc(STATUS[h.status] || h.status)}</b><small>${fmtDate(h.at)}${h.note ? ` · ${esc(h.note)}` : ''}</small></div></div>`).join('')}</div></div>
        </div>
        <div class="drawer-foot">
          ${canVerify ? `<div style="display:flex;gap:8px"><button class="btn btn-success" style="flex:1" id="act-paid">Mark payment verified</button>${o.payment_status !== 'failed' ? '<button class="btn btn-danger" id="act-failed">Payment failed</button>' : ''}</div>` : ''}
          ${next && o.payment_status === 'paid' ? `<button class="btn btn-primary" id="act-next">${next[1]} →</button>` : ''}
          <div style="display:flex;gap:8px">
            <select id="act-status" style="flex:1">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <input id="act-note" placeholder="Note (optional)" style="flex:1" />
            <button class="btn btn-ghost" id="act-set">Update</button>
          </div>
        </div>`;
      $$('[data-close]', d.el).forEach((b) => b.addEventListener('click', d.close));
      const patch = async (btn, body, msg) => withBusy(btn, async () => {
        try {
          o = await api(`/admin/orders/${o.id}`, { method: 'PATCH', body });
          toast(msg); paint(); tickTimers(); refreshVerifyBadge(); $('#view')._reload?.();
        } catch (ex) { toast(ex.message, 'error'); }
      });
      $('#act-paid', d.el)?.addEventListener('click', (e) => patch(e.currentTarget, { payment_status: 'paid' }, 'Payment verified — 24-hour clock started'));
      $('#act-failed', d.el)?.addEventListener('click', (e) => patch(e.currentTarget, { payment_status: 'failed' }, 'Marked as failed'));
      $('#act-next', d.el)?.addEventListener('click', (e) => patch(e.currentTarget, { status: next[0] }, `Moved to ${STATUS[next[0]]}`));
      $('#act-set', d.el).addEventListener('click', (e) => patch(e.currentTarget, { status: $('#act-status', d.el).value, note: $('#act-note', d.el).value || null }, 'Order updated'));
      $$('[data-file]', d.el).forEach((b) => b.addEventListener('click', () => withBusy(b, async () => {
        try { const { url } = await api(`/admin/uploads/${b.dataset.file}/link`); window.open(url, '_blank', 'noopener'); } catch (ex) { toast(ex.message, 'error'); }
      })));
    };
    paint();
    tickTimers();
  }

  // ------------------------------------------------------------------ banners
  let serviceCache = null;
  const getServices = async () => (serviceCache = serviceCache || (await api('/admin/services')));

  function bannerPreview(b, { order } = {}) {
    const hasCopy = b.title || b.subtitle || b.cta_label;
    return `<div class="banner-preview" style="background-image:url('${esc(b.image_preview_url || b.image_url)}')">
      ${hasCopy ? '<div class="shade"></div>' : ''}
      ${order !== undefined ? `<span class="order">#${order + 1}</span>` : ''}
      ${hasCopy ? `<div class="copy">${b.title ? `<b>${esc(b.title)}</b>` : ''}${b.subtitle ? `<small>${esc(b.subtitle)}</small>` : ''}${b.cta_label ? `<span class="cta">${esc(b.cta_label)} →</span>` : ''}</div>` : ''}
    </div>`;
  }

  async function renderBanners(root) {
    $('#page-actions').innerHTML = `<button class="btn btn-primary" id="new-banner">${ICONS.plus} New banner</button>`;
    $('#new-banner').addEventListener('click', () => bannerModal(null, () => renderBanners(root)));
    root.innerHTML = `<div class="banner-grid">${Array.from({ length: 3 }, () => '<div class="card banner-card"><div class="sk" style="aspect-ratio:2/1;height:auto;border-radius:0"></div><div class="banner-meta"><div class="sk" style="width:60%"></div><div class="sk" style="width:40%"></div></div></div>').join('')}</div>`;
    const [banners, services] = await Promise.all([api('/admin/banners'), getServices()]);
    const serviceName = Object.fromEntries(services.map((s) => [s.slug, s.name]));
    if (!banners.length) {
      root.innerHTML = `<div class="card">${emptyState(ICONS.image, 'No banners yet', 'Create one to light up the home screen slideshow.')}</div>`;
      return;
    }
    root.innerHTML = `<p class="muted tiny" style="margin:0 0 12px">Drag cards to change the slideshow order. Banners without pin codes show in every area.</p>
      <div class="banner-grid" id="banner-grid">${banners.map((b, i) => `
        <div class="card banner-card ${b.is_active ? '' : 'inactive'}" draggable="true" data-id="${b.id}">
          <div style="position:relative">${bannerPreview(b, { order: i })}<span class="drag-handle" title="Drag to reorder">${ICONS.grip}</span></div>
          <div class="banner-meta">
            <div class="row"><b>${esc(b.title || 'Image-only banner')}</b>
              <label class="switch" title="Show in app"><input type="checkbox" data-toggle="${b.id}" ${b.is_active ? 'checked' : ''} /><span></span></label></div>
            <div class="pin-tags">${b.pin_codes.length ? b.pin_codes.map((p) => `<span class="pin-tag">${esc(p)}</span>`).join('') : '<span class="pin-tag all">All areas</span>'}</div>
            <div class="row"><span class="tiny muted">${b.action_type === 'service' ? `Opens ${esc(serviceName[b.action_value] || b.action_value)}` : b.action_type === 'url' ? `Opens ${esc(b.action_value)}` : 'No tap action'}${b.ends_at ? ` · until ${fmtDate(b.ends_at)}` : ''}</span>
              <span style="display:flex;gap:6px"><button class="icon-btn" data-edit="${b.id}" aria-label="Edit">${ICONS.edit}</button><button class="icon-btn danger" data-del="${b.id}" aria-label="Delete">${ICONS.trash}</button></span></div>
          </div>
        </div>`).join('')}</div>`;
    const byId = Object.fromEntries(banners.map((b) => [b.id, b]));
    $$('[data-edit]', root).forEach((b) => b.addEventListener('click', () => bannerModal(byId[b.dataset.edit], () => renderBanners(root))));
    $$('[data-del]', root).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmDialog('This banner will disappear from the app immediately.'))) return;
      try { await api(`/admin/banners/${b.dataset.del}`, { method: 'DELETE' }); toast('Banner deleted'); renderBanners(root); } catch (ex) { toast(ex.message, 'error'); }
    }));
    $$('[data-toggle]', root).forEach((input) => input.addEventListener('change', async () => {
      const banner = byId[input.dataset.toggle];
      try {
        await api(`/admin/banners/${banner.id}`, { method: 'PUT', body: { ...bannerPayload(banner), is_active: input.checked } });
        banner.is_active = input.checked;
        input.closest('.banner-card').classList.toggle('inactive', !input.checked);
        toast(input.checked ? 'Banner is live' : 'Banner hidden');
      } catch (ex) { input.checked = !input.checked; toast(ex.message, 'error'); }
    }));
    // drag & drop reordering
    const grid = $('#banner-grid', root);
    let dragged = null;
    grid.addEventListener('dragstart', (e) => { dragged = e.target.closest('.banner-card'); dragged?.classList.add('dragging'); });
    grid.addEventListener('dragend', () => { dragged?.classList.remove('dragging'); $$('.drop-target', grid).forEach((c) => c.classList.remove('drop-target')); });
    grid.addEventListener('dragover', (e) => {
      e.preventDefault();
      const over = e.target.closest('.banner-card');
      $$('.drop-target', grid).forEach((c) => c.classList.remove('drop-target'));
      if (over && over !== dragged) over.classList.add('drop-target');
    });
    grid.addEventListener('drop', async (e) => {
      e.preventDefault();
      const over = e.target.closest('.banner-card');
      if (!dragged || !over || over === dragged) return;
      const cards = $$('.banner-card', grid);
      if (cards.indexOf(dragged) < cards.indexOf(over)) over.after(dragged); else over.before(dragged);
      const ids = $$('.banner-card', grid).map((c) => Number(c.dataset.id));
      $$('.banner-card .order', grid).forEach((el, i) => { el.textContent = `#${i + 1}`; });
      try { await api('/admin/banners/reorder', { method: 'POST', body: { ids } }); toast('Slideshow order saved'); } catch (ex) { toast(ex.message, 'error'); }
    });
  }

  function bannerPayload(b) {
    return {
      title: b.title, subtitle: b.subtitle, image_url: b.image_url, cta_label: b.cta_label,
      action_type: b.action_type, action_value: b.action_value, pin_codes: b.pin_codes || [],
      sort_order: b.sort_order || 0, is_active: b.is_active, starts_at: b.starts_at, ends_at: b.ends_at,
    };
  }

  function toLocalInput(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function uploadWithProgress(url, method, headers, file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, url);
      Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
      xhr.onerror = () => reject(new Error('Upload failed. Check your connection.'));
      xhr.send(file);
    });
  }

  async function bannerModal(existing, onSaved) {
    const services = await getServices();
    const b = existing ? { ...existing } : { title: '', subtitle: '', image_url: '', image_preview_url: '', cta_label: '', action_type: 'none', action_value: '', pin_codes: [], is_active: true, sort_order: 0 };
    const m = openModal({
      title: existing ? 'Edit banner' : 'New banner',
      body: `
        <div id="bm-preview"></div>
        <div class="dropzone" id="bm-drop" tabindex="0" role="button">
          ${ICONS.upload}<span><b>Drop an image</b> or click to upload</span><span class="tiny">2:1 ratio works best · 1200×600 · JPG, PNG, WebP, SVG</span>
          <div class="progress hidden" id="bm-progress"><i></i></div>
        </div>
        <input type="file" id="bm-file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden />
        <label>…or image URL<input id="bm-url" placeholder="https://cdn.example.com/banner.jpg" value="${esc(b.image_url?.startsWith('http') ? b.image_url : '')}" /></label>
        <div class="field-row">
          <label>Headline <span class="field-hint">optional</span><input id="bm-title" maxlength="120" value="${esc(b.title || '')}" placeholder="Printed tonight. At your door tomorrow." /></label>
          <label>Sub-headline <span class="field-hint">optional</span><input id="bm-subtitle" maxlength="200" value="${esc(b.subtitle || '')}" placeholder="Guaranteed 24-hour delivery" /></label>
        </div>
        <div class="field-row">
          <label>Button label<input id="bm-cta" maxlength="40" value="${esc(b.cta_label || '')}" placeholder="Print now" /></label>
          <label>When tapped
            <select id="bm-action">
              <option value="none">Do nothing</option>
              <option value="service">Open a service</option>
              <option value="url">Open a web link</option>
            </select>
          </label>
        </div>
        <label id="bm-service-wrap">Service<select id="bm-service">${services.map((s) => `<option value="${esc(s.slug)}">${esc(s.name)}</option>`).join('')}</select></label>
        <label id="bm-link-wrap">Link<input id="bm-link" placeholder="https://…" /></label>
        <label>Show in areas <span class="field-hint">Leave empty to show everywhere. Type a pin code and press Enter.</span>
          <div class="tag-input" id="bm-pins"><input id="bm-pin-input" inputmode="numeric" maxlength="6" placeholder="e.g. 110016" /></div>
        </label>
        <div class="field-row">
          <label>Start showing <span class="field-hint">optional</span><input type="datetime-local" id="bm-start" value="${toLocalInput(b.starts_at)}" /></label>
          <label>Stop showing <span class="field-hint">optional</span><input type="datetime-local" id="bm-end" value="${toLocalInput(b.ends_at)}" /></label>
        </div>
        <label style="display:flex;align-items:center;justify-content:space-between;flex-direction:row">Live in the app<span class="switch"><input type="checkbox" id="bm-active" ${b.is_active ? 'checked' : ''} /><span></span></span></label>
        <div id="bm-error" class="alert alert-error hidden"></div>`,
      foot: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" id="bm-save">${existing ? 'Save changes' : 'Publish banner'}</button>`,
    });
    const el = m.el;
    const pins = new Set(b.pin_codes || []);
    $('#bm-action', el).value = b.action_type;
    if (b.action_type === 'service') $('#bm-service', el).value = b.action_value;
    if (b.action_type === 'url') $('#bm-link', el).value = b.action_value || '';
    const syncAction = () => {
      const t = $('#bm-action', el).value;
      $('#bm-service-wrap', el).classList.toggle('hidden', t !== 'service');
      $('#bm-link-wrap', el).classList.toggle('hidden', t !== 'url');
    };
    const paintPins = () => {
      $$('.pin-tag', $('#bm-pins', el)).forEach((t) => t.remove());
      [...pins].sort().forEach((p) => {
        const tag = document.createElement('span');
        tag.className = 'pin-tag';
        tag.innerHTML = `${esc(p)}<button type="button" aria-label="Remove ${esc(p)}">×</button>`;
        tag.querySelector('button').addEventListener('click', () => { pins.delete(p); paintPins(); });
        $('#bm-pins', el).insertBefore(tag, $('#bm-pin-input', el));
      });
    };
    const paintPreview = () => {
      b.title = $('#bm-title', el).value.trim(); b.subtitle = $('#bm-subtitle', el).value.trim(); b.cta_label = $('#bm-cta', el).value.trim();
      $('#bm-preview', el).innerHTML = b.image_preview_url || b.image_url
        ? `<div class="card" style="overflow:hidden">${bannerPreview(b)}</div>`
        : `<div class="card" style="aspect-ratio:2/1;display:grid;place-items:center;color:var(--muted)">${ICONS.image}<span class="tiny">Preview appears here</span></div>`;
    };
    $('#bm-pin-input', el).addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
        e.preventDefault();
        const v = e.target.value.trim();
        if (/^[1-9][0-9]{5}$/.test(v)) { pins.add(v); e.target.value = ''; paintPins(); } else if (v) toast('Pin codes are 6 digits', 'error');
      } else if (e.key === 'Backspace' && !e.target.value && pins.size) { pins.delete([...pins].sort().pop()); paintPins(); }
    });
    ['#bm-title', '#bm-subtitle', '#bm-cta'].forEach((s) => $(s, el).addEventListener('input', paintPreview));
    $('#bm-url', el).addEventListener('input', debounce((e) => { const v = e.target.value.trim(); if (v.startsWith('https://') || v.startsWith('http://')) { b.image_url = v; b.image_preview_url = v; paintPreview(); } }, 300));
    $('#bm-action', el).addEventListener('change', syncAction);

    const handleFile = async (file) => {
      if (!file) return;
      const bar = $('#bm-progress', el);
      bar.classList.remove('hidden');
      try {
        const presigned = await api('/admin/uploads/banner', { method: 'POST', body: { filename: file.name, content_type: file.type, size_bytes: file.size } });
        await uploadWithProgress(presigned.upload_url, presigned.method, presigned.headers, file, (p) => { bar.firstElementChild.style.width = `${Math.round(p * 100)}%`; });
        const done = await api(`/admin/uploads/${presigned.upload.id}/complete`, { method: 'POST' });
        b.image_url = done.image_url; b.image_preview_url = done.preview_url;
        $('#bm-url', el).value = '';
        paintPreview();
        toast('Image uploaded');
      } catch (ex) { toast(ex.message, 'error'); } finally { setTimeout(() => bar.classList.add('hidden'), 400); }
    };
    const drop = $('#bm-drop', el);
    drop.addEventListener('click', () => $('#bm-file', el).click());
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#bm-file', el).click(); } });
    $('#bm-file', el).addEventListener('change', (e) => handleFile(e.target.files[0]));
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handleFile(e.dataTransfer.files[0]); });

    $('#bm-save', el).addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
      const err = $('#bm-error', el);
      err.classList.add('hidden');
      const pending = $('#bm-pin-input', el).value.trim();
      if (/^[1-9][0-9]{5}$/.test(pending)) pins.add(pending);
      const action = $('#bm-action', el).value;
      const start = $('#bm-start', el).value, end = $('#bm-end', el).value;
      const payload = {
        ...bannerPayload(b),
        title: $('#bm-title', el).value, subtitle: $('#bm-subtitle', el).value, cta_label: $('#bm-cta', el).value,
        action_type: action,
        action_value: action === 'service' ? $('#bm-service', el).value : action === 'url' ? $('#bm-link', el).value.trim() : null,
        pin_codes: [...pins], is_active: $('#bm-active', el).checked,
        starts_at: start ? new Date(start).toISOString() : null, ends_at: end ? new Date(end).toISOString() : null,
      };
      if (!payload.image_url) { err.textContent = 'Upload an image or paste an image URL.'; err.classList.remove('hidden'); return; }
      try {
        await api(existing ? `/admin/banners/${existing.id}` : '/admin/banners', { method: existing ? 'PUT' : 'POST', body: payload });
        toast(existing ? 'Banner updated' : 'Banner published to the app');
        m.close(); onSaved();
      } catch (ex) { err.textContent = ex.message; err.classList.remove('hidden'); }
    }));
    syncAction(); paintPins(); paintPreview();
  }

  // ------------------------------------------------------------------ service areas
  // Leaflet + OpenStreetMap tiles: free, and loaded only when this page opens.
  const LEAFLET = {
    css: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='],
    js: ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='],
  };
  let leafletLoading = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    leafletLoading = leafletLoading || new Promise((resolve, reject) => {
      const css = document.createElement('link');
      Object.assign(css, { rel: 'stylesheet', href: LEAFLET.css[0], integrity: LEAFLET.css[1], crossOrigin: '' });
      document.head.appendChild(css);
      const js = document.createElement('script');
      Object.assign(js, { src: LEAFLET.js[0], integrity: LEAFLET.js[1], crossOrigin: '' });
      js.onload = () => resolve(window.L);
      js.onerror = () => { leafletLoading = null; js.remove(); reject(new Error('Could not load the map. Check your internet connection and reload.')); };
      document.head.appendChild(js);
    });
    return leafletLoading;
  }

  const ZONE_STYLE = {
    live: { color: '#4F46E5', weight: 2, fillColor: '#4F46E5', fillOpacity: 0.14 },
    off: { color: '#94A3B8', weight: 2, dashArray: '6 6', fillColor: '#94A3B8', fillOpacity: 0.06 },
    draft: { color: '#EA580C', weight: 2, dashArray: '4 6', fillColor: '#EA580C', fillOpacity: 0.1 },
  };
  const MODE_HINT = {
    shop: 'Click the map where your shop is.',
    circle: 'Click the centre of the new circular area.',
    draw: 'Click around the area you deliver to. Add at least 3 points, then press Finish.',
    test: 'Click any spot to see what a customer there would see.',
  };
  let areasMap = null;

  async function renderAreas(root) {
    if (areasMap) { areasMap.remove(); areasMap = null; }
    root.innerHTML = `<div class="areas-layout"><div class="card map-card"><div class="sk" style="height:560px;border-radius:0"></div></div><div class="areas-side">${'<div class="card card-pad"><div class="sk" style="width:60%"></div><div class="sk" style="margin-top:12px"></div></div>'.repeat(3)}</div></div>`;
    const [L, data] = await Promise.all([loadLeaflet(), api('/admin/delivery')]);
    let { settings, zones } = data;
    let mode = null;
    let draft = [];
    const layers = {};

    root.innerHTML = `
      <div class="card pause-card ${settings.paused ? 'is-paused' : ''}" id="pause-card">
        <div class="pause-row">
          <div class="pause-icon">${settings.paused ? ICONS.clock : ICONS.box}</div>
          <div style="flex:1">
            <h3 id="pause-title">${settings.paused ? 'New orders are paused' : 'Accepting orders'}</h3>
            <p class="muted tiny" style="margin:2px 0 0" id="pause-sub">${settings.paused ? 'Customers can browse and check prices, but can’t place orders.' : 'Turn this off if the printer is down, on holidays, or when you’re overloaded.'}</p>
          </div>
          <label class="switch" title="Accepting orders"><input type="checkbox" id="accepting" ${settings.paused ? '' : 'checked'} /><span></span></label>
        </div>
        <form class="pause-msg ${settings.paused ? '' : 'hidden'}" id="pause-form">
          <label style="flex:1">Message customers see<input id="pause-msg" maxlength="200" placeholder="We’re back tomorrow at 9 am!" value="${esc(settings.pause_message || '')}" /></label>
          <button class="btn btn-brand" type="submit" id="pause-save">Save message</button>
        </form>
      </div>
      <div class="areas-layout">
        <div class="card map-card">
          <div class="map-bar hidden" id="map-bar"><span id="map-hint"></span><span class="map-bar-actions" id="map-actions"></span></div>
          <div id="areas-map" aria-label="Delivery areas map"></div>
        </div>
        <div class="areas-side">
          <div class="card card-pad side-block">
            <div class="side-title">${ICONS.pin}<b>Shop location</b></div>
            <p class="muted tiny" id="shop-text"></p>
            <button class="btn btn-soft btn-sm" id="set-shop">Set on map</button>
          </div>
          <div class="card card-pad side-block">
            <div class="side-title">${ICONS.plus}<b>Add a delivery area</b></div>
            <div class="add-grid">
              <button class="btn btn-ghost" id="add-circle"><span class="glyph glyph-circle"></span>Circle</button>
              <button class="btn btn-ghost" id="add-draw"><span class="glyph glyph-poly"></span>Draw shape</button>
            </div>
            <button class="btn btn-soft btn-sm" id="test-spot">${ICONS.search} Test a spot</button>
          </div>
          <div class="card">
            <div class="card-head"><h3>Delivery areas</h3><span class="muted tiny" id="zone-count"></span></div>
            <div id="zone-list" class="zone-list"></div>
          </div>
        </div>
      </div>`;

    // ---------------------------------------------------------------- map
    // Leaflet only attaches layers once the map has a view, and circles need a
    // map to measure their bounds, so start on India and let fitAll() zoom in.
    const map = L.map($('#areas-map', root), { zoomControl: true, attributionControl: true }).setView([22.5, 79], 5);
    areasMap = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    }).addTo(map);
    const zoneLayer = L.layerGroup().addTo(map);
    const draftLayer = L.layerGroup().addTo(map);
    let shopMarker = null;
    const shopIcon = L.divIcon({ className: 'shop-pin', html: `<span>${ICONS.box}</span>`, iconSize: [34, 34], iconAnchor: [17, 34] });

    function drawShop() {
      shopMarker?.remove();
      shopMarker = null;
      const has = settings.shop_lat != null;
      $('#shop-text', root).textContent = has ? `${settings.shop_lat.toFixed(5)}, ${settings.shop_lng.toFixed(5)}` : 'Not set yet. Setting it lets you add a circle around your shop in one click.';
      $('#set-shop', root).textContent = has ? 'Move on map' : 'Set on map';
      if (has) shopMarker = L.marker([settings.shop_lat, settings.shop_lng], { icon: shopIcon, title: 'Your shop' }).addTo(map).bindTooltip('Your shop');
    }

    function drawZones() {
      zoneLayer.clearLayers();
      zones.forEach((z) => {
        const style = z.is_active ? ZONE_STYLE.live : ZONE_STYLE.off;
        const layer = z.kind === 'circle'
          ? L.circle([z.center_lat, z.center_lng], { radius: z.radius_km * 1000, ...style })
          : L.polygon(z.points, style);
        layer.bindTooltip(`${esc(z.name)}${z.is_active ? '' : ' (off)'}`, { sticky: true });
        layer.addTo(zoneLayer);
        layers[z.id] = layer;
      });
      const live = zones.filter((z) => z.is_active).length;
      $('#zone-count', root).textContent = zones.length ? `${live} live · ${zones.length} total` : '';
      renderZoneList();
    }

    function fitAll() {
      const bounds = L.latLngBounds([]);
      Object.values(layers).forEach((l) => { if (zoneLayer.hasLayer(l)) bounds.extend(l.getBounds()); });
      if (settings.shop_lat != null) bounds.extend([settings.shop_lat, settings.shop_lng]);
      if (bounds.isValid()) map.fitBounds(bounds.pad(0.15), { maxZoom: 15 });
      else map.setView([22.5, 79], 5); // India
    }

    function zoneSummary(z) {
      return z.kind === 'circle' ? `Circle · ${Number(z.radius_km).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km radius` : `Drawn shape · ${z.points.length} points`;
    }

    function renderZoneList() {
      const list = $('#zone-list', root);
      if (!zones.length) {
        list.innerHTML = emptyState(ICONS.pin, 'No delivery areas yet', 'Until you add one, customers can browse and check prices but can’t order.');
        return;
      }
      list.innerHTML = zones.map((z) => `
        <div class="zone-row ${z.is_active ? '' : 'off'}" data-zone="${z.id}">
          <button class="zone-main" data-focus title="Show on map">
            <span class="zone-swatch ${z.kind}"></span>
            <span><b>${esc(z.name)}</b><small>${esc(zoneSummary(z))}</small></span>
          </button>
          <label class="switch" title="${z.is_active ? 'Live' : 'Off'}"><input type="checkbox" data-live ${z.is_active ? 'checked' : ''} /><span></span></label>
          <button class="icon-btn" data-edit aria-label="Edit ${esc(z.name)}">${ICONS.edit}</button>
          <button class="icon-btn danger" data-del aria-label="Delete ${esc(z.name)}">${ICONS.trash}</button>
        </div>`).join('');
      $$('[data-zone]', list).forEach((row) => {
        const z = zones.find((x) => x.id === Number(row.dataset.zone));
        $('[data-focus]', row).addEventListener('click', () => { map.fitBounds(layers[z.id].getBounds().pad(0.2), { maxZoom: 16 }); layers[z.id].openTooltip(); });
        $('[data-live]', row).addEventListener('change', async (e) => {
          try {
            const saved = await api(`/admin/zones/${z.id}`, { method: 'PUT', body: { ...z, is_active: e.target.checked } });
            Object.assign(z, saved); drawZones();
            toast(`${z.name} is ${z.is_active ? 'live' : 'off'}`);
          } catch (ex) { e.target.checked = !e.target.checked; toast(ex.message, 'error'); }
        });
        $('[data-edit]', row).addEventListener('click', () => zoneModal(z));
        $('[data-del]', row).addEventListener('click', async () => {
          if (!(await confirmDialog(`Customers inside “${z.name}” won’t be able to order unless another area covers them.`))) return;
          try { await api(`/admin/zones/${z.id}`, { method: 'DELETE' }); zones = zones.filter((x) => x.id !== z.id); delete layers[z.id]; drawZones(); toast(`${z.name} deleted`); } catch (ex) { toast(ex.message, 'error'); }
        });
      });
    }

    // ---------------------------------------------------------------- modes
    function setMode(next) {
      mode = next;
      draft = [];
      draftLayer.clearLayers();
      map.closePopup();
      $('#areas-map', root).classList.toggle('picking', Boolean(mode));
      $$('#set-shop, #add-circle, #add-draw, #test-spot', root).forEach((b) => b.classList.remove('active'));
      const active = { shop: '#set-shop', circle: '#add-circle', draw: '#add-draw', test: '#test-spot' }[mode];
      if (active) $(active, root).classList.add('active');
      paintBar();
    }

    function paintBar() {
      const bar = $('#map-bar', root);
      bar.classList.toggle('hidden', !mode);
      if (!mode) return;
      $('#map-hint', root).textContent = mode === 'draw' && draft.length ? `${draft.length} point${draft.length === 1 ? '' : 's'} added. ${draft.length < 3 ? `Add ${3 - draft.length} more.` : 'Press Finish when the shape is right.'}` : MODE_HINT[mode];
      $('#map-actions', root).innerHTML = `
        ${mode === 'draw' && draft.length ? '<button class="btn btn-ghost btn-sm" id="draw-undo">Undo</button>' : ''}
        ${mode === 'draw' ? `<button class="btn btn-brand btn-sm" id="draw-finish" ${draft.length < 3 ? 'disabled' : ''}>Finish</button>` : ''}
        <button class="btn btn-ghost btn-sm" id="mode-cancel">${mode === 'test' ? 'Done' : 'Cancel'}</button>`;
      $('#mode-cancel', root).addEventListener('click', () => setMode(null));
      $('#draw-undo', root)?.addEventListener('click', () => { draft.pop(); paintDraft(); });
      $('#draw-finish', root)?.addEventListener('click', () => zoneModal(null, { kind: 'polygon', points: draft.slice() }));
    }

    function paintDraft() {
      draftLayer.clearLayers();
      if (draft.length >= 2) L.polygon(draft, ZONE_STYLE.draft).addTo(draftLayer);
      draft.forEach((p) => L.circleMarker(p, { radius: 5, color: '#EA580C', fillColor: '#fff', fillOpacity: 1, weight: 2 }).addTo(draftLayer));
      paintBar();
    }

    async function saveSettings(patch, message) {
      const saved = await api('/admin/delivery/settings', { method: 'PUT', body: { shop_lat: settings.shop_lat, shop_lng: settings.shop_lng, paused: settings.paused, pause_message: settings.pause_message, ...patch } });
      settings = saved;
      if (message) toast(message);
      return saved;
    }

    async function testSpot(latlng) {
      const popup = L.popup({ className: 'test-popup' }).setLatLng(latlng).setContent('<div class="sk" style="width:160px"></div>').openOn(map);
      try {
        const r = await api('/serviceability/location', { method: 'POST', body: { latitude: latlng.lat, longitude: latlng.lng } });
        const cls = r.serviceable ? 'ok' : r.reason === 'paused' ? 'paused' : 'no';
        popup.setContent(`<div class="test-result ${cls}"><b>${esc(r.title)}</b><span>${esc(r.zone_name ? `${r.zone_name} · ` : '')}${esc(r.message)}</span></div>`);
      } catch (ex) { popup.setContent(`<div class="test-result no"><b>Check failed</b><span>${esc(ex.message)}</span></div>`); }
    }

    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      if (mode === 'shop') {
        try { await saveSettings({ shop_lat: lat, shop_lng: lng }, 'Shop location saved'); drawShop(); setMode(null); } catch (ex) { toast(ex.message, 'error'); }
      } else if (mode === 'circle') {
        setMode(null);
        zoneModal(null, { kind: 'circle', center_lat: lat, center_lng: lng });
      } else if (mode === 'draw') {
        draft.push([lat, lng]);
        paintDraft();
      } else if (mode === 'test') {
        testSpot(e.latlng);
      }
    });

    // ---------------------------------------------------------------- create / edit
    function zoneModal(zone, shape = null) {
      const z = zone || { name: '', is_active: true, ...shape };
      const isCircle = z.kind === 'circle';
      const m = openModal({
        title: zone ? `Edit ${zone.name}` : isCircle ? 'New circular area' : 'New drawn area',
        body: `<label>Area name<input id="zm-name" maxlength="80" placeholder="${isCircle ? 'Within 5 km of the shop' : 'Campus & Sector 21'}" value="${esc(z.name)}" /></label>
          ${isCircle ? `<label>Radius <span class="field-hint">in km, up to 50</span><input id="zm-radius" type="number" min="0.1" max="50" step="0.1" value="${esc(z.radius_km ?? 5)}" /></label>` : `<p class="muted tiny" style="margin:0">${z.points.length} points. ${zone ? 'To change the shape, delete this area and draw it again.' : ''}</p>`}
          <label style="display:flex;align-items:center;justify-content:space-between;flex-direction:row">Live now<span class="switch"><input type="checkbox" id="zm-live" ${z.is_active ? 'checked' : ''} /><span></span></span></label>`,
        foot: `<button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-brand" id="zm-save">${zone ? 'Save' : 'Add area'}</button>`,
      });
      // live preview of the circle while the radius changes
      let preview = null;
      if (isCircle && !zone) {
        const paint = () => {
          preview?.remove();
          const km = Number($('#zm-radius', m.el).value);
          if (km > 0) { preview = L.circle([z.center_lat, z.center_lng], { radius: km * 1000, ...ZONE_STYLE.draft }).addTo(draftLayer); map.fitBounds(preview.getBounds().pad(0.2)); }
        };
        $('#zm-radius', m.el).addEventListener('input', debounce(paint, 200));
        paint();
      }
      new MutationObserver((_, obs) => { if (!m.el.isConnected) { obs.disconnect(); preview?.remove(); } }).observe($('#modal-root'), { childList: true });
      $('#zm-save', m.el).addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
        const body = { ...z, name: $('#zm-name', m.el).value.trim(), is_active: $('#zm-live', m.el).checked };
        if (isCircle) body.radius_km = Number($('#zm-radius', m.el).value);
        try {
          const saved = await api(zone ? `/admin/zones/${zone.id}` : '/admin/zones', { method: zone ? 'PUT' : 'POST', body });
          if (zone) Object.assign(zone, saved); else zones.push(saved);
          m.close();
          setMode(null);
          drawZones();
          if (!zone) map.fitBounds(layers[saved.id].getBounds().pad(0.2), { maxZoom: 15 });
          toast(zone ? 'Area updated' : `${saved.name} added${saved.is_active ? ' and live' : ''}`);
        } catch (ex) { toast(ex.message, 'error'); }
      }));
    }

    $('#set-shop', root).addEventListener('click', () => setMode(mode === 'shop' ? null : 'shop'));
    $('#add-draw', root).addEventListener('click', () => setMode(mode === 'draw' ? null : 'draw'));
    $('#test-spot', root).addEventListener('click', () => setMode(mode === 'test' ? null : 'test'));
    $('#add-circle', root).addEventListener('click', () => {
      if (settings.shop_lat != null) { setMode(null); zoneModal(null, { kind: 'circle', center_lat: settings.shop_lat, center_lng: settings.shop_lng }); }
      else setMode(mode === 'circle' ? null : 'circle');
    });

    // ---------------------------------------------------------------- pause switch
    function paintPause() {
      const p = settings.paused;
      $('#pause-card', root).classList.toggle('is-paused', p);
      $('.pause-icon', root).innerHTML = p ? ICONS.clock : ICONS.box;
      $('#pause-title', root).textContent = p ? 'New orders are paused' : 'Accepting orders';
      $('#pause-sub', root).textContent = p ? 'Customers can browse and check prices, but can’t place orders.' : 'Turn this off if the printer is down, on holidays, or when you’re overloaded.';
      $('#pause-form', root).classList.toggle('hidden', !p);
    }
    $('#accepting', root).addEventListener('change', async (e) => {
      try {
        await saveSettings({ paused: !e.target.checked }, e.target.checked ? 'Taking orders again' : 'New orders paused');
        paintPause();
        if (settings.paused) $('#pause-msg', root).focus();
      } catch (ex) { e.target.checked = !e.target.checked; toast(ex.message, 'error'); }
    });
    $('#pause-form', root).addEventListener('submit', (e) => {
      e.preventDefault();
      withBusy($('#pause-save', root), async () => {
        try { await saveSettings({ pause_message: $('#pause-msg', root).value.trim() || null }, 'Message saved'); } catch (ex) { toast(ex.message, 'error'); }
      });
    });

    drawShop();
    drawZones();
    fitAll();
    setTimeout(() => map.invalidateSize(), 50);
  }

  // ------------------------------------------------------------------ services
  function rateLabel(key) {
    const map = { bw: 'B&W', a3: 'A3', a5: 'A5', a6: 'A6', id: 'ID card', pct: '%', ocr: 'OCR', '4x6': '4×6', '5x7': '5×7', a4: 'A4', color: 'colour', qr: 'QR' };
    return key.split('_').map((w) => map[w] || w).join(' ').replace(/^./, (c) => c.toUpperCase()).replace(' %', ' (%)');
  }
  async function renderServices(root) {
    root.innerHTML = `<div class="service-grid">${Array.from({ length: 4 }, () => '<div class="card card-pad"><div class="sk" style="width:50%;height:20px"></div><div class="sk" style="margin-top:14px"></div><div class="sk" style="margin-top:10px;width:70%"></div></div>').join('')}</div>`;
    serviceCache = null;
    const services = await getServices();
    root.innerHTML = `<div class="service-grid">${services.map((s) => `
      <form class="card service-card" data-slug="${esc(s.slug)}">
        <div class="card-head"><span class="service-icon">${SERVICE_ICONS[s.slug] || ICONS.box}</span><div style="flex:1"><h3>${esc(s.name)}</h3><span class="tiny muted">${s.upload_kind === 'pdf' ? 'PDF upload' : s.upload_kind === 'image' ? 'Photo upload' : s.upload_kind === 'any' ? 'PDF or photo upload' : 'Doorstep pickup'}</span></div>
          <label class="switch" title="Offered in app"><input type="checkbox" name="is_active" ${s.is_active ? 'checked' : ''} /><span></span></label></div>
        <div class="card-pad grid" style="gap:12px">
          <div class="field-row"><label>Name<input name="name" value="${esc(s.name)}" /></label><label>Badge <span class="field-hint">optional</span><input name="badge" value="${esc(s.badge || '')}" placeholder="New" /></label></div>
          <label>Tagline<input name="tagline" value="${esc(s.tagline)}" /></label>
          <div class="section-title" style="margin:6px 0 0">Rates</div>
          <div class="rates">${Object.entries(s.pricing).map(([k, v]) => `<label class="rate">${esc(rateLabel(k))}<span class="rs ${k.endsWith('_pct') ? 'pct' : k.endsWith('multiplier') ? 'x' : ''}"><input type="number" min="0" step="0.5" name="rate:${esc(k)}" value="${esc(v)}" /></span></label>`).join('')}</div>
          <button class="btn btn-brand" type="submit">Save ${esc(s.name)}</button>
        </div>
      </form>`).join('')}</div>`;
    $$('form[data-slug]', root).forEach((form) => form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const pricing = {};
      for (const [k, v] of fd.entries()) if (k.startsWith('rate:')) pricing[k.slice(5)] = Number(v);
      const svc = services.find((s) => s.slug === form.dataset.slug);
      withBusy($('button[type=submit]', form), async () => {
        try {
          await api(`/admin/services/${form.dataset.slug}`, { method: 'PUT', body: { name: fd.get('name'), tagline: fd.get('tagline'), badge: fd.get('badge') || null, is_active: form.is_active.checked, sort_order: services.indexOf(svc) + 1, pricing } });
          serviceCache = null;
          toast(`${fd.get('name')} saved`);
        } catch (ex) { toast(ex.message, 'error'); }
      });
    }));
  }

  // ------------------------------------------------------------------ users
  async function renderUsers(root) {
    root.innerHTML = `<div class="toolbar"><div class="search">${ICONS.search}<input id="user-q" placeholder="Search name, email or phone" /></div></div>
      <div class="card"><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>Sign-in</th><th>Orders</th><th>Addresses</th><th>Joined</th><th>Admin</th></tr></thead><tbody id="user-body">${skeletonRows(7)}</tbody></table></div></div>`;
    const load = async (q = '') => {
      const users = await api(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      const body = $('#user-body', root);
      body.innerHTML = users.length ? users.map((u) => `<tr>
        <td><div style="display:flex;gap:10px;align-items:center"><span class="avatar">${esc((u.full_name || u.email)[0].toUpperCase())}</span><div><div class="cell-main">${esc(u.full_name || '—')}</div><div class="cell-sub">${esc(u.email)}</div></div></div></td>
        <td class="num">${esc(u.phone || '—')}</td><td>${u.google ? badge('confirmed', 'Google') : badge('pending', 'Email')}</td>
        <td class="num cell-main">${u.orders}</td><td class="num">${u.addresses}</td><td class="cell-sub">${fmtDate(u.created_at)}</td>
        <td><label class="switch"><input type="checkbox" data-admin="${u.id}" ${u.is_admin ? 'checked' : ''} /><span></span></label></td></tr>`).join('')
        : `<tr><td colspan="7">${emptyState(ICONS.users, 'No customers found', 'Sign-ups from the app show up here.')}</td></tr>`;
      $$('[data-admin]', body).forEach((input) => input.addEventListener('change', async () => {
        try { await api(`/admin/users/${input.dataset.admin}`, { method: 'PATCH', body: { is_admin: input.checked } }); toast(input.checked ? 'Admin access granted' : 'Admin access removed'); } catch (ex) { input.checked = !input.checked; toast(ex.message, 'error'); }
      }));
    };
    $('#user-q', root).addEventListener('input', debounce((e) => load(e.target.value.trim())));
    await load();
  }

  boot();
})();
