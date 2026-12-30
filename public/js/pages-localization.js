'use strict';
/**
 * Super Admin Pages:
 *  - #/admin/localization : Global Localization & Compliance Settings
 *  - Pages.openCreateOrgModal() : Country-driven Organization Creation Wizard
 */
window.Pages = window.Pages || {};

Core.route('admin/localization', async () => {
  const [data, countriesResp, ratesResp] = await Promise.all([
    Core.get('/localization/platform-settings'),
    Core.get('/localization/countries?all=true'),
    Core.get('/localization/exchange-rates')
  ]);
  const s = data.settings || {};
  const stats = data.stats || {};
  const enabledLabel = Array.isArray(s.enabledCountries) && s.enabledCountries.length
    ? `${s.enabledCountries.length} restricted countries`
    : `All ${stats.totalCountries} ISO 3166-1 countries enabled`;

  document.getElementById('content').innerHTML = `
    ${Core.pageHead(
      LocalizationUI.t('localization.title', 'Global Localization & Compliance'),
      LocalizationUI.t('localization.subtitle', 'Countries, currencies, languages, tax modules, phone validation and provider limits'),
      Core.state.user.role === 'super_admin'
        ? '<button class="btn btn-gold" onclick="Pages.openCreateOrgModal()">+ Create Organization</button>'
        : ''
    )}

    <div class="loc-banner">
      <b>Legal &amp; Compliance Boundary:</b> Reference tax modules link directly to official government portals and record effective dates.
      Tech Defenders One does <b>not</b> claim government certification and never displays fabricated verification badges. Unconfigured jurisdictions require manual advisor review.
    </div>

    <div class="kpi-grid">
      ${Core.kpi('ISO 3166-1 Countries', stats.totalCountries, enabledLabel)}
      ${Core.kpi('ISO 4217 Currencies', stats.totalCurrencies, '0, 2 & 3-decimal minor units')}
      ${Core.kpi('Languages (incl. RTL)', stats.totalLanguages, 'Arabic RTL supported')}
      ${Core.kpi('Phone Regions', stats.phoneCountries, 'libphonenumber-js E.164')}
    </div>

    <div class="card card-pad" style="margin-top:16px">
      <div class="section-title"><h3>Platform Localization Defaults</h3></div>
      <form id="platform-loc-form">
        <div class="grid-3">
          <label class="field"><span>Default Country (new orgs)</span>
            ${LocalizationUI.countrySelectHtml({ id: 'plat-country', name: 'defaultCountry', countries: countriesResp.countries, value: s.defaultCountry || 'IN' })}
          </label>
          <label class="field"><span>Enabled Country Codes (blank = all 250)</span>
            <input name="enabledCountries" value="${Core.esc((s.enabledCountries || []).join(', '))}" placeholder="e.g. IN, US, GB, AE, DE, JP, CA">
          </label>
          <label class="field"><span>Enabled Languages</span>
            <input name="enabledLanguages" value="${Core.esc((s.enabledLanguages || data.languages.map(l => l.code)).join(', '))}" placeholder="en, hi, gu, ar, fr, de, es, pt, ja, zh">
          </label>
        </div>
        <button class="btn btn-gold" type="submit">Save Platform Settings</button>
      </form>
    </div>

    <section class="section-block" style="margin-top:20px">
      <h3>Country Compliance Modules &amp; Official Sources</h3>
      ${Core.table([
        { label: 'Country', render: m => `<b>${Core.esc(m.countryCode)}</b> — ${Core.esc(m.jurisdiction)}` },
        { label: 'Tax System', render: m => Core.badge(m.taxSystem) },
        { label: 'Status', render: m => `<span class="loc-chip is-ref">${Core.esc(m.verificationStatus.replace(/_/g, ' '))}</span>` },
        { label: 'Effective / Verified', render: m => `${Core.esc(m.effectiveDate || '—')} / ${Core.esc(m.lastVerifiedDate || '—')}` },
        { label: 'Official Source', render: m => m.sourceUrl ? `<a class="loc-source-link" href="${Core.esc(m.sourceUrl)}" target="_blank" rel="noopener">${Core.esc(m.sourceUrl)}</a>` : 'Manual' }
      ], data.complianceModules || [], { emptyTitle: 'No compliance modules' })}
    </section>

    <section class="section-block" style="margin-top:20px">
      <h3>Global Integration Country Compatibility</h3>
      ${Core.table([
        { label: 'Category', key: 'category' },
        { label: 'Provider', key: 'provider' },
        { label: 'Supported Countries', render: r => Core.esc((r.supportedCountries || []).join(', ')) },
        { label: 'Registration / Legal Requirements', key: 'registrationRequirements' },
        { label: 'Limitations', key: 'restrictions' }
      ], data.integrationsMatrix || [], { emptyTitle: 'No integrations' })}
    </section>

    <section class="section-block" style="margin-top:20px">
      <div class="section-title">
        <h3>Supported Languages (UI Chrome Only)</h3>
      </div>
      <div class="loc-tag-row">
        ${(data.languages || []).map(l => `<span class="loc-chip">${Core.esc(l.nativeName)} · ${Core.esc(l.name)} (${Core.esc(l.code.toUpperCase())}, ${Core.esc(l.dir.toUpperCase())})</span>`).join('')}
      </div>
    </section>

    <section class="section-block" style="margin-top:20px">
      <div class="section-title">
        <h3>Exchange Rate Snapshots (Active Org)</h3>
        <button class="btn btn-outline btn-sm" onclick="Pages.openAddRateModal()">+ Add Rate</button>
      </div>
      ${Core.table([
        { label: 'Date', key: 'rateDate' },
        { label: 'Pair', render: r => `<b>${Core.esc(r.fromCurrency)} → ${Core.esc(r.toCurrency)}</b>` },
        { label: 'Rate', key: 'rate' },
        { label: 'Source', key: 'source' }
      ], ratesResp.rates || [], { emptyTitle: 'No exchange rate snapshots yet', emptyText: 'Add a snapshot rate for multi-currency reporting. Historical transaction amounts never change.' })}
    </section>

    <section class="section-block" style="margin-top:20px">
      <h3>Country Configuration Audit History</h3>
      ${Core.table([
        { label: 'When', render: h => Core.fmtDate(h.createdAt) },
        { label: 'Scope', render: h => Core.badge(h.scope || 'org') },
        { label: 'Actor', key: 'actorEmail' },
        { label: 'Summary', key: 'summary' }
      ], data.history || [], { emptyTitle: 'No configuration changes logged yet' })}
    </section>
  `;

  LocalizationUI.bindCountrySearch('plat-country', countriesResp.countries);
  document.getElementById('platform-loc-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const parseList = str => String(str || '').split(',').map(x => x.trim()).filter(Boolean);
    try {
      await Core.patch('/localization/platform-settings', {
        defaultCountry: fd.get('defaultCountry'),
        enabledCountries: parseList(fd.get('enabledCountries')),
        enabledLanguages: parseList(fd.get('enabledLanguages'))
      });
      toast('Saved', 'Platform global localization updated', 'success');
      Core.render();
    } catch (err) { toast('Save failed', err.message, 'error'); }
  });
});

