/* ============================================================
   Tech Defenders OS — Embedded WhatsApp Workspace
   Workspace · Connection Centre · Contacts (CRM-Synced) · Reminders
   Templates · AI Assistant (EN/HI/GU) · Logs & Analytics · Settings
   + Universal Share to WhatsApp Composer (Core.WhatsAppShare)
   Everything except the clearly-labelled optional external launch
   stays inside Tech Defenders OS.
   ============================================================ */
'use strict';

window.Pages = window.Pages || {};

(function () {
  const WA = {
    activePhone: '',
    activeContact: null,
    conversations: [],
    messages: [],
    serviceWindow: null,
    consentStatus: 'unknown',
    showProfile: false,
    pendingAttachment: null,
    sendMode: '',
    settings: null,
    mediaRecorder: null,
    mediaChunks: [],
    recTimer: null,
    recStart: 0,
    aiResult: '',
    convFilter: 'all',
    msgQuery: '',
    profileData: null,
    profilePhone: '',
    pollTimer: null,
    emojiOpen: false
  };

  const EMOJIS = ['😀', '😁', '😂', '🙂', '😉', '😊', '😍', '😎', '🤝', '👍', '👏', '🙏', '💪', '👌',
    '🎉', '✅', '❌', '⚠️', '❗', '❓', '💡', '📌', '📎', '📄', '📦', '🚚', '🧾', '💰', '💳', '📅',
    '⏰', '🔔', '📞', '📱', '✉️', '🏢', '🛠️', '🔧', '🖥️', '🔒', '🌐', '📍', '❤️', '⭐', '🔥'];

  function esc(v) { return Core.esc(v == null ? '' : v); }
  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString([], { day: '2-digit', month: 'short' });
  }
  function fmtDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return isNaN(d.getTime()) ? '—' : d.toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function initials(name) {
    return String(name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
  }
  function normalizeDigits(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.length === 10) d = '91' + d;
    return d;
  }
  function escReg(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  /* ---------------- Permissions (RBAC, same names as backend) ---------------- */
  function waCan(action) {
    return Core.can('whatsapp', action) || Core.can('communication', action);
  }
  function waCanSend() { return waCan('create'); }
  function waCanEdit() { return waCan('edit'); }
  function waCanDelete() { return waCan('delete'); }
  function waIsAdmin() {
    return Core.can('admin', 'edit') || Core.can('whatsapp', 'approve');
  }

  function statusTick(msg) {
    if (msg.direction !== 'outbound') return '';
    if (msg.status === 'read') return '<span class="wa-tick-read" title="Read (provider webhook)">&#10003;&#10003;</span>';
    if (msg.status === 'delivered') return '<span title="Delivered (provider webhook)">&#10003;&#10003;</span>';
    if (['sent', 'accepted'].includes(msg.status)) return '<span title="Accepted by provider">&#10003;</span>';
    if (msg.status === 'failed') return '<span class="wa-tick-fail" title="Failed">!</span>';
    if (msg.status === 'opened_in_whatsapp') return '<span title="Handed off to WhatsApp Web by the user">&#8599;</span>';
    if (msg.status === 'prepared') return '<span class="wa-tick-prepared" title="Prepared inside Tech Defenders One — not sent externally">prepared</span>';
    if (msg.status === 'draft') return '<span title="Draft">draft</span>';
    return '';
  }
  function modeLabel(m) {
    if (m.mode === 'cloud_api') return 'Cloud API';
    if (m.mode === 'manual_link') return 'Prepared';
    if (m.mode === 'note') return 'Note';
    if (m.mode === 'draft') return 'Draft';
    return '';
  }

  /* Explicit, user-clicked external launch only. Never called automatically. */
  function openOfficialWebWindow(url) {
    const target = url || 'https://web.whatsapp.com/';
    const win = window.open(target, 'td_whatsapp_web', 'noopener,noreferrer,width=1240,height=840');
    if (!win) toast('Popup blocked', 'Allow popups for this site or use the direct link button.', 'warning');
  }

  async function copyText(text, label = 'Copied') {
    try { await navigator.clipboard.writeText(text); toast(label, 'Copied to clipboard.', 'success'); }
    catch (_) { toast('Copy failed', 'Select the text and press Ctrl+C.', 'warning'); }
  }

  function stopPolling() {
    if (WA.pollTimer) { clearInterval(WA.pollTimer); WA.pollTimer = null; }
  }

  function kpiRowHtml(kpis, settings) {
    const configured = Boolean(settings && settings.configured);
    return `<div class="grid-kpi" style="margin-bottom:14px">
      ${Core.kpi('Contacts', kpis.contacts || 0, 'Synced with CRM (deduplicated)')}
      ${Core.kpi('Unread Inbound', kpis.unread || 0, 'Messages received via webhook')}
      ${Core.kpi('Reminders Due', kpis.remindersDue || 0, `${kpis.remindersPending || 0} pending total`)}
      ${Core.kpi('Cloud API', configured ? 'Configured' : 'Not set up', configured ? 'Official Meta Graph API' : 'Prepare in app · no provider connected')}
    </div>`;
  }

  /* ---------------- Browser Notification Poller ---------------- */
  window.WhatsAppNotif = {
    started: false,
    shownIds: new Set(),
    prefs: null,
    prefsAt: 0,
    start() {
      if (this.started) return;
      this.started = true;
      this.check();
      setInterval(() => this.check(), 30000);
    },
    async loadPrefs() {
      if (this.prefs && Date.now() - this.prefsAt < 60000) return this.prefs;
      try {
        const r = await Core.get('/whatsapp/preferences');
        this.prefs = r.preferences || {};
        this.prefsAt = Date.now();
      } catch (_) { /* keep previous */ }
      return this.prefs || {};
    },
    async check() {
      if (!Core.state.user || !(Core.can('whatsapp', 'view') || Core.can('communication', 'view'))) return;
      try {
        const d = await Core.get('/dashboard/notifications');
        Core.updateNotifBadgeCount(d.unread);
        const prefs = await this.loadPrefs();
        const browserAllowed = prefs.browserNotifications !== false;
        const allowBrowser = browserAllowed && 'Notification' in window && Notification.permission === 'granted';
        const categoryAllowed = n => {
          if (n.category === 'whatsappInbound') return prefs.notifyInbound !== false;
          if (n.category === 'whatsappDeliveryFailed') return prefs.notifyFailures !== false;
          if (n.category === 'whatsappReminder') return prefs.notifyUpcoming !== false;
          if (n.category === 'whatsappScheduled') return prefs.notifyScheduled !== false;
          return true;
        };
        for (const n of (d.notifications || []).slice(0, 8)) {
          if (n.read || this.shownIds.has(n.id)) continue;
          if (['whatsappReminder', 'whatsappInbound', 'whatsappDeliveryFailed', 'whatsappScheduled'].includes(n.category)) {
            if (!categoryAllowed(n)) continue;
            this.shownIds.add(n.id);
            if (allowBrowser) {
              try {
                const bn = new Notification(n.title, { body: n.body || '', icon: '/assets/tech-defenders-logo.webp' });
                bn.onclick = () => { window.focus(); if (n.link) location.hash = n.link; bn.close(); };
              } catch (_) {}
            }
          }
        }
      } catch (_) {}
    },
    invalidatePrefs() { this.prefsAt = 0; },
    async requestPermission() {
      if (!('Notification' in window)) return toast('Not supported', 'This browser does not support desktop notifications.', 'warning');
      const perm = await Notification.requestPermission();
      toast('Browser notifications', perm === 'granted' ? 'Enabled for reminders & alerts.' : 'Permission ' + perm + '.', perm === 'granted' ? 'success' : 'info');
      return perm;
    }
  };

  /* ---------------- Share context (session + server-persisted) ---------------- */
  function getPendingShare() {
    if (WA.pendingShare) return WA.pendingShare;
    try {
      const raw = sessionStorage.getItem('td_wa_pending_share');
      if (raw) { WA.pendingShare = JSON.parse(raw); return WA.pendingShare; }
    } catch (_) {}
    return null;
  }
  function setPendingShare(ctx) {
    WA.pendingShare = ctx || null;
    try {
      if (ctx) sessionStorage.setItem('td_wa_pending_share', JSON.stringify(ctx));
      else sessionStorage.removeItem('td_wa_pending_share');
    } catch (_) {}
  }
  async function clearPendingShare() {
    setPendingShare(null);
    try { await Core.post('/whatsapp/share/clear', {}); } catch (_) {}
  }

  /* ---------------- 1. WORKSPACE (#/whatsapp/inbox) ---------------- */
  async function renderInbox(queryPhone) {
    stopPolling();
    if (!getPendingShare() && String(location.hash || '').includes('share=1')) {
      try {
        const r = await Core.get('/whatsapp/share/restore?refresh=1');
        if (r && r.ctx) setPendingShare(r.ctx);
      } catch (_) {}
    }
    const shareCtx = getPendingShare();
    if (queryPhone) WA.activePhone = normalizeDigits(queryPhone);
    else if (shareCtx && shareCtx.phone) WA.activePhone = normalizeDigits(shareCtx.phone);

    const content = document.getElementById('content');
    let ov, convs;
    try {
      [ov, convs] = await Promise.all([
        Core.get('/whatsapp/overview'),
        Core.get('/whatsapp/conversations')
      ]);
    } catch (e) {
      content.innerHTML = `${Core.pageHead('WhatsApp Workspace', 'Embedded workspace inside Tech Defenders One')}
        <div class="card card-pad"><div class="wa-empty"><b>Could not load WhatsApp workspace</b><p>${esc(e.message)}</p></div></div>`;
      return;
    }
    WA.settings = ov.settings;
    WA.conversations = convs.conversations || [];
    if (!WA.sendMode) WA.sendMode = (ov.settings && ov.settings.configured) ? 'cloud_api' : 'manual_link';
    if (!WA.activePhone && WA.conversations.length) {
      const firstVisible = WA.conversations.find(c => !c.archived);
      if (firstVisible) WA.activePhone = firstVisible.phone;
    }
    if (WA.activePhone && !WA.activeContact) {
      WA.activeContact = WA.conversations.find(c => c.phone === WA.activePhone) || null;
    }

    content.innerHTML = `${Core.pageHead('WhatsApp Workspace', 'Embedded WhatsApp workspace · All activity stays inside Tech Defenders One',
      `${waCanSend() ? `<button class="btn btn-outline" id="wa-new-contact-btn" onclick="Pages.waOpenNewContactDrawer()">+ Contact</button>
       <button class="btn btn-outline" id="wa-new-reminder-btn" onclick="Pages.waOpenReminderDrawer({phone: '${esc(WA.activePhone)}'})">+ Reminder</button>` : ''}
       <a class="btn btn-outline" href="#/whatsapp/web">Connection Centre</a>`)}
      ${kpiRowHtml(ov.kpis, ov.settings)}
      <div class="wa-shell ${WA.showProfile ? 'has-profile' : ''} ${(WA.activePhone || shareCtx) && window.innerWidth <= 780 ? 'thread-open' : ''}" id="wa-shell">
        <aside class="wa-list-pane">
          <div class="wa-list-head">
            <div class="wa-list-head-top"><b>Conversations</b><small class="muted" id="wa-conv-count"></small></div>
            <input class="wa-search" id="wa-conv-search" type="search" placeholder="Search conversations, phone, company..." aria-label="Search WhatsApp conversations">
            <div class="wa-filter-row" id="wa-conv-filters">
              <button type="button" class="chip" data-wa-filter="all">All</button>
              <button type="button" class="chip" data-wa-filter="unread">Unread</button>
              <button type="button" class="chip" data-wa-filter="recent">Recent</button>
              <button type="button" class="chip" data-wa-filter="archived">Archived</button>
              <button type="button" class="chip is-disabled" disabled title="Groups are not supported by the official WhatsApp Business Cloud API integration">Groups</button>
            </div>
          </div>
          <div class="wa-conv-scroll" id="wa-conv-list"></div>
        </aside>
        <section class="wa-thread-pane" id="wa-thread-pane"></section>
        ${WA.showProfile ? `<aside class="wa-profile-pane" id="wa-profile-pane"></aside>` : ''}
      </div>`;

    paintConvChips();
    paintConversationList('');
    document.getElementById('wa-conv-search').addEventListener('input', e => paintConversationList(e.target.value));
    document.querySelectorAll('#wa-conv-filters [data-wa-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        WA.convFilter = btn.dataset.waFilter;
        paintConvChips();
        paintConversationList(document.getElementById('wa-conv-search')?.value || '');
      });
    });
    if (WA.activePhone) await loadThread(WA.activePhone);
    else if (shareCtx) {
      WA.activeContact = { name: shareCtx.contactName || 'Select Recipient', phone: '', displayPhone: 'Choose below', category: 'Share' };
      WA.messages = [];
      paintThread();
    } else paintEmptyThread();
    window.WhatsAppNotif.start();
    startInboxPolling();
  }

  function startInboxPolling() {
    stopPolling();
    WA.pollTimer = setInterval(async () => {
      if (document.hidden || !String(location.hash || '').startsWith('#/whatsapp')) return;
      try {
        const convs = await Core.get('/whatsapp/conversations');
        WA.conversations = convs.conversations || [];
        paintConvChips();
        paintConversationList(document.getElementById('wa-conv-search')?.value || '');
        if (WA.activePhone && document.getElementById('wa-thread-pane')) {
          const data = await Core.get('/whatsapp/messages?phone=' + encodeURIComponent(WA.activePhone));
          WA.messages = data.messages || [];
          WA.serviceWindow = data.serviceWindow;
          WA.consentStatus = data.consentStatus;
          const c = WA.conversations.find(x => x.phone === WA.activePhone);
          if (c) WA.activeContact = c;
          paintMessages(true);
          if (WA.showProfile) loadProfile(WA.activePhone, true);
        }
      } catch (_) {}
    }, 12000);
  }

  function paintConvChips() {
    const all = WA.conversations;
    const week = Date.now() - 7 * 86400000;
    const counts = {
      all: all.filter(c => !c.archived).length,
      unread: all.filter(c => !c.archived && c.unreadCount > 0).length,
      recent: all.filter(c => !c.archived && c.lastCommunicationAt && new Date(c.lastCommunicationAt).getTime() >= week).length,
      archived: all.filter(c => c.archived).length
    };
    const labels = { all: 'All', unread: 'Unread', recent: 'Recent', archived: 'Archived' };
    document.querySelectorAll('#wa-conv-filters [data-wa-filter]').forEach(btn => {
      const key = btn.dataset.waFilter;
      btn.classList.toggle('active', key === WA.convFilter);
      btn.textContent = `${labels[key]} (${counts[key] || 0})`;
    });
    const counter = document.getElementById('wa-conv-count');
    if (counter) counter.textContent = String(counts[WA.convFilter] != null ? counts[WA.convFilter] : all.length);
  }

  function paintConversationList(q) {
    const term = String(q || '').toLowerCase().trim();
    const week = Date.now() - 7 * 86400000;
    const list = WA.conversations.filter(c => {
      if (WA.convFilter === 'archived') { if (!c.archived) return false; }
      else {
        if (c.archived) return false;
        if (WA.convFilter === 'unread' && !(c.unreadCount > 0)) return false;
        if (WA.convFilter === 'recent' && !(c.lastCommunicationAt && new Date(c.lastCommunicationAt).getTime() >= week)) return false;
      }
      return !term || `${c.name} ${c.phone} ${c.company} ${c.category} ${c.email}`.toLowerCase().includes(term);
    });
    const el = document.getElementById('wa-conv-list');
    if (!el) return;
    if (!list.length) {
      const msg = WA.convFilter === 'archived'
        ? '<b>No archived conversations</b><p>Archive a conversation from the chat header to tidy your list.</p>'
        : (WA.convFilter === 'unread'
          ? '<b>No unread conversations</b><p>Inbound messages received through a connected provider will show up here.</p>'
          : (WA.convFilter === 'recent'
            ? '<b>No recent conversations</b><p>Conversations with activity in the last 7 days appear here.</p>'
            : '<b>No contacts found</b><p>Add a CRM customer or create a new WhatsApp contact to start.</p>'));
      el.innerHTML = `<div class="wa-empty">${msg}</div>`;
      return;
    }
    el.innerHTML = list.map(c => `<button type="button" class="wa-conv ${c.phone === WA.activePhone ? 'active' : ''}" data-wa-phone="${esc(c.phone)}">
      <span class="wa-avatar">${esc(initials(c.name))}</span>
      <span class="wa-conv-mid">
        <b>${esc(c.name)}${c.archived ? ' <span class="wa-arch-tag">archived</span>' : ''}</b>
        <small>${esc((c.lastMessage && c.lastMessage.body) || c.company || c.displayPhone)}</small>
      </span>
      <span class="wa-conv-meta">
        <time>${esc(fmtTime(c.lastCommunicationAt))}</time>
        ${c.unreadCount ? `<span class="wa-unread">${c.unreadCount}</span>` : (c.windowOpen ? '<span class="badge wa-badge-ok" style="font-size:10px;padding:1px 6px">24h</span>' : '')}
      </span>
    </button>`).join('');
    el.querySelectorAll('[data-wa-phone]').forEach(btn => {
      btn.addEventListener('click', () => {
        WA.activePhone = btn.dataset.waPhone;
        WA.msgQuery = '';
        WA.profileData = null;
        WA.profilePhone = '';
        const sh = document.getElementById('wa-shell');
        if (sh) sh.classList.add('thread-open');
        paintConversationList(document.getElementById('wa-conv-search')?.value || '');
        loadThread(WA.activePhone);
      });
    });
  }

  function paintEmptyThread() {
    const tp = document.getElementById('wa-thread-pane');
    if (tp) tp.innerHTML = `<div class="wa-empty"><h3>Select a conversation</h3><p>Pick a CRM-synced contact on the left to see message history, contact details, open tickets and activity. Messages you prepare stay inside Tech Defenders One; official Cloud API sending becomes available when a provider is configured.</p><a class="btn btn-outline" href="#/whatsapp/web">Open Connection Centre</a></div>`;
  }

  async function loadThread(phone) {
    const tp = document.getElementById('wa-thread-pane');
    if (!tp) return;
    WA.activePhone = phone;
    WA.activeContact = WA.conversations.find(c => c.phone === phone) || { name: '+' + phone, phone, displayPhone: '+' + phone, category: 'WhatsApp' };
    try {
      const data = await Core.get('/whatsapp/messages?phone=' + encodeURIComponent(phone));
      WA.messages = data.messages || [];
      WA.serviceWindow = data.serviceWindow;
      WA.consentStatus = data.consentStatus;
      if (WA.activeContact.unreadCount > 0) {
        Core.post('/whatsapp/messages/mark-read', { phone }).catch(() => {});
        WA.activeContact.unreadCount = 0;
        const conv = WA.conversations.find(c => c.phone === phone);
        if (conv) conv.unreadCount = 0;
      }
      paintThread();
      if (WA.showProfile) loadProfile(phone);
    } catch (e) {
      tp.innerHTML = `<div class="wa-empty"><b>Could not load chat</b><p>${esc(e.message)}</p></div>`;
    }
  }

  function paintMessageMedia(m) {
    if (!m.attachmentId) return '';
    const inlineUrl = `/api/attachments/${encodeURIComponent(m.attachmentId)}/download?inline=1`;
    const dlUrl = `/api/attachments/${encodeURIComponent(m.attachmentId)}/download`;
    if (m.type === 'image') return `<div class="wa-msg-media"><a href="${inlineUrl}" target="_blank" rel="noopener"><img src="${inlineUrl}" alt="${esc(m.attachmentName || 'Image')}"></a></div>`;
    if (m.type === 'video') return `<div class="wa-msg-media"><video src="${inlineUrl}" controls preload="metadata"></video></div>`;
    if (m.type === 'audio') return `<div class="wa-msg-media"><audio src="${inlineUrl}" controls preload="metadata"></audio></div>`;
    return `<a class="wa-doc-card" href="${dlUrl}" target="_blank" rel="noopener"><span>&#128196;</span><span><b>${esc(m.attachmentName || 'Document')}</b><br><small>Download / Open</small></span></a>`;
  }

  function highlightEscaped(escapedText, rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return escapedText;
    const escQ = esc(q);
    try { return escapedText.replace(new RegExp(escReg(escQ), 'gi'), '<mark class="wa-hl">$&</mark>'); }
    catch (_) { return escapedText; }
  }

  function paintMessages(keepScroll) {
    const host = document.getElementById('wa-msg-list');
    if (!host) return;
    const sc = document.getElementById('wa-messages-scroll');
    const nearBottom = !sc || (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 90);
    const prevTop = sc ? sc.scrollTop : 0;
    const q = WA.msgQuery.trim();
    const all = WA.messages || [];
    const shown = q ? all.filter(m => `${m.body || ''} ${m.attachmentName || ''}`.toLowerCase().includes(q.toLowerCase())) : all;
    host.innerHTML = shown.length ? `${q ? `<div class="wa-msg-search-note">${shown.length} of ${all.length} messages match “${esc(q)}”</div>` : ''}${shown.map(m => {
      const cls = m.direction === 'inbound' ? 'is-in' : (m.direction === 'note' ? 'is-note' : 'is-out');
      const ml = modeLabel(m);
      return `<div class="wa-msg ${cls}">${paintMessageMedia(m)}<span class="wa-msg-body">${highlightEscaped(esc(m.body || ''), q)}</span><div class="wa-msg-foot">${ml ? `<span>${esc(ml)}</span>` : ''}<time title="${esc(fmtDateTime(m.createdAt))}">${esc(fmtTime(m.createdAt))}</time>${statusTick(m)}</div></div>`;
    }).join('')}` : `<div class="wa-empty"><b>${q ? 'No matching messages' : 'Start the conversation'}</b><p>${q ? 'Try a different search term.' : 'Prepare a message, attach PDF/image/video/audio, add an internal CRM note, or use AI Assist in English/Hindi/Gujarati. Nothing leaves the OS unless you explicitly choose to.'}</p></div>`;
    if (sc) sc.scrollTop = keepScroll ? prevTop : (nearBottom ? sc.scrollHeight : prevTop);
    paintPreparedCard();
  }

  function paintPreparedCard() {
    const host = document.getElementById('wa-prepared-host');
    if (!host) return;
    const latest = [...(WA.messages || [])].reverse().find(m => m.mode === 'manual_link' && m.status === 'prepared');
    if (!latest) { host.innerHTML = ''; return; }
    const att = latest.attachmentId
      ? (latest.type === 'image' || latest.type === 'video' || latest.type === 'audio'
        ? `<a class="btn btn-outline btn-sm" href="/api/attachments/${encodeURIComponent(latest.attachmentId)}/download?inline=1" target="_blank" rel="noopener">&#128206; Open ${esc(latest.attachmentName || 'attachment')}</a>`
        : `<a class="btn btn-outline btn-sm" href="/api/attachments/${encodeURIComponent(latest.attachmentId)}/download" target="_blank" rel="noopener">&#128206; Download ${esc(latest.attachmentName || 'attachment')}</a>`)
      : '';
    host.innerHTML = `<div class="wa-prepared-card" id="wa-prepared-card">
      <div class="wa-prepared-copy">
        <b>Prepared inside Tech Defenders One — not sent yet</b>
        <small>Copy the text, attach the file in WhatsApp on your device, or explicitly hand this message off to official WhatsApp Web${att ? ' (attach the downloaded file there)' : ''}.</small>
      </div>
      <div class="wa-prepared-actions">
        ${latest.body ? `<button type="button" class="btn btn-outline btn-sm" id="wa-prepared-copy">Copy text</button>` : ''}
        ${att}
        <button type="button" class="btn btn-outline btn-sm" id="wa-prepared-external" data-msg-id="${esc(latest.id)}">Open in WhatsApp Web (optional, external) &#8599;</button>
      </div>
    </div>`;
    document.getElementById('wa-prepared-copy')?.addEventListener('click', () => copyText(latest.body || '', 'Message copied'));
    document.getElementById('wa-prepared-external')?.addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const res = await Core.post(`/whatsapp/messages/${encodeURIComponent(latest.id)}/mark-opened`, {});
        openOfficialWebWindow(res.webLaunchUrl || res.launchUrl);
        await refreshActiveThread();
      } catch (e) {
        btn.disabled = false;
        toast('Could not open externally', e.message, 'error');
      }
    });
  }

  async function refreshActiveThread() {
    if (!WA.activePhone) return;
    try {
      const [data, convs] = await Promise.all([
        Core.get('/whatsapp/messages?phone=' + encodeURIComponent(WA.activePhone)),
        Core.get('/whatsapp/conversations')
      ]);
      WA.messages = data.messages || [];
      WA.serviceWindow = data.serviceWindow;
      WA.consentStatus = data.consentStatus;
      WA.conversations = convs.conversations || [];
      const c = WA.conversations.find(x => x.phone === WA.activePhone);
      if (c) WA.activeContact = c;
      paintConvChips();
      paintConversationList(document.getElementById('wa-conv-search')?.value || '');
      paintMessages();
    } catch (_) {}
  }

  function insertAtCursor(el, text) {
    if (!el) return;
    const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
    el.value = el.value.slice(0, start) + text + el.value.slice(end);
    el.selectionStart = el.selectionEnd = start + text.length;
    el.focus();
  }

  function paintModeHint() {
    const el = document.getElementById('wa-mode-hint');
    if (!el) return;
    const configured = Boolean(WA.settings && WA.settings.configured);
    if (WA.sendMode === 'cloud_api' && !configured) {
      el.innerHTML = '<span class="wa-hint-warn">Cloud API is not configured for this organization. Open Connection Centre &rarr; Cloud API Settings to connect, or prepare the message inside the OS.</span>';
    } else if (WA.sendMode === 'cloud_api') {
      el.textContent = 'Sends through the official Meta WhatsApp Cloud API. Outside the 24h customer service window only approved templates are allowed.';
    } else if (WA.sendMode === 'note') {
      el.textContent = 'Internal CRM note only — saved to the timeline and never sent to the customer.';
    } else {
      el.textContent = 'Prepared and logged inside Tech Defenders One only. Nothing is sent or opened externally automatically.';
    }
  }

  function paintThread() {
    const tp = document.getElementById('wa-thread-pane');
    if (!tp || !WA.activeContact) return;
    const c = WA.activeContact;
    const winOpen = WA.serviceWindow && WA.serviceWindow.open;
    const consentBadge = WA.consentStatus === 'opted_out'
      ? '<span class="badge wa-badge-bad">Opted Out</span>'
      : (WA.consentStatus === 'opted_in' ? '<span class="badge wa-badge-ok">Opted In</span>' : '<span class="badge">Consent: Unset</span>');
    const winBadge = winOpen
      ? `<span class="badge wa-badge-ok">24h Window Open (${WA.serviceWindow.remainingMinutes}m left)</span>`
      : '<span class="badge wa-badge-warn">Outside 24h · Template required</span>';
    const canSend = waCanSend();
    const canEdit = waCanEdit();
    const configured = Boolean(WA.settings && WA.settings.configured);

    const shareCtx = getPendingShare();
    const shareBanner = shareCtx ? `<div class="wa-share-banner" id="wa-share-banner">
        <div class="wa-share-banner-head">
          <b>&#128228; ${esc(shareCtx.title || 'Prepared Share')}</b>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-outline btn-sm" id="wa-share-ai-hi">&#10024; Hindi</button>
            <button type="button" class="btn btn-outline btn-sm" id="wa-share-ai-gu">&#10024; Gujarati</button>
            ${canSend ? '<button type="button" class="btn btn-outline btn-sm" id="wa-share-remind">Schedule Reminder</button>' : ''}
            <button type="button" class="btn btn-ghost btn-sm" id="wa-share-clear">Dismiss</button>
          </div>
        </div>
        <div class="wa-share-banner-note">Stays inside Tech Defenders One — prepare, log, then optionally hand off to WhatsApp Web from the prepared card.</div>
        <div class="wa-share-banner-row">
          <select id="wa-share-pick" style="height:34px;border-radius:99px;font-size:12px;max-width:240px" aria-label="Choose WhatsApp contact">
            <option value="">Pick contact...</option>
            ${WA.conversations.filter(x => !x.archived).map(x => `<option value="${esc(x.phone)}" ${x.phone === (shareCtx.phone || c.phone) ? 'selected' : ''}>${esc(x.name)} (${esc(x.displayPhone)})</option>`).join('')}
          </select>
          <input id="wa-share-phone" value="${esc(shareCtx.phone || c.phone || '')}" placeholder="Recipient phone (9198...)" style="height:34px;border-radius:99px;font-size:12px;width:190px" aria-label="Recipient phone">
          ${shareCtx.attachment ? `<a class="btn btn-outline btn-sm" href="${esc(shareCtx.attachment.downloadUrl)}" target="_blank" rel="noopener">&#128196; Download ${esc(shareCtx.attachment.filename)}</a>` : ''}
        </div>
      </div>` : '';

    const emojiPop = WA.emojiOpen ? `<div class="wa-emoji-pop" id="wa-emoji-pop" role="dialog" aria-label="Emoji picker">${EMOJIS.map(e => `<button type="button" class="wa-emoji-btn" data-emoji="${e}">${e}</button>`).join('')}</div>` : '';

    const composer = canSend ? `<div class="wa-composer">
        <div class="wa-composer-top">
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
            <select id="wa-send-mode" style="height:32px;border-radius:99px;font-size:12px;padding:0 10px" aria-label="Send mode">
              <option value="manual_link" ${WA.sendMode === 'manual_link' ? 'selected' : ''}>Prepare inside OS (no external launch)</option>
              <option value="cloud_api" ${WA.sendMode === 'cloud_api' ? 'selected' : ''}>Official Meta Cloud API${configured ? '' : ' (not configured)'}</option>
              <option value="note" ${WA.sendMode === 'note' ? 'selected' : ''}>Internal CRM Note</option>
            </select>
            <div class="wa-emoji-wrap">
              <button type="button" class="btn btn-outline btn-sm" id="wa-emoji-btn" aria-expanded="${WA.emojiOpen ? 'true' : 'false'}">&#128512; Emoji</button>
              ${emojiPop}
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="wa-ai-quick">&#10024; AI Draft</button>
            <button type="button" class="btn btn-outline btn-sm" id="wa-attach-btn">&#128206; Attach</button>
            <input type="file" id="wa-file-input" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm,.ogg,.mp3,.m4a,.wav">
            <button type="button" class="btn btn-outline btn-sm" id="wa-voice-btn">&#127908; Voice</button>
          </div>
          <small class="muted" id="wa-rec-status"></small>
        </div>
        <div id="wa-att-preview-host">${WA.pendingAttachment ? renderAttPreview() : ''}</div>
        <div class="wa-composer-row">
          <textarea id="wa-msg-input" placeholder="Write a message (Shift+Enter for new line)..." aria-label="Message text">${shareCtx ? esc(shareCtx.message || '') : ''}</textarea>
          <button type="button" class="btn btn-wa" id="wa-send-btn">${WA.sendMode === 'note' ? 'Save Note' : (WA.sendMode === 'cloud_api' ? 'Send via API' : 'Prepare')}</button>
        </div>
        <small class="wa-mode-hint" id="wa-mode-hint"></small>
      </div>` : `<div class="wa-composer wa-composer-readonly"><small class="muted">View only — your role can read conversations but cannot prepare or send messages (requires whatsapp:create).</small></div>`;

    tp.innerHTML = `
      <div class="wa-thread-head">
        <div class="wa-thread-head-left">
          <button type="button" class="btn btn-outline btn-sm wa-back-btn" id="wa-back-list" aria-label="Back to conversations">&larr;</button>
          <span class="wa-avatar">${esc(initials(c.name))}</span>
          <div style="min-width:0">
            <b>${esc(c.name)}</b>
            <small><span>${esc(c.displayPhone || c.phone || '—')}</span> ${c.phone ? `${winBadge} ${consentBadge}` : ''}</small>
          </div>
        </div>
        <div class="wa-thread-actions">
          ${c.phone ? `<button type="button" class="btn btn-outline btn-sm" id="wa-toggle-profile">Profile</button>
          ${canSend ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.waOpenReminderDrawer({phone:'${esc(c.phone)}',contactName:'${esc(c.name)}',customerId:'${esc(c.customerId || '')}'})">Remind</button>` : ''}
          ${canEdit && c.phone ? `<button type="button" class="btn btn-outline btn-sm" id="wa-archive-btn">${c.archived ? 'Unarchive' : 'Archive'}</button>` : ''}` : ''}
        </div>
      </div>
      ${shareBanner}
      ${c.phone ? `<div class="wa-thread-search">
        <input id="wa-msg-search" type="search" placeholder="Search in this conversation..." value="${esc(WA.msgQuery)}" aria-label="Search messages in conversation">
      </div>` : ''}
      <div class="wa-messages" id="wa-messages-scroll"><div id="wa-msg-list"></div></div>
      <div id="wa-prepared-host"></div>
      ${composer}`;

    paintModeHint();
    paintMessages();

    if (!c.phone) return;

    document.getElementById('wa-msg-search')?.addEventListener('input', e => { WA.msgQuery = e.target.value; paintMessages(true); });
    document.getElementById('wa-share-pick')?.addEventListener('change', e => {
      const ph = e.target.value;
      if (ph) {
        const inpPh = document.getElementById('wa-share-phone');
        if (inpPh) inpPh.value = ph;
        if (shareCtx) { shareCtx.phone = ph; setPendingShare(shareCtx); }
        WA.activePhone = ph;
        loadThread(ph);
      }
    });
    document.getElementById('wa-share-phone')?.addEventListener('input', e => {
      if (shareCtx) { shareCtx.phone = normalizeDigits(e.target.value); setPendingShare(shareCtx); }
    });
    const polishShare = async lang => {
      const box = document.getElementById('wa-msg-input');
      const out = await Core.post('/whatsapp/ai/draft', {
        mode: shareCtx && shareCtx.entity === 'invoice' ? 'payment_reminder' : (shareCtx && shareCtx.entity === 'quotation' ? 'quotation' : 'rewrite'),
        language: lang, name: (shareCtx && shareCtx.contactName) || c.name || '',
        refNumber: (shareCtx && shareCtx.refNumber) || '', amount: (shareCtx && shareCtx.amount) || '',
        dueDate: (shareCtx && shareCtx.dueDate) || '', text: box ? box.value : ''
      });
      if (box) { box.value = out.message; box.focus(); }
    };
    document.getElementById('wa-share-ai-hi')?.addEventListener('click', () => polishShare('hi'));
    document.getElementById('wa-share-ai-gu')?.addEventListener('click', () => polishShare('gu'));
    document.getElementById('wa-share-remind')?.addEventListener('click', () => {
      const ph = normalizeDigits(document.getElementById('wa-share-phone')?.value || c.phone || '');
      const msg = document.getElementById('wa-msg-input')?.value || '';
      Pages.waOpenReminderDrawer({ title: shareCtx ? shareCtx.title : '', phone: ph, contactName: (shareCtx && shareCtx.contactName) || c.name || '', preparedMessage: msg });
    });
    document.getElementById('wa-share-clear')?.addEventListener('click', async () => {
      await clearPendingShare();
      document.getElementById('wa-share-banner')?.remove();
    });

    document.getElementById('wa-back-list')?.addEventListener('click', () => document.getElementById('wa-shell')?.classList.remove('thread-open'));
    document.getElementById('wa-toggle-profile')?.addEventListener('click', () => {
      WA.showProfile = !WA.showProfile;
      const sh = document.getElementById('wa-shell');
      if (sh) {
        sh.classList.toggle('has-profile', WA.showProfile);
        if (window.innerWidth <= 1120) sh.classList.toggle('show-mobile-profile', WA.showProfile);
        if (WA.showProfile && !document.getElementById('wa-profile-pane')) {
          const pp = document.createElement('aside');
          pp.className = 'wa-profile-pane'; pp.id = 'wa-profile-pane';
          sh.appendChild(pp);
        } else if (!WA.showProfile) {
          document.getElementById('wa-profile-pane')?.remove();
        }
      }
      paintProfilePane();
      if (WA.showProfile) loadProfile(c.phone);
    });
    document.getElementById('wa-archive-btn')?.addEventListener('click', async () => {
      const next = !c.archived;
      try {
        await Core.post('/whatsapp/conversations/archive', { phone: c.phone, archived: next });
        toast(next ? 'Archived' : 'Restored', next ? 'Conversation moved to Archived.' : 'Conversation restored to the main list.', 'success');
        renderInbox(c.phone);
      } catch (e) { toast('Archive failed', e.message, 'error'); }
    });

    if (canSend) {
      document.getElementById('wa-send-mode').addEventListener('change', e => {
        WA.sendMode = e.target.value;
        const btn = document.getElementById('wa-send-btn');
        if (btn) btn.textContent = WA.sendMode === 'note' ? 'Save Note' : (WA.sendMode === 'cloud_api' ? 'Send via API' : 'Prepare');
        paintModeHint();
      });
      document.getElementById('wa-attach-btn').addEventListener('click', () => document.getElementById('wa-file-input').click());
      document.getElementById('wa-file-input').addEventListener('change', handleFileUpload);
      document.getElementById('wa-voice-btn').addEventListener('click', toggleVoiceRecord);
      document.getElementById('wa-ai-quick').addEventListener('click', openInlineAiDrawer);
      document.getElementById('wa-send-btn').addEventListener('click', sendActiveMessage);
      document.getElementById('wa-msg-input').addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendActiveMessage(); }
      });
      document.getElementById('wa-emoji-btn').addEventListener('click', ev => {
        ev.stopPropagation();
        WA.emojiOpen = !WA.emojiOpen;
        const wrap = ev.currentTarget.closest('.wa-emoji-wrap');
        if (wrap) {
          const existing = document.getElementById('wa-emoji-pop');
          if (existing) existing.remove();
          if (WA.emojiOpen) {
            const pop = document.createElement('div');
            pop.className = 'wa-emoji-pop'; pop.id = 'wa-emoji-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Emoji picker');
            pop.innerHTML = EMOJIS.map(e => `<button type="button" class="wa-emoji-btn" data-emoji="${e}">${e}</button>`).join('');
            wrap.appendChild(pop);
          }
          ev.currentTarget.setAttribute('aria-expanded', WA.emojiOpen ? 'true' : 'false');
        }
      });
      document.getElementById('wa-msg-input').addEventListener('click', () => {
        if (WA.emojiOpen) { WA.emojiOpen = false; document.getElementById('wa-emoji-pop')?.remove(); }
      });
      tp.addEventListener('click', ev => {
        const btn = ev.target.closest('.wa-emoji-btn');
        if (!btn) return;
        ev.stopPropagation();
        insertAtCursor(document.getElementById('wa-msg-input'), btn.dataset.emoji || '');
        WA.emojiOpen = false;
        document.getElementById('wa-emoji-pop')?.remove();
        document.getElementById('wa-emoji-btn')?.setAttribute('aria-expanded', 'false');
      });
      if (!window.__waEmojiDocBound) {
        window.__waEmojiDocBound = true;
        document.addEventListener('click', ev => {
          if (!ev.target.closest('.wa-emoji-wrap')) {
            WA.emojiOpen = false;
            document.getElementById('wa-emoji-pop')?.remove();
            document.getElementById('wa-emoji-btn')?.setAttribute('aria-expanded', 'false');
          }
        });
      }
      bindAttPreviewRemove();
    }
  }

  function renderAttPreview() {
    const a = WA.pendingAttachment;
    if (!a) return '';
    return `<div class="wa-composer-attach-preview"><span>&#128206; <b>${esc(a.filename)}</b> (${esc(a.mediaType)}) — saved securely</span><button type="button" class="btn btn-ghost btn-sm" id="wa-att-remove">Remove</button></div>`;
  }
  function bindAttPreviewRemove() {
    document.getElementById('wa-att-remove')?.addEventListener('click', () => {
      WA.pendingAttachment = null;
      const host = document.getElementById('wa-att-preview-host');
      if (host) host.innerHTML = '';
    });
  }

  async function handleFileUpload(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch('/api/whatsapp/messages/upload', { method: 'POST', credentials: 'same-origin', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      WA.pendingAttachment = data.attachment;
      const host = document.getElementById('wa-att-preview-host');
      if (host) { host.innerHTML = renderAttPreview(); bindAttPreviewRemove(); }
      toast('Attached', `${data.attachment.filename} ready.`, 'success');
    } catch (err) {
      toast('Upload error', err.message, 'error');
    } finally { e.target.value = ''; }
  }

  async function toggleVoiceRecord() {
    const btn = document.getElementById('wa-voice-btn');
    const st = document.getElementById('wa-rec-status');
    if (WA.mediaRecorder && WA.mediaRecorder.state === 'recording') {
      WA.mediaRecorder.stop();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      return toast('Voice unsupported', 'Attach an MP3/OGG/WAV audio file instead or use a browser supporting MediaRecorder.', 'warning');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      WA.mediaChunks = [];
      const mr = new MediaRecorder(stream);
      WA.mediaRecorder = mr;
      mr.ondataavailable = ev => { if (ev.data.size > 0) WA.mediaChunks.push(ev.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        clearInterval(WA.recTimer);
        if (st) st.textContent = '';
        if (btn) btn.innerHTML = '&#127908; Voice';
        const mime = mr.mimeType && mr.mimeType.includes('ogg') ? 'audio/ogg' : 'audio/webm';
        const ext = mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(WA.mediaChunks, { type: mime });
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mime });
        const fd = new FormData();
        fd.append('file', file);
        try {
          const res = await fetch('/api/whatsapp/messages/upload', { method: 'POST', credentials: 'same-origin', body: fd });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Voice upload failed');
          WA.pendingAttachment = data.attachment;
          const host = document.getElementById('wa-att-preview-host');
          if (host) { host.innerHTML = renderAttPreview(); bindAttPreviewRemove(); }
          toast('Voice note ready', 'Click Prepare to save it to the conversation.', 'success');
        } catch (err) { toast('Voice save error', err.message, 'error'); }
      };
      mr.start();
      WA.recStart = Date.now();
      if (btn) btn.textContent = 'Stop';
      WA.recTimer = setInterval(() => {
        const s = Math.floor((Date.now() - WA.recStart) / 1000);
        if (st) st.innerHTML = `<span class="wa-rec-dot"></span>Recording ${s}s...`;
      }, 500);
    } catch (err) {
      toast('Microphone blocked', err.message || 'Allow microphone permission to record voice notes.', 'warning');
    }
  }

  async function sendActiveMessage() {
    if (!waCanSend()) return toast('Permission required', 'Your role cannot send or prepare WhatsApp messages.', 'warning');
    const shareCtx = getPendingShare();
    const targetPhone = normalizeDigits(document.getElementById('wa-share-phone')?.value || (WA.activeContact && WA.activeContact.phone) || WA.activePhone || '');
    if (!targetPhone) return toast('Recipient required', 'Select a WhatsApp contact or enter a phone number.', 'warning');
    const inp = document.getElementById('wa-msg-input');
    const body = (inp && inp.value.trim()) || '';
    const att = WA.pendingAttachment;
    if (!body && !att) return toast('Empty message', 'Write text or attach a file.', 'warning');
    const mode = WA.sendMode || 'manual_link';
    const type = att ? att.mediaType : 'text';
    const sendBtn = document.getElementById('wa-send-btn');
    if (sendBtn) sendBtn.disabled = true;
    try {
      const payload = {
        phone: targetPhone,
        customerId: (shareCtx && shareCtx.customerId) || (WA.activeContact && WA.activeContact.customerId) || null,
        mode, type, body,
        attachmentId: att ? att.id : (shareCtx && shareCtx.attachment && shareCtx.attachment.id) || null,
        attachmentName: att ? att.filename : (shareCtx && shareCtx.attachment && shareCtx.attachment.filename) || null,
        attachmentMime: att ? att.mimeType : (shareCtx && shareCtx.attachment && shareCtx.attachment.mimeType) || null,
        relatedEntity: shareCtx ? (shareCtx.relatedEntity || shareCtx.entity) : null,
        relatedId: shareCtx ? (shareCtx.relatedId || shareCtx.id) : null,
        idempotencyKey: `wa-ui:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
      };
      const res = await Core.post('/whatsapp/messages', payload);
      if (inp) inp.value = '';
      WA.pendingAttachment = null;
      await clearPendingShare();
      WA.activePhone = targetPhone;
      document.getElementById('wa-share-banner')?.remove();
      document.getElementById('wa-att-preview-host') && (document.getElementById('wa-att-preview-host').innerHTML = '');
      await refreshActiveThread();
      if (!WA.messages.some(m => m.id === res.message.id)) await loadThread(targetPhone);
      if (mode === 'manual_link') {
        toast('Prepared inside OS', 'Saved to the conversation as prepared. Nothing was opened externally.', 'success');
      } else if (mode === 'cloud_api') {
        toast('Sent via Cloud API', `Status: ${res.message.status}`, 'success');
      } else {
        toast('Saved note', 'Internal note recorded on chat timeline.', 'success');
      }
      if (document.getElementById('wa-msg-input')) document.getElementById('wa-msg-input').focus();
    } catch (err) {
      toast('Send failed', err.message, 'error');
    } finally {
      const btn = document.getElementById('wa-send-btn');
      if (btn) btn.disabled = false;
    }
  }

  /* ---------------- Right panel: CRM 360 context ---------------- */
  async function loadProfile(phone, quiet) {
    if (!phone) return;
    if (!quiet) WA.profilePhone = phone;
    try {
      const r = await Core.get('/whatsapp/contacts/' + encodeURIComponent(phone) + '/profile');
      if (WA.activePhone !== phone) return;
      WA.profileData = r.profile;
      WA.profilePhone = phone;
      paintProfilePane();
    } catch (e) {
      if (!quiet) {
        WA.profileData = null;
        paintProfilePane();
      }
    }
  }

  function paintProfilePane() {
    const pp = document.getElementById('wa-profile-pane');
    if (!pp || !WA.activeContact) return;
    const c = WA.activeContact;
    const phone = normalizeDigits(c.phone || WA.activePhone);
    const p = WA.profileData && WA.profileData.phone === phone ? WA.profileData : null;
    const name = (p && p.contact && p.contact.name) || c.name || '—';
    const consent = p ? p.consentStatus : WA.consentStatus;
    const consentBadge = consent === 'opted_out'
      ? '<span class="badge wa-badge-bad">Opted Out</span>'
      : (consent === 'opted_in' ? '<span class="badge wa-badge-ok">Opted In</span>' : '<span class="badge">Consent: Unset</span>');
    const customer = p ? p.customer : null;
    const lead = p ? p.lead : null;
    const contactRec = p ? p.contactRecord : null;
    const projects = (p && p.projects) || [];
    const tickets = (p && p.tickets) || [];
    const activities = (p && p.activities) || [];
    const reminders = (p && p.reminders) || [];
    const notes = (p && p.notes) || [];
    const stats = (p && p.stats) || { totalMessages: WA.messages.length, inbound: 0, outbound: 0, notes: 0 };

    pp.innerHTML = `<div class="wa-profile-scroll">
      <div class="wa-profile-hero">
        <span class="wa-avatar">${esc(initials(name))}</span>
        <b>${esc(name)}</b><br><small class="muted">${esc((c.category || (p && p.contact && p.contact.category) || 'Contact'))}</small>
        <div style="margin-top:6px">${consentBadge}</div>
      </div>
      <div class="wa-profile-stats">
        <span><b>${stats.totalMessages || 0}</b><small>Messages</small></span>
        <span><b>${stats.inbound || 0}</b><small>In</small></span>
        <span><b>${stats.outbound || 0}</b><small>Out</small></span>
        <span><b>${stats.notes || 0}</b><small>Notes</small></span>
      </div>
      ${!p ? '<div class="wa-empty" style="padding:10px"><small class="muted">Loading CRM context…</small></div>' : ''}
      <div class="wa-profile-section">
        <h4>Contact</h4>
        <div class="wa-kv"><span>WhatsApp Phone</span><b>${esc((p && p.displayPhone) || c.displayPhone || c.phone)}</b></div>
        <div class="wa-kv"><span>Company</span><b>${esc((customer && (customer.company || customer.name)) || c.company || '—')}</b></div>
        <div class="wa-kv"><span>Email</span><b>${esc((customer && customer.email) || c.email || '—')}</b></div>
        <div class="wa-kv"><span>Next Follow-Up</span><b>${esc(fmtDateTime(c.followUpDate))}</b></div>
        <div class="wa-kv"><span>Notes</span><p style="margin:2px 0;font-size:12.5px">${esc((customer && customer.notes) || c.notes || 'No notes yet')}</p></div>
      </div>
      <div class="wa-profile-section">
        <h4>CRM Record</h4>
        ${customer ? `<div class="wa-crm-card">
            <b>${esc(customer.name)}</b> <span class="badge wa-badge-ok">Customer</span>
            <small>${esc(customer.segment || customer.status || '')}</small>
            <a class="btn btn-outline btn-sm" href="#/crm/customers/${esc(customer.id)}">Open Customer 360 &rarr;</a>
          </div>` : '<small class="muted">No matching customer record.</small>'}
        ${lead ? `<div class="wa-crm-card">
            <b>${esc(lead.name)}</b> <span class="badge">Lead · ${esc(lead.status || 'new')}</span>
            <small>${esc(lead.company || '')}${lead.source ? ' · ' + esc(lead.source) : ''}</small>
            <a class="btn btn-outline btn-sm" href="#/crm/leads">Open Leads &rarr;</a>
          </div>` : ''}
        ${contactRec ? `<div class="wa-crm-card">
            <b>${esc(contactRec.name)}</b> <span class="badge">Contact</span>
            <small>${esc(contactRec.designation || contactRec.email || '')}</small>
          </div>` : ''}
        ${!customer && !lead && !contactRec ? '<small class="muted">Not linked to a CRM record yet. Incoming messages from this number are matched automatically.</small>' : ''}
      </div>
      <div class="wa-profile-section">
        <h4>Projects <span class="muted">${projects.length}</span></h4>
        ${projects.length ? projects.slice(0, 5).map(pr => `<div class="wa-link-row"><div><b>${esc(pr.name)}</b><small>${esc(pr.number || '')} · ${esc(pr.status || '')}</small></div><a class="btn btn-ghost btn-sm" href="#/projects/board">Open</a></div>`).join('') : '<small class="muted">No projects linked to this customer.</small>'}
      </div>
      <div class="wa-profile-section">
        <h4>Support Tickets <span class="muted">${tickets.length}</span></h4>
        ${tickets.length ? tickets.slice(0, 5).map(tk => `<div class="wa-link-row"><div><b>${esc(tk.number)}</b><small>${esc(tk.subject || '')} · ${esc(tk.status || '')}</small></div><a class="btn btn-ghost btn-sm" href="#/service/tickets">Open</a></div>`).join('') : '<small class="muted">No tickets linked to this customer.</small>'}
      </div>
      ${reminders.length ? `<div class="wa-profile-section">
        <h4>Reminders <span class="muted">${reminders.length}</span></h4>
        ${reminders.slice(0, 5).map(r => `<div class="wa-link-row"><div><b>${esc(r.title)}</b><small>${esc(fmtDateTime(r.dueAt))} · ${esc(r.status || '')}</small></div></div>`).join('')}
      </div>` : ''}
      ${notes.length ? `<div class="wa-profile-section">
        <h4>Internal Notes</h4>
        ${notes.map(n => `<div class="wa-note-item"><small class="muted">${esc(fmtDateTime(n.createdAt))}</small><p>${esc(n.body || '')}</p></div>`).join('')}
      </div>` : ''}
      <div class="wa-profile-section">
        <h4>Activity History <span class="muted">${activities.length}</span></h4>
        ${activities.length ? `<div class="wa-timeline">${activities.slice(0, 12).map(a => `<div class="wa-tl-item"><span class="wa-tl-dot"></span><div><small class="muted">${esc(fmtDateTime(a.createdAt))}${a.type ? ' · ' + esc(a.type) : ''}</small><p>${esc(a.text || '')}</p></div></div>`).join('')}</div>` : '<small class="muted">No activity recorded yet. Messages you prepare, notes, reminders and inbound messages will appear here.</small>'}
      </div>
      <div class="wa-profile-actions">
        ${waCanSend() ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.waOpenReminderDrawer({phone:'${esc(c.phone)}',contactName:'${esc(name)}',customerId:'${esc(c.customerId || '')}'})">Schedule Reminder</button>` : ''}
        <a class="btn btn-ghost btn-sm" href="#/whatsapp/web">Connection Centre</a>
      </div>
    </div>`;
  }

  function openInlineAiDrawer() {
    const hist = WA.messages.slice(-8).map(m => `${m.direction === 'inbound' ? 'Customer' : 'Us'}: ${m.body}`).join('\n');
    Core.formModal({
      title: 'AI WhatsApp Draft Assistant',
      width: 'md',
      fields: [
        { name: 'mode', label: 'Task', type: 'select', options: [
          { value: 'reply', label: 'Draft Professional Reply' },
          { value: 'followup', label: 'Customer Follow-up' },
          { value: 'quotation', label: 'Quotation Message' },
          { value: 'payment_reminder', label: 'Payment Reminder' },
          { value: 'rewrite', label: 'Rewrite Professionally' },
          { value: 'translate', label: 'Translate / Adapt' },
          { value: 'summarize', label: 'Summarize Conversation' }
        ], value: 'reply', half: true },
        { name: 'language', label: 'Language', type: 'select', options: [
          { value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi (हिंदी)' }, { value: 'gu', label: 'Gujarati (ગુજરાતી)' }
        ], value: 'en', half: true },
        { name: 'text', label: 'Draft input / conversation context', type: 'textarea', value: (document.getElementById('wa-msg-input')?.value || hist || '') }
      ],
      submitLabel: 'Generate Draft (Review Before Sending)',
      onSubmit: async vals => {
        const out = await Core.post('/whatsapp/ai/draft', {
          ...vals, name: WA.activeContact ? WA.activeContact.name : '',
          company: WA.activeContact ? WA.activeContact.company : ''
        });
        const inp = document.getElementById('wa-msg-input');
        if (inp) { inp.value = out.message; inp.focus(); }
        toast('Draft inserted', `${out.engine === 'ollama_local' ? 'Local AI' : 'Smart template'} · Review & click Prepare or Send.`, 'success');
      }
    });
  }

  /* ---------------- 2. CONNECTION CENTRE (#/whatsapp/web) ---------------- */
  async function renderWebTab() {
    stopPolling();
    const content = document.getElementById('content');
    let stRes, convs;
    try {
      [stRes, convs] = await Promise.all([Core.get('/whatsapp/settings'), Core.get('/whatsapp/conversations')]);
    } catch (e) {
      content.innerHTML = `${Core.pageHead('WhatsApp Connection Centre', 'Integration status and honest connection options')}
        <div class="card card-pad"><div class="wa-empty"><b>Could not load connection status</b><p>${esc(e.message)}</p></div></div>`;
      return;
    }
    const s = stRes.settings || {};
    const configured = Boolean(s.configured);
    const convsList = (convs.conversations || []).filter(c => !c.archived && c.phone);

    content.innerHTML = `${Core.pageHead('WhatsApp Connection Centre', 'How WhatsApp connects to Tech Defenders One — nothing here bypasses WhatsApp security',
      `<a class="btn btn-wa" href="#/whatsapp/inbox">Open Chat Workspace</a>
       <a class="btn btn-outline" href="#/whatsapp/settings">Cloud API Settings</a>`)}
      <div class="wa-connect-grid">
        <div class="card card-pad wa-connect-card">
          <div class="wa-connect-head">
            <h3 style="margin:0">Official WhatsApp Business Cloud API</h3>
            <span class="badge ${configured ? 'wa-badge-ok' : 'wa-badge-warn'}">${configured ? 'Configured' : 'Not set up'}</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-top:6px">${configured
            ? `Provider: Meta Graph ${esc(s.graphVersion || '')} · Phone Number ID ${esc(s.phoneNumberId || '')}. Inbound messages, delivery receipts and read statuses arrive through the signed webhook.`
            : 'No Meta Cloud API credentials are configured for this organization yet. Until they are, messages can only be prepared and logged inside the OS — no real WhatsApp message is sent and no connected status is shown.'}</p>
          ${s.missing && s.missing.length ? `<div class="wa-notice"><b>Missing credentials:</b> ${esc(s.missing.join(', '))}</div>` : ''}
          ${s.lastError ? `<div class="wa-notice wa-notice-bad"><b>Last provider error:</b> ${esc(s.lastError)}</div>` : ''}
          <div class="wa-kv"><span>Webhook callback URL</span><b class="mono" style="word-break:break-all">${esc(s.webhookUrl || '—')}</b></div>
          <div class="wa-kv"><span>Signature verification</span><b>${s.hasAppSecret ? 'App secret stored (HMAC-SHA256 verified)' : 'App secret not set'}</b></div>
          <div class="wa-kv"><span>Encrypted credentials</span><b>${esc(s.encryptionKeySource || '—')}</b></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <a class="btn btn-outline btn-sm" href="#/whatsapp/settings">Open Cloud API Settings</a>
            <a class="btn btn-ghost btn-sm" href="#/whatsapp/logs">View Delivery &amp; Analytics Logs</a>
          </div>
        </div>

        <div class="card card-pad wa-connect-card">
          <div class="wa-connect-head">
            <h3 style="margin:0">Embedded WhatsApp Web (iframe) — Not Possible</h3>
            <span class="badge wa-badge-warn">Blocked by WhatsApp</span>
          </div>
          <p style="font-size:12.5px;margin-top:6px">Investigated on 2026-12-18: <code>https://web.whatsapp.com/</code> responds <b>HTTP 200</b> with the security header
            <code>Content-Security-Policy: … frame-ancestors https://*.whatsapp.com https://whatsapp.com;</code>. This directive forbids any third-party site (including Tech Defenders One) from framing WhatsApp Web.</p>
          <p style="font-size:12.5px">Tech Defenders One does <b>not</b> bypass, proxy, strip or tunnel these protections, and never scrapes WhatsApp Web or accesses browser session cookies. Instead, the embedded workspace, the official Cloud API and this Connection Centre provide the compliant integration.</p>
          <div class="wa-kv"><span>QR / linked-device connection</span><b>Not available — no authorized third-party QR provider is configured</b></div>
        </div>

        <div class="card card-pad wa-connect-card">
          <div class="wa-connect-head">
            <h3 style="margin:0">In-OS Message Composer</h3>
            <span class="badge wa-badge-ok">Stays in TD One</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-top:6px">Prepare a message here and it opens inside the embedded workspace composer. Nothing is sent or opened externally.</p>
          <label class="form-label">Select CRM Contact (optional)</label>
          <select id="wa-web-contact" style="width:100%;height:40px;margin-bottom:10px;border-radius:12px">
            <option value="">Choose contact or enter phone below...</option>
            ${convsList.map(c => `<option value="${esc(c.phone)}" data-name="${esc(c.name)}">${esc(c.name)} (${esc(c.displayPhone)})</option>`).join('')}
          </select>
          <label class="form-label">Phone Number (with country code, e.g. 9198...)</label>
          <input id="wa-web-phone" placeholder="919825011223" style="width:100%;margin-bottom:10px">
          <label class="form-label">Prepared Message</label>
          <textarea id="wa-web-msg" rows="4" placeholder="Hello, sharing an update from Tech Defenders One..." style="width:100%;margin-bottom:12px"></textarea>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-wa" id="wa-web-compose-btn">Open in Workspace Composer</button>
            <button type="button" class="btn btn-outline" id="wa-web-copy">Copy Message</button>
          </div>
        </div>

        <div class="card card-pad wa-connect-card wa-connect-external">
          <div class="wa-connect-head">
            <h3 style="margin:0">Optional External Launch</h3>
            <span class="badge">Leaves Tech Defenders One</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-top:6px">Only opens if you explicitly click a button below. Tech Defenders One never launches WhatsApp automatically, keeps your sidebar and workspace otherwise, and cannot track whether a message was actually sent there.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-outline" id="wa-ext-open">Open official WhatsApp Web in a new window (optional) &#8599;</button>
            <button type="button" class="btn btn-ghost" id="wa-ext-send">Start chat externally with above phone &amp; text &#8599;</button>
          </div>
        </div>
      </div>`;

    document.getElementById('wa-web-contact').addEventListener('change', e => {
      if (e.target.value) document.getElementById('wa-web-phone').value = e.target.value;
    });
    document.getElementById('wa-web-compose-btn').addEventListener('click', () => {
      const sel = document.getElementById('wa-web-contact');
      const opt = sel.options[sel.selectedIndex];
      const ph = normalizeDigits(document.getElementById('wa-web-phone').value || sel.value || '');
      const txt = document.getElementById('wa-web-msg').value || '';
      Core.WhatsAppShare.open({
        title: 'WhatsApp Composer',
        message: txt,
        phone: ph,
        contactName: sel.value && opt ? (opt.dataset.name || '') : ''
      });
    });
    document.getElementById('wa-web-copy').addEventListener('click', () => copyText(document.getElementById('wa-web-msg').value || ''));
    document.getElementById('wa-ext-open').addEventListener('click', () => openOfficialWebWindow('https://web.whatsapp.com/'));
    document.getElementById('wa-ext-send').addEventListener('click', () => {
      const ph = normalizeDigits(document.getElementById('wa-web-phone').value || document.getElementById('wa-web-contact').value || '');
      const txt = document.getElementById('wa-web-msg').value || '';
      if (!ph) return toast('Enter phone', 'Provide a valid WhatsApp phone number first.', 'warning');
      openOfficialWebWindow(`https://web.whatsapp.com/send?phone=${ph}&text=${encodeURIComponent(txt)}`);
    });
  }

  /* ---------------- 3. CONTACTS (#/whatsapp/contacts) ---------------- */
  async function renderContacts() {
    stopPolling();
    const content = document.getElementById('content');
    const d = await Core.get('/whatsapp/contacts');
    const rows = d.contacts || [];
    const canSend = waCanSend();
    content.innerHTML = `${Core.pageHead('WhatsApp Contacts', 'Synced live with CRM Customers, Contacts & Leads (duplicate-protected)',
      `${canSend ? '<button class="btn btn-wa" id="wa-add-contact-btn" onclick="Pages.waOpenNewContactDrawer()">+ Add Contact</button>' : ''}`)}
      <div class="card">
        <div class="toolbar">
          <div style="display:flex;gap:6px;flex-wrap:wrap" id="wa-ct-chips">
            <button type="button" class="chip active" data-cat="">All (${rows.length})</button>
            <button type="button" class="chip" data-cat="customer">Customers</button>
            <button type="button" class="chip" data-cat="lead">Leads</button>
            <button type="button" class="chip" data-cat="opted_in">Opted In</button>
          </div>
          <input id="wa-ct-q" type="search" placeholder="Search name, phone, company..." style="width:240px;height:38px;border-radius:99px">
        </div>
        <div id="wa-ct-table"></div>
      </div>`;

    let filter = '';
    const paint = () => {
      const q = (document.getElementById('wa-ct-q')?.value || '').toLowerCase();
      const filtered = rows.filter(r => {
        if (filter === 'customer' && r.source !== 'customer') return false;
        if (filter === 'lead' && r.source !== 'lead') return false;
        if (filter === 'opted_in' && r.consentStatus !== 'opted_in') return false;
        return !q || `${r.name} ${r.phone} ${r.company} ${r.email} ${r.category}`.toLowerCase().includes(q);
      });
      document.getElementById('wa-ct-table').innerHTML = Core.table([
        { label: 'Name', render: r => `<b>${esc(r.name)}</b><br><small class="muted">${esc(r.company || r.source)}</small>` },
        { label: 'WhatsApp Phone', render: r => `<span class="mono">${esc(r.displayPhone)}</span>` },
        { label: 'Email', render: r => esc(r.email || '—') },
        { label: 'Category', render: r => `<span class="badge">${esc(r.category || r.source)}</span>` },
        { label: 'Consent', render: r => r.consentStatus === 'opted_in' ? '<span class="badge wa-badge-ok">Opted In</span>' : (r.consentStatus === 'opted_out' ? '<span class="badge wa-badge-bad">Opted Out</span>' : '<span class="badge">Unset</span>') },
        { label: 'Last Comm', render: r => esc(fmtTime(r.lastCommunicationAt) || '—') },
        { label: 'Follow-Up', render: r => esc(r.followUpDate ? fmtDateTime(r.followUpDate) : '—') },
        { label: '', render: r => `<div class="actions-cell">
          <button type="button" class="btn btn-wa btn-sm" onclick="Pages.waChatPhone('${esc(r.phone)}')">Chat</button>
          ${canSend ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.waOpenReminderDrawer({phone:'${esc(r.phone)}',contactName:'${esc(r.name)}',customerId:'${esc(r.customerId || '')}'})">Remind</button>` : ''}
          ${r.customerId ? `<a class="btn btn-outline btn-sm" href="#/crm/customers/${esc(r.customerId)}">CRM</a>` : ''}
        </div>` }
      ], filtered, { emptyTitle: 'No contacts', emptyText: 'Add a contact or create customers in CRM.' });
    };
    paint();
    document.querySelectorAll('#wa-ct-chips .chip').forEach(ch => ch.addEventListener('click', () => {
      filter = ch.dataset.cat;
      document.querySelectorAll('#wa-ct-chips .chip').forEach(x => x.classList.toggle('active', x === ch));
      paint();
    }));
    document.getElementById('wa-ct-q').addEventListener('input', paint);
  }

  /* ---------------- 4. SMART REMINDERS (#/whatsapp/reminders) ---------------- */
  async function renderReminders() {
    stopPolling();
    const content = document.getElementById('content');
    const [d, ov] = await Promise.all([Core.get('/whatsapp/reminders'), Core.get('/whatsapp/overview')]);
    const rows = d.reminders || [];
    const nowIso = new Date().toISOString();
    const dueCount = rows.filter(r => ['pending', 'snoozed'].includes(r.status) && ((r.snoozedUntil || r.dueAt) <= nowIso)).length;
    const permState = 'Notification' in window ? Notification.permission : 'unsupported';
    const canSend = waCanSend();
    const canEdit = waCanEdit();
    const canDelete = waCanDelete();

    content.innerHTML = `${Core.pageHead('Smart WhatsApp Reminders', 'Backend-scheduled follow-ups & recurring reminders (runs even when UI is closed)',
      `<button class="btn btn-outline" id="wa-rem-notif-btn">${permState === 'granted' ? 'Browser Alerts: On' : 'Enable Browser Alerts'}</button>
       ${canEdit ? '<button class="btn btn-outline" id="wa-rem-run-btn">Run Scan Now</button>' : ''}
       ${canSend ? '<button class="btn btn-wa" onclick="Pages.waOpenReminderDrawer()">+ New Reminder</button>' : ''}`)}
      <div class="grid-kpi" style="margin-bottom:14px">
        ${Core.kpi('Due Now', dueCount, 'Triggers OS Notification')}
        ${Core.kpi('Pending', rows.filter(r => r.status === 'pending').length, 'Scheduled in backend')}
        ${Core.kpi('Recurring', rows.filter(r => r.recurrence && r.recurrence !== 'none' && r.status !== 'completed').length, 'Daily / Weekly / Monthly')}
        ${Core.kpi('Completed', rows.filter(r => r.status === 'completed').length, 'Closed follow-ups')}
      </div>
      <div class="wa-rem-list">${rows.length ? rows.map(r => {
        const due = ['pending', 'snoozed'].includes(r.status) && ((r.snoozedUntil || r.dueAt) <= nowIso);
        return `<div class="wa-rem-card ${due ? 'is-due' : ''}">
          <div class="wa-rem-main">
            <b>${esc(r.title)}</b> ${r.recurrence !== 'none' ? `<span class="badge wa-badge-ok" style="text-transform:capitalize">${esc(r.recurrence)}</span>` : ''}
            ${Core.badge(due ? 'overdue' : r.status)}
            ${r.description ? `<p style="margin:4px 0 0;font-size:13px">${esc(r.description)}</p>` : ''}
            ${r.preparedMessage ? `<p style="margin:4px 0 0;font-size:12px;color:var(--muted)">Prepared msg: "${esc(r.preparedMessage.slice(0, 140))}"</p>` : ''}
            <div class="wa-rem-meta">
              <span>&#128197; ${esc(fmtDateTime(r.snoozedUntil || r.dueAt))}</span>
              ${r.contactName || r.phone ? `<span>&#128100; ${esc(r.contactName || r.phone)}</span>` : ''}
              <span>Mode: ${r.sendMode === 'cloud_api_template' ? 'Cloud API Template' : 'Notify only (prepare in OS)'}</span>
              ${r.lastResultNote ? `<span>${esc(r.lastResultNote)}</span>` : ''}
            </div>
          </div>
          <div class="wa-rem-actions">
            ${r.phone ? `<button type="button" class="btn btn-wa btn-sm" onclick="Pages.waChatPhone('${esc(r.phone)}')">Open Chat</button>` : ''}
            ${canEdit && r.status !== 'completed' ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.waSnoozeReminder('${esc(r.id)}',60)">Snooze 1h</button>` : ''}
            ${canEdit && r.status !== 'completed' ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.waCompleteReminder('${esc(r.id)}')">Done</button>` : ''}
            ${canDelete ? `<button type="button" class="btn btn-ghost btn-sm" onclick="Pages.waDeleteReminder('${esc(r.id)}')">Delete</button>` : ''}
          </div>
        </div>`;
      }).join('') : `<div class="card card-pad"><div class="wa-empty"><b>No reminders scheduled</b><p>Create a daily, weekly, or one-time WhatsApp reminder like "Contact Rahul tomorrow at 10 AM".</p>${canSend ? '<button class="btn btn-wa" onclick="Pages.waOpenReminderDrawer()">Create First Reminder</button>' : ''}</div></div>`}</div>`;

    document.getElementById('wa-rem-notif-btn')?.addEventListener('click', async () => { await window.WhatsAppNotif.requestPermission(); renderReminders(); });
    document.getElementById('wa-rem-run-btn')?.addEventListener('click', async () => {
      try {
        const out = await Core.post('/whatsapp/reminders/run', {});
        toast('Reminder scan done', `Triggered: ${out.triggered} · API sent: ${out.sentApi} · Failed: ${out.failedApi}`, 'success');
        Core.refreshNotifDot(); renderReminders();
      } catch (e) { toast('Scan failed', e.message, 'error'); }
    });
  }

  /* ---------------- 5. TEMPLATES (#/whatsapp/templates) ---------------- */
  async function renderTemplates() {
    stopPolling();
    const content = document.getElementById('content');
    const d = await Core.get('/whatsapp/templates');
    const rows = d.templates || [];
    const canSend = waCanSend();
    const canEdit = waCanEdit();
    const canDelete = waCanDelete();
    content.innerHTML = `${Core.pageHead('Message Templates', 'Official Meta WhatsApp Business templates — required for outbound messages outside the 24h service window',
      `${canEdit ? '<button class="btn btn-outline" id="wa-tpl-sync">Sync from Meta</button>' : ''}
       ${canSend ? '<button class="btn btn-wa" onclick="Pages.waOpenTemplateDrawer()">+ Draft Template</button>' : ''}`)}
      <div class="card">${Core.table([
        { label: 'Name', render: t => `<b>${esc(t.name)}</b><br><small class="muted">${esc(t.language)}</small>` },
        { label: 'Category', render: t => `<span class="badge">${esc(t.category)}</span>` },
        { label: 'Body Preview', render: t => `<span style="font-size:12.5px">${esc(t.bodyText)}</span>` },
        { label: 'Status', render: t => Core.badge(t.approvalStatus) },
        { label: '', render: t => `${canDelete ? `<button type="button" class="btn btn-ghost btn-sm" onclick="Pages.waDeleteTemplate('${esc(t.id)}')">Delete</button>` : ''}` }
      ], rows, { emptyTitle: 'No templates yet', emptyText: 'Draft a template here or click Sync from Meta after connecting Cloud API.' })}</div>`;

    document.getElementById('wa-tpl-sync')?.addEventListener('click', async () => {
      try {
        const res = await Core.post('/whatsapp/templates/sync', {});
        toast('Synced templates', `${res.synced} templates loaded from Meta.`, 'success');
        renderTemplates();
      } catch (e) { toast('Sync unavailable', e.message, 'warning'); }
    });
  }

  /* ---------------- 6. AI ASSISTANT (#/whatsapp/ai) ---------------- */
  async function renderAiStudio() {
    stopPolling();
    const content = document.getElementById('content');
    const convs = await Core.get('/whatsapp/conversations');
    const opts = (convs.conversations || []).filter(c => !c.archived).map(c => `<option value="${esc(c.phone)}" data-name="${esc(c.name)}" data-co="${esc(c.company || '')}">${esc(c.name)} (${esc(c.displayPhone)})</option>`).join('');
    content.innerHTML = `${Core.pageHead('AI WhatsApp Assistant', 'English, Hindi & Gujarati message drafting · Human approval always required')}
      <div class="wa-ai-grid">
        <div class="card card-pad">
          <div class="form-grid">
            <label class="span-2"><span>Task Mode</span>
              <select id="wa-ai-mode">
                <option value="reply">Generate Professional Reply</option>
                <option value="followup">Customer Follow-up</option>
                <option value="quotation">Quotation Sharing Message</option>
                <option value="payment_reminder">Payment Reminder</option>
                <option value="rewrite">Rewrite Professionally</option>
                <option value="translate">Translate / Adapt</option>
                <option value="summarize">Summarize Long Conversation</option>
              </select>
            </label>
            <label><span>Language</span>
              <select id="wa-ai-lang"><option value="en">English</option><option value="hi">Hindi (हिंदी)</option><option value="gu">Gujarati (ગુજરાતી)</option></select>
            </label>
            <label><span>Tone</span>
              <select id="wa-ai-tone"><option value="professional">Professional</option><option value="friendly">Friendly</option><option value="polite">Polite</option><option value="urgent">Firm / Urgent</option></select>
            </label>
            <label class="span-2"><span>Select Contact (optional)</span>
              <select id="wa-ai-contact"><option value="">None / General</option>${opts}</select>
            </label>
            <label><span>Ref # (Quote/Invoice)</span><input id="wa-ai-ref" placeholder="QTN-2627-0018"></label>
            <label><span>Amount (INR)</span><input id="wa-ai-amt" type="number" step="0.01" placeholder="25000"></label>
            <label class="span-2"><span>Due / Valid Date</span><input id="wa-ai-due" type="date"></label>
            <label class="span-2"><span>Source Text / Chat History</span><textarea id="wa-ai-src" rows="4" placeholder="Paste customer messages or rough draft notes..."></textarea></label>
          </div>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-wa" id="wa-ai-gen">&#10024; Generate Draft</button>
          </div>
        </div>
        <div class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">Preview &amp; Approval</h3>
            <span class="badge" id="wa-ai-engine">Waiting</span>
          </div>
          <div class="wa-preview-surface">
            <textarea id="wa-ai-out" rows="9" placeholder="Generated draft appears here. Edit freely before sending — AI never auto-sends." style="width:100%;background:var(--wa-bubble-out);color:var(--wa-bubble-out-ink);border:0;border-radius:12px;padding:12px"></textarea>
            <small class="muted" id="wa-ai-note"></small>
          </div>
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-outline" id="wa-ai-copy">Copy Text</button>
            ${waCanSend() ? '<button type="button" class="btn btn-wa" id="wa-ai-open-wa">Open in Workspace Composer</button>' : ''}
            ${waCanSend() ? '<button type="button" class="btn btn-outline" id="wa-ai-to-rem">Schedule Reminder</button>' : ''}
          </div>
        </div>
      </div>`;

    document.getElementById('wa-ai-gen').addEventListener('click', async () => {
      const sel = document.getElementById('wa-ai-contact');
      const opt = sel.options[sel.selectedIndex];
      try {
        const out = await Core.post('/whatsapp/ai/draft', {
          mode: document.getElementById('wa-ai-mode').value,
          language: document.getElementById('wa-ai-lang').value,
          tone: document.getElementById('wa-ai-tone').value,
          name: opt ? (opt.dataset.name || '') : '',
          company: opt ? (opt.dataset.co || '') : '',
          refNumber: document.getElementById('wa-ai-ref').value,
          amount: document.getElementById('wa-ai-amt').value,
          dueDate: document.getElementById('wa-ai-due').value,
          text: document.getElementById('wa-ai-src').value
        });
        document.getElementById('wa-ai-out').value = out.message || '';
        document.getElementById('wa-ai-engine').textContent = out.engine === 'ollama_local' ? `Ollama: ${out.model}` : 'Smart Multilingual Engine';
        document.getElementById('wa-ai-note').textContent = out.note || 'Review carefully before sending.';
      } catch (e) { toast('Draft failed', e.message, 'error'); }
    });
    document.getElementById('wa-ai-copy').addEventListener('click', () => copyText(document.getElementById('wa-ai-out').value || ''));
    document.getElementById('wa-ai-open-wa')?.addEventListener('click', () => {
      const sel = document.getElementById('wa-ai-contact');
      const opt = sel.options[sel.selectedIndex];
      const msg = document.getElementById('wa-ai-out').value || '';
      if (!msg) return toast('No draft yet', 'Generate or write a message first.', 'warning');
      Core.WhatsAppShare.open({
        title: 'AI Draft' + (sel.value && opt ? ' — ' + (opt.dataset.name || '') : ''),
        message: msg,
        phone: sel.value || '',
        contactName: sel.value && opt ? (opt.dataset.name || '') : ''
      });
    });
    document.getElementById('wa-ai-to-rem')?.addEventListener('click', () => {
      const sel = document.getElementById('wa-ai-contact');
      const opt = sel.options[sel.selectedIndex];
      Pages.waOpenReminderDrawer({ phone: sel.value || '', contactName: opt ? (opt.dataset.name || '') : '', preparedMessage: document.getElementById('wa-ai-out').value || '' });
    });
  }

  /* ---------------- 7. LOGS & ANALYTICS (#/whatsapp/logs) ---------------- */
  async function renderLogs() {
    stopPolling();
    const content = document.getElementById('content');
    let d, analytics;
    try {
      const [logsRes, anRes] = await Promise.all([Core.get('/whatsapp/logs'), Core.get('/whatsapp/analytics')]);
      d = logsRes;
      analytics = anRes.analytics || {};
    } catch (e) {
      content.innerHTML = `${Core.pageHead('Delivery Logs & Analytics', 'Audit trail and communication analytics')}
        <div class="card card-pad"><div class="wa-empty"><b>Could not load logs</b><p>${esc(e.message)}</p></div></div>`;
      return;
    }
    const t = analytics.totals || {};
    const modes = Object.entries(analytics.byMode || {});
    const statuses = Object.entries(analytics.byStatus || {});
    const daily = analytics.daily || [];
    content.innerHTML = `${Core.pageHead('Delivery Logs & Analytics', 'Audit trail of Cloud API deliveries, webhook callbacks and message analytics')}
      <div class="grid-kpi" style="margin-bottom:14px">
        ${Core.kpi('Messages Logged', t.messages || 0, `${t.inbound || 0} inbound · ${t.outbound || 0} outbound · ${t.notes || 0} notes`)}
        ${Core.kpi('API Accepted / Sent', t.sent || 0, `${t.apiAttempted || 0} attempts · ${analytics.providerConfigured ? 'Provider configured' : 'No provider configured'}`)}
        ${Core.kpi('Delivered', t.delivered || 0, `${t.deliveryRate || 0}% of provider attempts`)}
        ${Core.kpi('Read / Failed', `${t.read || 0} / ${t.failed || 0}`, `${t.readRate || 0}% read · ${t.failureRate || 0}% failed`)}
      </div>
      <div class="wa-analytics-grid">
        <div class="card card-pad">
          <h3 style="margin-top:0">By Send Mode</h3>
          ${modes.length ? Core.table([
            { label: 'Mode', render: r => `<span class="badge">${esc(r[0])}</span>` },
            { label: 'Messages', render: r => String(r[1]) }
          ], modes, {}) : '<div class="wa-empty"><small class="muted">No messages logged yet.</small></div>'}
        </div>
        <div class="card card-pad">
          <h3 style="margin-top:0">By Status</h3>
          ${statuses.length ? Core.table([
            { label: 'Status', render: r => Core.badge(r[0]) },
            { label: 'Messages', render: r => String(r[1]) }
          ], statuses, {}) : '<div class="wa-empty"><small class="muted">No messages logged yet.</small></div>'}
        </div>
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <h3 style="margin-top:0">Daily Activity <span class="muted" style="font-weight:400;font-size:12px">(last ${daily.length} active day${daily.length === 1 ? '' : 's'})</span></h3>
        ${daily.length ? Core.table([
          { label: 'Date', render: r => esc(r.date) },
          { label: 'Inbound', render: r => String(r.inbound) },
          { label: 'Outbound', render: r => String(r.outbound) },
          { label: 'Notes', render: r => String(r.notes) }
        ], daily, {}) : '<div class="wa-empty"><small class="muted">No message activity yet. Prepared messages, internal notes and inbound webhook messages are counted here.</small></div>'}
      </div>
      <div class="card card-pad" style="margin-bottom:14px">
        <h3 style="margin-top:0">Message Deliveries</h3>
        ${Core.table([
          { label: 'Time', render: r => esc(fmtDateTime(r.createdAt)) },
          { label: 'Recipient', render: r => `<span class="mono">${esc(r.recipient)}</span>` },
          { label: 'Reference', render: r => esc(r.reference || '—') },
          { label: 'Status', render: r => Core.badge(r.status) },
          { label: 'Details / Error', render: r => esc(r.error || r.providerId || '—') }
        ], d.deliveries || [], { emptyTitle: 'No Cloud API deliveries yet', emptyText: 'Delivery attempts appear here once the official Meta Cloud API is configured.' })}
      </div>
      <div class="card card-pad">
        <h3 style="margin-top:0">Meta Webhook Events</h3>
        ${Core.table([
          { label: 'Received', render: w => esc(fmtDateTime(w.createdAt)) },
          { label: 'Event', render: w => esc(w.event) },
          { label: 'Status', render: w => Core.badge(w.status || 'ok') },
          { label: 'Provider ID', render: w => `<span class="mono">${esc((w.providerId || '').slice(-16) || '—')}</span>` }
        ], d.webhooks || [], { emptyTitle: 'No webhook callbacks received yet', emptyText: 'Signed Meta webhook events (inbound messages, delivery and read receipts) are logged here.' })}
      </div>`;
  }

  /* ---------------- 8. CLOUD API SETUP & PREFERENCES (#/whatsapp/settings) ---------------- */
  async function renderSettings() {
    stopPolling();
    const content = document.getElementById('content');
    const [stRes, pfRes] = await Promise.all([Core.get('/whatsapp/settings'), Core.get('/whatsapp/preferences')]);
    const s = stRes.settings || {};
    const p = pfRes.preferences || {};
    const isAdmin = waIsAdmin();
    const canTest = waCanEdit();

    content.innerHTML = `${Core.pageHead('Cloud API Setup & Preferences', 'Official Meta WhatsApp Business Platform configuration (credentials encrypted at rest)',
      '<a class="btn btn-outline" href="#/whatsapp/web">Connection Centre</a>')}
      <div class="wa-web-grid">
        <div class="card card-pad">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <h3 style="margin:0">Meta WhatsApp Cloud API</h3>
            <span class="badge ${s.configured ? 'wa-badge-ok' : 'wa-badge-warn'}">${s.configured ? 'Configured' : 'Not set up'}</span>
          </div>
          <p class="muted" style="font-size:12.5px;margin-top:0">Encryption key source: <b>${esc(s.encryptionKeySource)}</b> · Secrets are stored with AES-256-GCM and never returned in plaintext to the browser.</p>
          ${s.missing && s.missing.length ? `<div class="wa-notice" style="margin-bottom:12px"><b>Missing required credentials:</b> ${esc(s.missing.join(', '))}</div>` : ''}
          ${!isAdmin ? '<div class="wa-notice" style="margin-bottom:12px">Editing credentials requires administrator permission (admin:edit or whatsapp:approve).</div>' : ''}
          <form id="wa-settings-form" style="display:grid;gap:10px">
            <label><span>Business Display Name</span><input name="displayName" value="${esc(s.displayName || '')}" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Phone Number ID</span><input name="phoneNumberId" value="${esc(s.phoneNumberId || '')}" placeholder="e.g. 123456789012345" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>WABA ID (Business Account ID)</span><input name="wabaId" value="${esc(s.wabaId || '')}" placeholder="For syncing templates" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Permanent Access Token ${s.hasAccessToken ? `(${esc(s.accessTokenMasked)})` : ''}</span><input name="accessToken" type="password" autocomplete="new-password" placeholder="Leave blank to keep existing" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Meta App Secret (Webhook HMAC) ${s.hasAppSecret ? `(${esc(s.appSecretMasked)})` : ''}</span><input name="appSecret" type="password" autocomplete="new-password" placeholder="Leave blank to keep existing" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Webhook Verify Token ${s.hasWebhookVerifyToken ? `(${esc(s.webhookVerifyTokenMasked)})` : ''}</span><input name="webhookVerifyToken" type="password" autocomplete="new-password" placeholder="Your chosen subscribe token" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Default Approved Template Name</span><input name="defaultTemplateName" value="${esc(s.defaultTemplateName || '')}" placeholder="e.g. hello_world" ${isAdmin ? '' : 'disabled'}></label>
            <label><span>Webhook Callback URL (configure in Meta App Dashboard)</span>
              <div style="display:flex;gap:6px"><input value="${esc(s.webhookUrl)}" readonly><button type="button" class="btn btn-outline btn-sm" id="wa-copy-wh">Copy</button></div>
            </label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
              ${isAdmin ? '<button type="submit" class="btn btn-wa">Save Encrypted Config</button>' : ''}
              ${canTest ? '<button type="button" class="btn btn-outline" id="wa-test-conn">Test Cloud API</button>' : ''}
            </div>
          </form>
        </div>
        <div class="card card-pad">
          <h3 style="margin-top:0">My Notification Preferences</h3>
          <form id="wa-prefs-form" style="display:grid;gap:10px">
            <label><span>Default Country Code</span><input name="defaultCountryCode" value="${esc(p.defaultCountryCode || '91')}"></label>
            <label><span>Preferred AI Language</span>
              <select name="defaultLanguage">
                <option value="en" ${p.defaultLanguage === 'en' ? 'selected' : ''}>English</option>
                <option value="hi" ${p.defaultLanguage === 'hi' ? 'selected' : ''}>Hindi (हिंदी)</option>
                <option value="gu" ${p.defaultLanguage === 'gu' ? 'selected' : ''}>Gujarati (ગુજરાતી)</option>
              </select>
            </label>
            <label><span>Message Signature</span><input name="signature" value="${esc(p.signature || '')}"></label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="browserNotifications" ${p.browserNotifications ? 'checked' : ''} style="width:auto;min-height:0"> Enable Browser Notifications inside TD One</label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="notifyUpcoming" ${p.notifyUpcoming !== false ? 'checked' : ''} style="width:auto;min-height:0"> Notify upcoming follow-up reminders</label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="notifyFailures" ${p.notifyFailures !== false ? 'checked' : ''} style="width:auto;min-height:0"> Notify message delivery failures</label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="notifyInbound" ${p.notifyInbound !== false ? 'checked' : ''} style="width:auto;min-height:0"> Notify inbound customer messages</label>
            <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="notifyScheduled" ${p.notifyScheduled !== false ? 'checked' : ''} style="width:auto;min-height:0"> Notify scheduled reminder activity</label>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
              <button type="submit" class="btn btn-primary">Save Preferences</button>
              <button type="button" class="btn btn-outline" id="wa-req-browser-notif">Request Browser Permission</button>
            </div>
          </form>
        </div>
      </div>`;

    document.getElementById('wa-copy-wh')?.addEventListener('click', () => copyText(s.webhookUrl, 'Webhook URL copied'));
    document.getElementById('wa-test-conn')?.addEventListener('click', async () => {
      try {
        const res = await Core.post('/whatsapp/settings/test', {});
        toast('Connection verified', `${res.verifiedName || res.phone} · Quality: ${res.qualityRating}`, 'success');
      } catch (e) { toast('Connection failed', e.message, 'error'); }
    });
    document.getElementById('wa-settings-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      try {
        await Core.put('/whatsapp/settings', fd);
        toast('Saved securely', 'Credentials encrypted with AES-256-GCM.', 'success');
        renderSettings();
      } catch (err) { toast('Save error', err.message, 'error'); }
    });
    document.getElementById('wa-req-browser-notif')?.addEventListener('click', () => window.WhatsAppNotif.requestPermission());
    document.getElementById('wa-prefs-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      const body = {
        defaultCountryCode: f.defaultCountryCode.value,
        defaultLanguage: f.defaultLanguage.value,
        signature: f.signature.value,
        browserNotifications: f.browserNotifications.checked,
        notifyUpcoming: f.notifyUpcoming.checked,
        notifyFailures: f.notifyFailures.checked,
        notifyInbound: f.notifyInbound.checked,
        notifyScheduled: f.notifyScheduled.checked
      };
      if (body.browserNotifications && 'Notification' in window && Notification.permission !== 'granted') {
        await Notification.requestPermission().catch(() => {});
      }
      try {
        await Core.put('/whatsapp/preferences', body);
        window.WhatsAppNotif.invalidatePrefs();
        toast('Preferences saved', 'Notification settings updated.', 'success');
      } catch (err) { toast('Save failed', err.message, 'error'); }
    });
  }

  /* ---------------- Shared Action Drawers ---------------- */
  Pages.waLaunchWeb = url => openOfficialWebWindow(url);
  Pages.waChatPhone = phone => {
    WA.activePhone = normalizeDigits(phone);
    if (String(location.hash || '').startsWith('#/whatsapp/inbox')) renderInbox(WA.activePhone);
    else location.hash = '#/whatsapp/inbox';
  };
  Pages.waSnoozeReminder = async (id, mins) => { await Core.post(`/whatsapp/reminders/${id}/snooze`, { minutes: mins }); toast('Snoozed', `Reminder snoozed ${mins} min.`, 'info'); renderReminders(); };
  Pages.waCompleteReminder = async id => { await Core.post(`/whatsapp/reminders/${id}/complete`, {}); toast('Completed', 'Marked done.', 'success'); renderReminders(); };
  Pages.waDeleteReminder = async id => { await Core.del(`/whatsapp/reminders/${id}`); toast('Deleted', 'Reminder removed.', 'success'); renderReminders(); };
  Pages.waDeleteTemplate = async id => { await Core.del(`/whatsapp/templates/${id}`); toast('Deleted', 'Template removed.', 'success'); renderTemplates(); };

  Pages.waOpenNewContactDrawer = () => Core.formModal({
    title: 'Add WhatsApp Contact (CRM Synced)',
    fields: [
      { name: 'name', label: 'Contact Name *', required: true, half: true },
      { name: 'phone', label: 'WhatsApp Phone *', required: true, half: true, placeholder: '9825011223 or 919825011223' },
      { name: 'company', label: 'Company', half: true },
      { name: 'email', label: 'Email', type: 'email', half: true },
      { name: 'category', label: 'Category', type: 'select', options: ['Customer', 'VIP', 'Lead', 'Vendor', 'Partner', 'Contact'], value: 'Customer', half: true },
      { name: 'consentStatus', label: 'WhatsApp Opt-in Consent', type: 'select', options: [{ value: 'opted_in', label: 'Opted In' }, { value: 'opted_out', label: 'Opted Out' }], value: 'opted_in', half: true },
      { name: 'followUpDate', label: 'Next Follow-up Date', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'textarea' }
    ],
    submitLabel: 'Save Contact',
    onSubmit: async vals => {
      try {
        await Core.post('/whatsapp/contacts', vals);
      } catch (e) {
        if (e.code !== 'DUPLICATE_CONTACT' && e.status !== 409) throw e;
        const ok = await Core.confirm(`${e.message}. Update the existing record and link this WhatsApp contact to it?`, 'Existing CRM contact found');
        if (!ok) return;
        await Core.post('/whatsapp/contacts', { ...vals, updateExisting: true });
      }
      toast('Contact saved', 'Synced with CRM with duplicate check.', 'success');
      Core.render();
    }
  });

  Pages.waOpenReminderDrawer = (defaults = {}) => {
    const tmr = new Date(Date.now() + 24 * 3600000);
    tmr.setHours(10, 0, 0, 0);
    const defVal = new Date(tmr.getTime() - tmr.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    Core.formModal({
      title: 'Create Smart WhatsApp Reminder',
      fields: [
        { name: 'title', label: 'Reminder Title *', required: true, placeholder: 'Contact Rahul tomorrow at 10 AM', value: defaults.title || '' },
        { name: 'dueAt', label: 'Date & Time *', type: 'datetime-local', required: true, half: true, value: defVal },
        { name: 'recurrence', label: 'Recurrence', type: 'select', half: true, options: [
          { value: 'none', label: 'One-time' }, { value: 'daily', label: 'Daily' },
          { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }
        ], value: 'none' },
        { name: 'contactName', label: 'Contact Name', half: true, value: defaults.contactName || '' },
        { name: 'phone', label: 'WhatsApp Phone', half: true, value: defaults.phone || '', placeholder: '919825011223' },
        { name: 'description', label: 'Description / Notes', type: 'textarea', value: defaults.description || '' },
        { name: 'preparedMessage', label: 'Prepared WhatsApp Message', type: 'textarea', value: defaults.preparedMessage || '' },
        { name: 'sendMode', label: 'Action at Due Time', type: 'select', options: [
          { value: 'notify_only', label: 'Notify me inside TD One to prepare & send manually (Free)' },
          { value: 'cloud_api_template', label: 'Auto-send approved Cloud API Template (Requires consent + API)' }
        ], value: 'notify_only', half: true },
        { name: 'templateName', label: 'Approved Template Name (if Cloud API)', half: true }
      ],
      submitLabel: 'Schedule Reminder',
      onSubmit: async vals => {
        if (vals.dueAt) vals.dueAt = new Date(vals.dueAt).toISOString();
        vals.customerId = defaults.customerId || null;
        await Core.post('/whatsapp/reminders', vals);
        toast('Reminder scheduled', 'Backend scheduler will notify even if dashboard is closed.', 'success');
        Core.render();
      }
    });
  };

  Pages.waOpenTemplateDrawer = () => Core.formModal({
    title: 'Draft WhatsApp Business Template',
    fields: [
      { name: 'name', label: 'Template Name (lowercase_underscore) *', required: true, placeholder: 'invoice_payment_reminder', half: true },
      { name: 'category', label: 'Category', type: 'select', options: ['UTILITY', 'MARKETING', 'AUTHENTICATION'], value: 'UTILITY', half: true },
      { name: 'language', label: 'Language Code', value: 'en_US', half: true },
      { name: 'bodyText', label: 'Body Text (use {{1}}, {{2}} placeholders) *', type: 'textarea', required: true },
      { name: 'footerText', label: 'Footer Text (optional)' }
    ],
    submitLabel: 'Save Draft Template',
    onSubmit: async vals => {
      await Core.post('/whatsapp/templates', vals);
      toast('Template saved', 'Submit in Meta Business Manager to approve for Cloud API.', 'success');
      renderTemplates();
    }
  });

  /* ---------------- Universal Centralized Share — stays inside the OS ---------------- */
  Core.WhatsAppShare = {
    _pending: null,
    async open(opts = {}) {
      let ctx = {
        entity: opts.entity || 'share', id: opts.id || null,
        title: opts.title || 'Share via WhatsApp', message: opts.message || '',
        phone: normalizeDigits(opts.phone || ''), contactName: opts.contactName || '',
        customerId: opts.customerId || null, attachment: opts.attachment || null
      };
      if (opts.entity && opts.id) {
        try {
          const r = await Core.get(`/whatsapp/share/context?entity=${encodeURIComponent(opts.entity)}&id=${encodeURIComponent(opts.id)}`);
          ctx = { ...ctx, ...r.context };
          if (opts.message) ctx.message = opts.message;
          if (opts.phone) ctx.phone = normalizeDigits(opts.phone);
          if (opts.customerId) ctx.customerId = opts.customerId;
        } catch (e) { return toast('Cannot prepare share', e.message, 'error'); }
      }
      ctx.message = ctx.message || '';
      setPendingShare(ctx);
      Core.post('/whatsapp/share/persist', ctx).catch(() => {});
      Core.closeModal();
      if (String(location.hash || '').startsWith('#/whatsapp/inbox')) Core.render();
      else location.hash = '#/whatsapp/inbox?share=1';
    }
  };
  window.WhatsAppService = {
    share: opts => { WA.sendMode = ''; return Core.WhatsAppShare.open(opts); },
    openWeb: url => openOfficialWebWindow(url),
    openReminder: defaults => Pages.waOpenReminderDrawer(defaults),
    draftAi: params => Core.post('/whatsapp/ai/draft', params)
  };

  /* ---------------- Register Routes ---------------- */
  Core.route('whatsapp', () => renderInbox());
  Core.route('whatsapp/inbox', () => renderInbox());
  Core.route('whatsapp/web', renderWebTab);
  Core.route('whatsapp/contacts', renderContacts);
  Core.route('whatsapp/reminders', renderReminders);
  Core.route('whatsapp/templates', renderTemplates);
  Core.route('whatsapp/ai', renderAiStudio);
  Core.route('whatsapp/logs', renderLogs);
  Core.route('whatsapp/settings', renderSettings);
})();
