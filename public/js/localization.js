'use strict';
/**
 * Frontend Centralized Global Localization Engine & Reusable Inputs.
 * Uses server-backed ISO 3166-1 countries, ISO 4217 currencies, libphonenumber-js
 * validation, and Intl.NumberFormat / Intl.DateTimeFormat.
 */
(function () {
  const state = {
    context: null,
    countries: null,
    currencies: null,
    languages: null,
    messages: {}
  };

  async function ensureCountries() {
    if (state.countries) return state.countries;
    const res = await fetch('/api/localization/countries', { credentials: 'include' });
    const data = await res.json();
    state.countries = Array.isArray(data.countries) ? data.countries : [];
    return state.countries;
  }

  async function getCountryProfile(code) {
    const res = await fetch('/api/localization/countries/' + encodeURIComponent(code), { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    return data.country || null;
  }

  async function ensureCurrencies() {
    if (state.currencies) return state.currencies;
    const res = await fetch('/api/localization/currencies', { credentials: 'include' });
    const data = await res.json();
    state.currencies = Array.isArray(data.currencies) ? data.currencies : [];
    return state.currencies;
  }

  async function ensureLanguages() {
    if (state.languages) return state.languages;
    const res = await fetch('/api/localization/languages', { credentials: 'include' });
    const data = await res.json();
    state.languages = Array.isArray(data.languages) ? data.languages : [];
    return state.languages;
  }

  async function loadLanguageBundle(langCode) {
    try {
      const res = await fetch('/api/localization/i18n/' + encodeURIComponent(langCode || 'en'), { credentials: 'include' });
      const data = await res.json();
      state.messages = data.messages || {};
      document.documentElement.setAttribute('lang', data.code || 'en');
      document.documentElement.setAttribute('dir', data.dir || 'ltr');
    } catch (_) {
      document.documentElement.setAttribute('dir', 'ltr');
    }
  }

  function applyOrgLocalization(ctx) {
    if (!ctx) return;
    state.context = ctx;
    document.documentElement.setAttribute('lang', ctx.languageCode || 'en');
    document.documentElement.setAttribute('dir', ctx.languageDir || 'ltr');
    loadLanguageBundle(ctx.languageCode || 'en');
  }

  function t(key, fallback) {
    return (state.messages && state.messages[key]) || fallback || key;
  }

  function formatMoney(amount, currencyOverride, localeOverride) {
    const ctx = state.context || {};
    const code = String(currencyOverride || ctx.currencyCode || 'INR').toUpperCase();
    const locale = localeOverride || (currencyOverride ? undefined : (ctx.currencyLocale || ctx.numberFormat)) || 'en-IN';
    try {
      const digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: code,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      }).format(Number(amount) || 0);
    } catch (_) {
      return `${code} ${(Number(amount) || 0).toFixed(2)}`;
    }
  }

  function formatMoneyShort(amount, currencyOverride) {
    const ctx = state.context || {};
    const code = String(currencyOverride || ctx.currencyCode || 'INR').toUpperCase();
    const n = Number(amount) || 0;
    const sym = (() => {
      try {
        return new Intl.NumberFormat(ctx.currencyLocale || 'en', { style: 'currency', currency: code })
          .formatToParts(0).find(p => p.type === 'currency')?.value || code;
      } catch (_) { return code; }
    })();
    if (code === 'INR') {
      if (Math.abs(n) >= 1e7) return sym + (n / 1e7).toFixed(2) + ' Cr';
      if (Math.abs(n) >= 1e5) return sym + (n / 1e5).toFixed(2) + ' L';
      if (Math.abs(n) >= 1e3) return sym + (n / 1e3).toFixed(1) + 'K';
      return formatMoney(n, code);
    }
    if (Math.abs(n) >= 1e9) return sym + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return sym + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return sym + (n / 1e3).toFixed(1) + 'K';
    return formatMoney(n, code);
  }

  function formatDate(d) {
    if (!d) return '-';
    const dt = new Date(d);
    if (isNaN(dt)) return '-';
    const ctx = state.context || {};
    const locale = ctx.numberFormat || 'en-IN';
    try {
      return new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: ctx.timezone || undefined
      }).format(dt);
    } catch (_) {
      return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }

  async function validatePhone(phone, countryCode, extension) {
    const res = await fetch('/api/localization/phone/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ phone, countryCode, extension })
    });
    return res.json();
  }

  /* Reusable searchable ISO 3166-1 country dropdown */
  function renderCountryOptions(countries, selectedCode) {
    const sel = String(selectedCode || '').toUpperCase();
    return countries.map(c =>
      `<option value="${Core.esc(c.code)}" ${c.code === sel ? 'selected' : ''}>${Core.esc((c.flag ? c.flag + ' ' : '') + c.name + ' (' + c.code + ') ' + (c.callingCode || ''))}</option>`
    ).join('');
  }

  function countrySelectHtml({ id, name, countries, value, placeholder }) {
    return `<div class="loc-country-search">
      <input type="search" id="${Core.esc(id)}-search" placeholder="Search 250 countries by name, ISO or +code..." autocomplete="off">
      <select id="${Core.esc(id)}" name="${Core.esc(name || 'countryCode')}">
        ${placeholder ? `<option value="">${Core.esc(placeholder)}</option>` : ''}
        ${renderCountryOptions(countries, value)}
      </select>
    </div>`;
  }

  function bindCountrySearch(id, countries, onChange) {
    const search = document.getElementById(id + '-search');
    const select = document.getElementById(id);
    if (!select) return;
    if (search) {
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        const cur = select.value;
        const filtered = countries.filter(c => !q
          || c.name.toLowerCase().includes(q)
          || c.code.toLowerCase().includes(q)
          || c.alpha3.toLowerCase().includes(q)
          || String(c.callingCode || '').includes(q));
        select.innerHTML = renderCountryOptions(filtered, cur);
        if (filtered.length === 1 && onChange) onChange(select.value);
      });
    }
    if (onChange) {
      select.addEventListener('change', () => onChange(select.value));
    }
  }

  /* Reusable Global Phone Input with country flag, calling code, validation & extension */
  function phoneInputHtml({ id, name, countries, countryCode, value, extension }) {
    const sel = String(countryCode || state.context?.countryCode || 'IN').toUpperCase();
    return `<div>
      <div class="loc-phone-wrap">
        <select id="${Core.esc(id)}-cc" aria-label="Country calling code">
          ${countries.filter(c => c.callingCode).map(c =>
            `<option value="${Core.esc(c.code)}" ${c.code === sel ? 'selected' : ''}>${Core.esc((c.flag || '') + ' ' + c.code + ' ' + c.callingCode)}</option>`
          ).join('')}
        </select>
        <input id="${Core.esc(id)}" name="${Core.esc(name || 'phone')}" type="tel" value="${Core.esc(value || '')}" placeholder="Local or +international number">
        <input id="${Core.esc(id)}-ext" name="${Core.esc((name || 'phone') + 'Extension')}" type="text" value="${Core.esc(extension || '')}" placeholder="Ext.">
      </div>
      <small id="${Core.esc(id)}-hint" class="loc-phone-hint">Validated via libphonenumber-js; stored in E.164 format.</small>
    </div>`;
  }

  function bindPhoneValidation(id) {
    const cc = document.getElementById(id + '-cc');
    const inp = document.getElementById(id);
    const ext = document.getElementById(id + '-ext');
    const hint = document.getElementById(id + '-hint');
    if (!inp || !hint) return;
    const run = async () => {
      const val = inp.value.trim();
      if (!val) {
        hint.className = 'loc-phone-hint';
        hint.textContent = 'Optional — validated via libphonenumber-js and stored in E.164 format.';
        return;
      }
      try {
        const res = await validatePhone(val, cc ? cc.value : '', ext ? ext.value : '');
        if (res.valid) {
          hint.className = 'loc-phone-hint is-valid';
          hint.textContent = `Valid (${res.type || 'NUMBER'}): ${res.display} · E.164: ${res.e164}`;
        } else {
          hint.className = 'loc-phone-hint is-invalid';
          hint.textContent = res.error || 'Invalid phone number';
        }
      } catch (_) {}
    };
    inp.addEventListener('blur', run);
    if (cc) cc.addEventListener('change', run);
    if (ext) ext.addEventListener('blur', run);
  }

  window.LocalizationUI = {
    state,
    ensureCountries,
    getCountryProfile,
    ensureCurrencies,
    ensureLanguages,
    loadLanguageBundle,
    applyOrgLocalization,
    t,
    formatMoney,
    formatMoneyShort,
    formatDate,
    validatePhone,
    countrySelectHtml,
    bindCountrySearch,
    phoneInputHtml,
    bindPhoneValidation
  };
})();