Pages.openAddRateModal = () => {
  Core.formModal({
    title: 'Add Exchange Rate Snapshot',
    fields: [
      { name: 'fromCurrency', label: 'From ISO 4217 Currency', required: true, value: 'USD', half: true },
      { name: 'toCurrency', label: 'To ISO 4217 Currency', required: true, value: Core.state.org?.currencyCode || 'INR', half: true },
      { name: 'rate', label: 'Exchange Rate (1 From = X To)', type: 'number', step: '0.000001', required: true, half: true },
      { name: 'rateDate', label: 'Effective Date', type: 'date', value: new Date().toISOString().slice(0, 10), half: true },
      { name: 'source', label: 'Source Reference', value: 'manual', placeholder: 'e.g. central-bank / manual' }
    ],
    submitLabel: 'Save Rate',
    onSubmit: async v => {
      await Core.post('/localization/exchange-rates', v);
      toast('Saved', 'Exchange rate snapshot recorded', 'success');
      Core.render();
    }
  });
};

Pages.openCreateOrgModal = async () => {
  const [countries, currencies, languages] = await Promise.all([
    LocalizationUI.ensureCountries(),
    LocalizationUI.ensureCurrencies(),
    LocalizationUI.ensureLanguages()
  ]);

  const modal = Core.openModal({
    title: 'Create Global Organization',
    wide: true,
    body: `<form id="create-org-form">
      <div class="grid-2">
        <label class="field"><span>Organization Name *</span><input name="name" required placeholder="e.g. Acme UK Ltd"></label>
        <label class="field"><span>Legal Business Name *</span><input name="legalName" required placeholder="Registered legal entity name"></label>
        <label class="field"><span>Country (ISO 3166-1 — 250 supported) *</span>
          ${LocalizationUI.countrySelectHtml({ id: 'org-country', name: 'countryCode', countries, value: 'US' })}
        </label>
        <label class="field"><span>Business Type</span>
          <select name="businessType">
            <option value="company">Company / Corporation / LLC</option>
            <option value="partnership">Partnership / LLP</option>
            <option value="sole_proprietor">Sole Proprietor / Individual</option>
            <option value="nonprofit">Non-profit / NGO</option>
            <option value="branch">Branch / Representative Office</option>
          </select>
        </label>
      </div>

      <div id="org-country-dynamic"></div>

      <div class="grid-3" style="margin-top:8px">
        <label class="field"><span>Default Currency (ISO 4217)</span>
          <select id="org-currency" name="currencyCode">
            ${currencies.map(c => `<option value="${Core.esc(c.code)}">${Core.esc(c.code + ' — ' + c.name + ' (' + c.symbol + ')')}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Default Language</span>
          <select id="org-language" name="languageCode">
            ${languages.map(l => `<option value="${Core.esc(l.code)}">${Core.esc(l.name + ' (' + l.nativeName + ')')}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>Time Zone (IANA)</span>
          <select id="org-timezone" name="timezone"></select>
        </label>
      </div>

      <div class="grid-2" style="margin-top:8px">
        <label class="field"><span>Email</span><input name="email" type="email" placeholder="ops@company.com"></label>
        <label class="field"><span>Organization Phone (E.164)</span>
          ${LocalizationUI.phoneInputHtml({ id: 'org-phone', name: 'phone', countries, countryCode: 'US' })}
        </label>
      </div>

      <div class="grid-2" style="margin-top:8px">
        <label class="field"><span>Business Address</span><input name="addressLine1" placeholder="Street address"></label>
        <label class="field"><span>City</span><input name="city" placeholder="City"></label>
      </div>

      <div id="org-legal-fields" style="margin-top:10px"></div>

      <div class="loc-review-box" id="org-review-box"></div>
      <label class="check" style="margin-top:10px">
        <input type="checkbox" name="reviewedAndApproved" required>
        I have reviewed the selected country, currency, tax jurisdiction, and compliance disclaimer before activating this organization.
      </label>
    </form>`,
    footer: '<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-gold" form="create-org-form" type="submit">Create Organization</button>'
  });

  const populateForCountry = async code => {
    const profile = await LocalizationUI.getCountryProfile(code);
    if (!profile) return;
    const curSel = document.getElementById('org-currency');
    const langSel = document.getElementById('org-language');
    const tzSel = document.getElementById('org-timezone');
    const phoneCc = document.getElementById('org-phone-cc');
    if (curSel) curSel.value = profile.defaultCurrency;
    if (langSel) langSel.value = profile.defaultLanguage;
    if (tzSel) tzSel.innerHTML = (profile.timezones || ['UTC']).map(z => `<option value="${Core.esc(z)}">${Core.esc(z)}</option>`).join('');
    if (phoneCc) phoneCc.value = profile.code;

    const dyn = document.getElementById('org-country-dynamic');
    const regionField = profile.hasSubdivisions
      ? `<select name="region">${profile.subdivisions.map(sub => `<option value="${Core.esc(sub.name)}">${Core.esc(sub.name + ' (' + sub.code + ')')}</option>`).join('')}</select>`
      : `<input name="region" placeholder="${Core.esc(profile.address.regionLabel)}">`;
    if (dyn) {
      dyn.innerHTML = `<div class="grid-3" style="margin-top:8px">
        <label class="field"><span>${Core.esc(profile.address.regionLabel)}</span>${regionField}</label>
        <label class="field"><span>${Core.esc(profile.address.postalLabel)}</span><input name="postalCode" placeholder="${Core.esc(profile.address.postalExample || '')}"></label>
        <label class="field"><span>Tax Registration Status</span>
          <select name="taxRegistrationStatus">
            ${(profile.compliance.registrationStatuses || ['not_registered', 'registered', 'exempt']).map(st => `<option value="${Core.esc(st)}">${Core.esc(st.replace(/_/g, ' '))}</option>`).join('')}
          </select>
        </label>
      </div>`;
    }

    const legal = document.getElementById('org-legal-fields');
    if (legal) {
      legal.innerHTML = `<div class="loc-banner ${profile.compliance.isFallback ? 'is-warn' : ''}">
        <b>${Core.esc(profile.compliance.jurisdiction)}</b> · Tax system: <b>${Core.esc(profile.compliance.taxSystem)}</b>
        <span class="loc-chip ${profile.compliance.isFallback ? 'is-manual' : 'is-ref'}" style="margin-left:6px">${Core.esc(profile.compliance.verificationStatus.replace(/_/g, ' '))}</span>
        <div style="margin-top:4px">${Core.esc(profile.compliance.certificationDisclaimer)}</div>
        ${profile.compliance.sourceUrl ? `<a class="loc-source-link" href="${Core.esc(profile.compliance.sourceUrl)}" target="_blank" rel="noopener">Official source: ${Core.esc(profile.compliance.sourceUrl)}</a>` : ''}
      </div>
      <div class="grid-2">
        ${(profile.compliance.businessIdFields || []).map(f =>
          `<label class="field"><span>${Core.esc(f.label)} <small>(${f.required ? 'mandatory' : 'optional'} · ${Core.esc(f.issuedBy)})</small></span>
            <input name="taxId_${Core.esc(f.key)}" placeholder="${Core.esc(f.example || f.help || '')}">
          </label>`
        ).join('')}
      </div>`;
    }

    const review = document.getElementById('org-review-box');
    if (review) {
      review.innerHTML = `<b>Configuration Review Summary:</b> ${Core.esc(profile.flag)} ${Core.esc(profile.name)} (${Core.esc(profile.code)}) · Currency: <b>${Core.esc(profile.defaultCurrency)}</b> (${profile.currencyMeta?.minorUnits ?? 2} decimals) · Calling Code: <b>${Core.esc(profile.callingCode)}</b> · Tax: <b>${Core.esc(profile.compliance.taxLabel)}</b> · Date format: <b>${Core.esc(profile.address.dateFormat)}</b>`;
    }
  };

  LocalizationUI.bindCountrySearch('org-country', countries, populateForCountry);
  LocalizationUI.bindPhoneValidation('org-phone');
  await populateForCountry('US');

  const form = document.getElementById('create-org-form');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(form);
    const taxIds = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('taxId_') && String(v).trim()) taxIds[k.slice(6)] = String(v).trim();
    }
    try {
      await Core.post('/admin/organizations', {
        name: fd.get('name'),
        legalName: fd.get('legalName'),
        countryCode: fd.get('countryCode'),
        businessType: fd.get('businessType'),
        currencyCode: fd.get('currencyCode'),
        languageCode: fd.get('languageCode'),
        timezone: fd.get('timezone'),
        email: fd.get('email'),
        phone: fd.get('phone'),
        phoneExtension: fd.get('phoneExtension'),
        addressLine1: fd.get('addressLine1'),
        city: fd.get('city'),
        region: fd.get('region'),
        postalCode: fd.get('postalCode'),
        taxRegistrationStatus: fd.get('taxRegistrationStatus'),
        taxIds,
        reviewedAndApproved: fd.get('reviewedAndApproved') === 'on'
      });
      modal.close();
      toast('Organization created', 'Country configuration applied safely', 'success');
      Core.render();
    } catch (err) {
      toast('Creation failed', err.message, 'error');
    }
  });
};
