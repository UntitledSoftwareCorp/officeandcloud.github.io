'use strict';

(() => {
  const monthLabel = new Intl.DateTimeFormat('en-GB', {timeZone:'UTC', month:'long', year:'numeric'});
  const dateLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone:'UTC', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
  });
  const stamp = value => dateLabel.format(new Date(value));
  const count = n => n.toLocaleString('en-GB');
  const duration = minutes => {
    if (!minutes) return '0 min';
    if (minutes < 1) return '<1 min';
    const total = Math.round(minutes);
    if (total < 60) return total + ' min';
    return count(Math.floor(total / 60)) + ' h' + (total % 60 ? ' ' + total % 60 + ' min' : '');
  };
  const percent = value => {
    if (!Number.isFinite(value)) return '—';
    if (value > 99.99 && value < 100) return '>99.99%';
    if (value > 0 && value < 0.01) return '<0.01%';
    return +value.toFixed(2) + '%';
  };
  const clientLabel = client => client === null ? 'All clients' : client || 'No client';
  const providers = {m365:'Microsoft 365', google:'Google Workspace'};
  const infrastructure = {aws:'AWS EC2', azure:'Azure Virtual Machines', gcp:'Google Cloud Compute Engine'};
  const familyLabel = {uptime:'Uptime', backup:'Backups', ...providers, infrastructure:'Cloud accounts'};
  const kindLabel = {network:'Network', website:'Website', server:'Server', job:'Job', backup:'Backup', ...providers, ...infrastructure};
  const company = 'Office & Cloud';
  // Use only text nodes for user, directory and service data, on screen and in print.
  function add(parent, tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = 'month-' + cls;
    if (value != null) el.textContent = value;
    parent.append(el);
    return el;
  }

  function metrics(parent, data) {
    const group = add(parent, 'dl', 'stats');
    function stat(label, value, detail) {
      const cell = add(group, 'div');
      add(cell, 'dt', '', label);
      add(cell, 'dd', '', value);
      add(cell, 'dd', 'sub', detail);
    }
    const {successes, failures} = data.backups;
    const jobs = successes + failures;
    stat('Overall uptime', percent(data.availability), data.knownMinutes
      ? duration(data.downMinutes) + ' down across all monitors' : 'No measured time');
    stat('Backup success', jobs ? percent(100 * successes / jobs) : '—', jobs
      ? count(successes) + ' passed · ' + count(failures) + ' failed' : 'No backup results');
    for (const [kind,label] of Object.entries(providers)) {
      const cloud = data.monitors.filter(m => m.kind === kind);
      const observed = cloud.reduce((sum, m) => sum + m.knownMinutes, 0);
      const down = cloud.reduce((sum, m) => sum + m.downMinutes, 0);
      stat(label, observed ? percent(100 * (1 - down / observed)) : '—',
        observed ? duration(observed) + ' monitored' : 'No measured time');
    }
  }

  function history(parent, data, month) {
    const section = add(parent, 'section', 'history');
    const head = add(section, 'div', 'section');
    add(head, 'h3', '', 'Daily service health');
    const states = {good:'Healthy',issue:'Incident',empty:'No data',future:'Upcoming'};
    const legend = add(head, 'div', 'key');
    for (const key of ['good','issue','empty']) {
      const item = add(legend, 'span');
      add(item, 'i', key);
      item.append(states[key]);
    }
    const [year, number] = month.split('-').map(Number);
    const dayCount = new Date(Date.UTC(year, number, 0)).getUTCDate();
    const days = new Map(data.days.map(day => [day.date, day]));
    const lastDate = new Date().toISOString().slice(0,10);
    const ticks = [1,8,15,22,dayCount];
    for (const [kind, label] of Object.entries(familyLabel)) {
      const row = add(section, 'div', 'history-row');
      add(row, 'span', '', label);
      const strip = add(row, 'div', 'strip');
      const issues = [], unknown = [];
      for (let i=1; i<=dayCount; i++) {
        const date = month + '-' + String(i).padStart(2, '0');
        const day = days.get(date)?.byKind?.[kind];
        const key = date > lastDate ? 'future' : !day?.knownMinutes ? 'empty' : day.downMinutes ? 'issue' : 'good';
        if (key === 'issue') issues.push(i);
        if (key === 'empty') unknown.push(i);
        const cell = add(strip, 'i', key);
        cell.title = date + ' · ' + states[key] + (day?.knownMinutes
          ? ' · ' + percent(day.availability) + ' over ' + duration(day.knownMinutes) : '');
      }
      strip.setAttribute('role','img');
      strip.setAttribute('aria-label', label + '. Incident days ' + (issues.join(', ') || 'none')
        + '. Days without recorded time ' + (unknown.join(', ') || 'none') + '.');
    }
    const dates = add(section, 'div', 'history-row');
    add(dates, 'span', 'sub', 'Day in UTC');
    const strip = add(dates, 'div', 'strip');
    for (let i=1; i<=dayCount; i++) add(strip, 'span', '', ticks.includes(i) ? i : '');
    add(section, 'p', 'sub', 'An incident marks a day with a failed or overdue check. The uptime row covers servers, networks, websites and jobs.');
  }

  function incidents(parent, records, monitors) {
    const head = add(parent, 'div', 'section');
    add(head, 'h3', '', 'Incident log');
    const removed = new Map(monitors.map(m => [m.id,m.removedAt]));
    const retired = event => event.endedAt && event.ids.some(id => removed.get(id) === event.endedAt);
    const resolved = records.filter(e => e.endedAt && !retired(e)).length;
    if (!records.length) {
      add(parent, 'p', 'sub', 'No incidents recorded for this selection.');
      return;
    }
    add(head, 'strong', 'summary', count(resolved) + ' of ' + count(records.length) + ' resolved');
    const log = add(parent, 'ol', 'log');
    for (const incident of [...records].sort((a,b) => b.startedAt.localeCompare(a.startedAt))) {
      const row = add(log, 'li');
      const start = add(row, 'time', '', stamp(incident.startedAt));
      start.dateTime = incident.startedAt;
      const copy = add(row, 'div');
      add(copy, 'strong', '', incident.group || incident.names.join(', '));
      const scope = [clientLabel(incident.client)];
      if (incident.group) scope.push(incident.names.join(', '));
      add(copy, 'div', 'sub', scope.join(' · '));
      if (incident.acknowledgedAt) add(copy, 'div', 'sub', 'Acknowledged ' + stamp(incident.acknowledgedAt));
      const status = add(row, 'div', 'outcome');
      add(status, 'strong', incident.endedAt ? 'closed' : 'open',
        retired(incident) ? 'Monitor removed' : incident.endedAt ? 'Resolved' : 'Open');
      add(status, 'div', 'sub', incident.endedAt ? stamp(incident.endedAt) : 'At report cutoff');
    }
  }

  function cloudDetails(parent, kind, tenants) {
    if (!tenants.length) return;
    const google = kind === 'google';
    add(add(parent, 'div', 'section'), 'h3', '', providers[kind] + ' snapshots');
    if (google) add(parent, 'p', 'sub', 'Service status is provider-wide. User and storage figures appear when an administrator connects usage reports.');
    for (const tenant of tenants) {
      const item = add(parent, 'div', 'snapshot');
      item.dataset.kind = kind;
      add(item, 'strong', '', tenant.name + ' · ' + clientLabel(tenant.client));
      const cloud = tenant.cloud;
      if (!cloud || cloud.error) {
        add(item, 'p', 'sub', 'Service details unavailable at the last check.');
        continue;
      }
      const details = Object.entries(cloud.services || {}).map(([name, status]) => name + ' ' + status);
      add(item, 'p', '', details.join(' · ') || 'No service details available.');
      const extra = [];
      if (google) {
        for (const [field, label] of [['users','users'],['activeUsers','signed in over the past 30 days'],['suspendedUsers','suspended']]) {
          if (Number.isFinite(cloud[field])) extra.push(count(cloud[field]) + ' ' + label);
        }
        if (Number.isFinite(cloud.storageUsedMB)) {
          extra.push(count(cloud.storageUsedMB) + ' MB used');
        }
        if (cloud.storageTotalMB > 0) extra.push('Configured limit ' + count(cloud.storageTotalMB) + ' MB');
        if (cloud.usageDate) extra.push('Usage on ' + cloud.usageDate);
      } else {
        if (Number.isFinite(cloud.licensesUsed) && Number.isFinite(cloud.licensesTotal)) {
          extra.push(count(cloud.licensesUsed) + ' of ' + count(cloud.licensesTotal) + ' licences used');
        }
        if (Number.isFinite(cloud.maxMailboxPercent)) extra.push('Highest mailbox usage ' + percent(cloud.maxMailboxPercent));
      }
      if (cloud.observedAt || tenant.lastSeen) extra.push('Observed ' + stamp(cloud.observedAt || tenant.lastSeen));
      if (extra.length) add(item, 'p', 'sub', extra.join(' · '));
    }
  }

  function monitorDetails(parent, monitors) {
    if (!monitors.length) return;
    add(add(parent, 'div', 'section'), 'h3', '', 'Monitor coverage');
    const list = add(parent, 'ul', 'coverage');
    for (const monitor of monitors) {
      const row = add(list, 'li');
      const name = add(row, 'div');
      add(name, 'strong', '', monitor.name);
      add(name, 'p', 'sub', [clientLabel(monitor.client), kindLabel[monitor.kind],
        monitor.removedAt ? 'Removed ' + stamp(monitor.removedAt) : ''].filter(Boolean).join(' · '));
      const details = add(row, 'div');
      const metric = Object.hasOwn(infrastructure, monitor.kind) ? ' monitor health' : ' uptime';
      add(details, 'strong', '', monitor.knownMinutes ? percent(monitor.availability) + metric : 'No measured time');
      if (monitor.knownMinutes) add(details, 'p', 'sub', duration(monitor.knownMinutes) + ' observed · ' + duration(monitor.downMinutes) + ' down');
      if (monitor.kind === 'backup') add(details, 'p', 'sub', count(monitor.successes) + ' passed · ' + count(monitor.failures) + ' failed');
    }
  }

  function vmDetails(parent, accounts) {
    if (!accounts.length) return;
    add(add(parent, 'div', 'section'), 'h3', '', 'Cloud accounts');
    add(parent, 'p', 'sub', 'Last virtual machine reading for each account in this period. Unhealthy machines are included in the total. Each account counts as one monitor. Health reflects failed checks, missed readings and stopped machines where alerts are enabled.');
    for (const {kind, name, client, cloud, lastSeen} of accounts) {
      const item = add(parent, 'div', 'snapshot');
      item.dataset.kind = kind;
      add(item, 'strong', '', infrastructure[kind] + ' · ' + name + ' · ' + clientLabel(client));
      if (!cloud || cloud.error) {
        add(item, 'p', 'sub', 'The last collection failed. Previous counts are omitted.');
        continue;
      }
      const summary = add(item, 'dl', 'vms');
      for (const key of ['total','running','stopped','other','unhealthy','regions']) {
        const field = add(summary, 'div');
        add(field, 'dt', '', key[0].toUpperCase() + key.slice(1));
        add(field, 'dd', '', Number.isFinite(cloud[key]) ? count(cloud[key]) : '—');
      }
      const observed = cloud.observedAt || lastSeen;
      add(item, 'p', 'sub', 'Stopped VM alerts ' + (cloud.alertOnStopped ? 'on' : 'off')
        + (observed ? ' · Observed ' + stamp(observed) : ''));
    }
  }

  const billing = {aws:'AWS', azure:'Azure', gcp:'Google Cloud'};
  const asOf = new Intl.DateTimeFormat('en-GB', {
    timeZone:'UTC', day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'
  });
  async function readCosts(api, params) {
    try {
      const data = await api('/v1/sites', {action:'report',...params});
      if (data.month !== params.month || !Array.isArray(data.rows)) return null;
      // Don't present a partial or mismatched selection as a complete report.
      if (data.rows.some(row => !row.id || !Object.hasOwn(billing, row.kind)
        || (params.client !== undefined && row.client !== params.client))) return null;
      return data.rows;
    } catch { return null; }
  }

  function money(amount, currency) {
    const options = {maximumFractionDigits:4};
    if (currency) Object.assign(options, {style:'currency', currency, currencyDisplay:'code'});
    const format = new Intl.NumberFormat('en-GB', options);
    // Preserve the sign of very small credits and charges instead of reporting zero.
    if (amount && Math.abs(amount) < 0.0001) {
      return (amount < 0 ? '> ' : '< ') + format.format(Math.sign(amount) * 0.0001);
    }
    return format.format(amount);
  }

  function providerCost(parent, row, month) {
    const line = add(parent, 'div', 'cost');
    line.dataset.kind = row.kind;
    const scope = row.kind === 'aws' ? 'Cost allocation tag · ' + row.tagKey + ' = ' + row.tagValue
      : row.kind === 'azure' ? 'Resource group · ' + row.resourceGroup : 'Project · ' + row.projectId;
    const source = add(line, 'div');
    add(source, 'strong', '', billing[row.kind]);
    add(source, 'p', 'sub', scope);
    const currency = typeof row.currency === 'string' && /^[A-Z]{3}$/.test(row.currency) ? row.currency : null;
    const at = Date.parse(row.at);
    const current = month === new Date().toISOString().slice(0,7);
    const dated = Number.isFinite(at);
    const measured = currency && Number.isFinite(row.amount) && (!dated || at >= Date.parse(month + '-01T00:00:00Z'));
    const stale = measured && (row.error || (current && (!dated || Date.now() - at > 48*3600000)));
    const state = measured ? stale ? 'stale' : 'ready'
      : row.error || row.amount != null ? 'unavailable' : 'pending';
    line.dataset.state = state;
    const amount = add(line, 'div', 'cost-value');
    const labels = {stale:'Stale · last known', ready:'Reported', unavailable:'Unavailable', pending:'Pending'};
    add(amount, 'strong', '', measured ? money(row.amount, currency) : labels[state]);
    const messages = {authorization:'Billing access required', configuration:'Check billing setup',
      collection:'Collection failed', unavailable:'No billing data'};
    const status = measured ? [labels[state], row.estimated ? 'Estimated' : '', dated ? asOf.format(at) + ' UTC' : '']
      : [state === 'pending' ? 'Awaiting the first reading' : 'No usable reading'];
    if (Object.hasOwn(messages, row.error)) {
      if (!measured) status.length = 0;
      status.push(messages[row.error]);
    }
    add(amount, 'p', 'sub', status.filter(Boolean).join(' · '));
    const budget = add(line, 'div', 'cost-budget');
    add(budget, 'p', 'sub', 'Monthly budget');
    if (!Number.isFinite(row.budget)) {
      add(budget, 'span', '', 'Not set');
      return;
    }
    add(budget, 'strong', '', money(row.budget, currency));
    if (!currency) add(budget, 'p', 'sub', 'Billing currency pending');
    if (state === 'ready') {
      const over = row.amount > row.budget;
      add(budget, 'p', over ? 'open' : 'sub', over ? 'Over budget' : row.amount === row.budget ? 'At budget' : 'Within budget');
    }
  }

  function websiteCosts(parent, rows, month) {
    add(add(parent, 'div', 'section'), 'h3', '', 'Website solution costs');
    if (!rows) {
      add(parent, 'p', 'sub', 'Website costs could not be loaded for this selection. This report excludes billing data.');
      return;
    }
    if (!rows.length) {
      add(parent, 'p', 'sub', 'No website costs assigned for this month.');
      return;
    }
    add(parent, 'p', 'sub', 'Each line shows the selected month’s costs for the assigned resources in the provider’s billing currency. Budgets apply to individual lines. Daily updates may lag.');
    const sites = new Map();
    for (const row of rows) {
      if (!sites.has(row.id)) sites.set(row.id, []);
      sites.get(row.id).push(row);
    }
    for (const group of sites.values()) {
      const {name,domain,client} = group[0];
      const site = add(parent, 'section', 'site');
      const heading = add(site, 'h4');
      add(heading, 'strong', '', name);
      add(heading, 'span', 'sub', domain + ' · ' + clientLabel(client));
      for (const row of group) providerCost(site,row,month);
    }
  }

  function draw(paper, data, month, client, brand) {
    const heading = add(paper, 'header', 'mast');
    const mark = add(heading, 'strong', 'brand', brand || company);
    add(heading, 'span', '', monthLabel.format(new Date(month + '-01T00:00:00Z')));
    add(paper, 'h2', '', 'Monthly IT health report');
    const prepared = add(paper, 'p', 'for', 'Prepared for ');
    add(prepared, 'strong', '', clientLabel(client));
    const current = month === new Date().toISOString().slice(0,7);
    add(paper, 'p', 'sub', current ? 'Month to date through ' + stamp(data.to) + ' UTC' : 'Calendar month in UTC');
    const usable = data.knownMinutes || data.incidents.length || data.backups.successes || data.backups.failures || data.cloud.length;
    if (usable) {
      metrics(paper, data);
      const start = data.firstRecordedAt && Date.parse(data.firstRecordedAt) > Date.parse(data.from)
        ? 'First record on ' + stamp(data.firstRecordedAt) + ' UTC. ' : '';
      add(paper, 'p', 'sub', start + 'Uptime uses ' + duration(data.knownMinutes) + ' of recorded monitor time, summed across monitors. Unobserved time is excluded. Backup success counts reported results.');
      history(paper, data, month);
      incidents(paper, data.incidents, data.monitors);
      for (const kind of Object.keys(providers)) {
        // Earlier Microsoft-only reports did not include a provider key.
        cloudDetails(paper, kind, data.cloud.filter(tenant => (tenant.kind ?? 'm365') === kind));
      }
      vmDetails(paper, data.cloud.filter(account => Object.hasOwn(infrastructure,account.kind)));
    } else {
      const blank = add(paper, 'section', 'blank');
      add(blank, 'h3', '', 'No monitoring activity');
      add(blank, 'p', 'sub', 'No monitoring results were recorded for this selection and month.');
    }
    const costs = add(paper, 'section', 'costs');
    if (usable) {
      monitorDetails(paper, data.monitors);
      add(paper, 'p', 'foot', 'All times are UTC. Incident outcomes reflect the end of the reporting period.'
        + (data.monitors.some(m => Object.hasOwn(providers, m.kind)) ? ' Cloud percentages measure monitor health, including service issues, capacity warnings and missed or failed data collection.' : ''));
    }
    return {mark,costs};
  }

  window.openMonthlyReport = function openMonthlyReport({root, api, client = null, clients = [], onClientChange}) {
    const now = new Date();
    const lastMonth = root.querySelector('#monthly-month')?.value;
    const previousBrand = root.querySelector('#monthly-brand')?.value;
    root.innerHTML = `
      <div class="month-tools">
        <label>Month (UTC)<select id="monthly-month"></select></label>
        <label>Client<select id="monthly-client"></select></label>
        <label>Your company name<input id="monthly-brand" maxlength="80" autocomplete="off" placeholder="Office &amp; Cloud"></label>
        <button class="btn purple small" id="monthly-print" type="button" disabled>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8">${symbols.Printer}</svg>
          Print / Save PDF
        </button>
      </div>
      <p class="month-message" role="status"></p>
      <button class="ws-link" id="monthly-retry" type="button" hidden>Try again</button>
      <article id="monthly-paper" aria-label="Monthly IT health report" hidden></article>`;
    const month = root.querySelector('#monthly-month');
    const selector = root.querySelector('#monthly-client');
    const brand = root.querySelector('#monthly-brand');
    const print = root.querySelector('#monthly-print');
    const status = root.querySelector('.month-message');
    const retry = root.querySelector('#monthly-retry');
    const paper = root.querySelector('#monthly-paper');
    brand.value = previousBrand ?? company;
    for (let i=0; i<=12; i++) {
      const date = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-i,1));
      const value = date.toISOString().slice(0,7);
      month.add(new Option(monthLabel.format(date), value, false, value === lastMonth));
    }
    const names = new Set(clients);
    if (client !== null) names.add(client);
    function populate() {
      selector.replaceChildren(new Option('All clients',''));
      for (const name of [...names].sort((a,b) => a.localeCompare(b))) {
        selector.add(new Option(clientLabel(name), ':' + name, false, name === client));
      }
    }
    populate();
    let request = 0, mark;
    async function refresh() {
      const seq = ++request;
      mark = null;
      print.disabled = true;
      paper.hidden = retry.hidden = true;
      status.textContent = 'Preparing report…';
      const params = {month:month.value};
      if (client !== null) params.client = client;
      try {
        const costs = readCosts(api, params);
        const data = await api('/v1/report',params);
        if (seq !== request || !root.contains(paper)) return;
        for (const item of [...data.monitors,...data.incidents,...data.cloud]) {
          if (typeof item.client === 'string') names.add(item.client);
        }
        populate();
        paper.replaceChildren();
        const report = draw(paper, data, params.month, client, brand.value.trim());
        mark = report.mark;
        paper.hidden = false;
        status.textContent = '';
        add(report.costs, 'p', 'sub', 'Website costs are still loading.').setAttribute('role','status');
        const rows = await costs;
        if (seq !== request || !root.contains(paper)) return;
        report.costs.replaceChildren();
        for (const row of rows || []) if (typeof row.client === 'string') names.add(row.client);
        populate();
        if (!rows || rows.length || data.monitors.some(m => m.kind === 'website')) {
          websiteCosts(report.costs, rows, params.month);
        }
        print.disabled = false;
        retry.hidden = rows !== null;
      } catch {
        if (seq !== request || !root.contains(paper)) return;
        status.textContent = 'Couldn’t load this report. Check your connection and try again.';
        retry.hidden = false;
      }
    }
    month.onchange = retry.onclick = refresh;
    selector.onchange = () => {
      client = selector.value ? selector.value.slice(1) : null;
      onClientChange?.(client);
      refresh();
    };
    brand.oninput = () => { if (mark) mark.textContent = brand.value.trim() || company; };
    print.onclick = () => window.print();
    return refresh();
  };
})();
