'use strict';

// The public preview is deliberately absent from this entry point.
window.startWorkspace = function startWorkspace({root, email, api, signOut, heartbeatUrl}) {
  const $ = selector => root.querySelector(selector);
  const icon = (name, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
  const filters = [
    ['all', 'All monitors', 'Activity', 'violet'],
    ['healthy', 'Healthy', 'CircleCheck', 'green'],
    ['waiting', 'Waiting', 'Clock', 'blue'],
    ['alert', 'Alerts', 'Bell', 'red']
  ];
  const views = {
    overview: ['Overview', 'LayoutDashboard'],
    sites: ['Websites', 'Globe'],
    inventory: ['Inventory', 'Layers3'],
    monitors: ['Monitors', 'Activity'],
    alerts: ['Alerts', 'Bell'],
    backups: ['Backups', 'DatabaseBackup'],
    cloud: ['Microsoft 365', 'Cloud'],
    google: ['Google Workspace', 'UsersRound'],
    infra: ['Cloud accounts', 'Server'],
    reports: ['Reports', 'FileText']
  };
  const providers = {
    aws: {name:'AWS', scope:'EC2 region', icon:'Server'},
    azure: {name:'Azure', scope:'Subscription', icon:'Cloud'},
    gcp: {name:'Google Cloud', scope:'Project', icon:'Layers3'}
  };
  const infrastructureKind = kind => Object.hasOwn(providers,kind);
  const kinds = {
    job: 'Scheduled job', backup: 'Backup', server: 'Server', network: 'Network', website: 'Website', m365: 'Microsoft 365', google: 'Google Workspace',
    ...Object.fromEntries(Object.entries(providers).map(([key,p]) => [key,p.name]))
  };
  const guidance = {
    job: 'Run the success command only after the job completes. Use the failure command if it exits with an error.',
    backup: 'Add the success and failure commands to the matching completion hooks in your backup software. A missed run will become overdue.',
    server: 'Schedule the success command on your server. If the server stops checking in, the monitor will become overdue.',
    network: 'Run a scheduled connectivity check from the network you manage. Send success when the destination responds and failure when it does not.',
    website: 'Run a scheduled request from your own system. Send success when the site returns the expected response and failure on a timeout or unexpected response.'
  };
  // Only trusted static markup is interpolated directly. Escape text from every API response.
  const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const time = value => value ? new Date(value).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'}) : 'No check-ins yet';
  const percentage = value => Number.isFinite(value) ? value.toFixed(2).replace(/\.00$/, '') + '%' : '—';
  const totals = (count, label) => `${count} ${label}${count === 1 ? '' : 's'}`;
  const managedKind = kind => kind === 'm365' || kind === 'google' || infrastructureKind(kind);
  const kindOptions = (manualOnly = false) => Object.entries(kinds)
    .filter(([key]) => !manualOnly || !managedKind(key))
    .map(([key, label]) => `<option value="${key}">${label}</option>`).join('');
  let monitors = [], incidents = [], selected = 'all', view = 'overview', loaded = false, websites, inventory;
  let generation = 0, chartGeneration = 0, writing = false, stopped = false;
  root.innerHTML = `
    <header class="ws-top">
      <div class="ws-wrap">
        <a href="https://officeandcloud.com/"><img width="1371" height="264" src="assets/cloudcase-logo-for-light.svg" alt="Office &amp; Cloud home"></a>
        <div class="ws-account">${icon('UserRound', 16)}<span dir="auto"></span></div>
        <button class="ws-link" id="ws-logout">Log out</button>
      </div>
    </header>
    <div class="ws-wrap ws-shell">
      <nav id="ws-nav" aria-label="Dashboard sections">
        ${Object.entries(views).map(([key,[label,symbol]]) => `<button data-view="${key}" aria-label="${label}">
          ${icon(symbol,18)} ${label}${key === 'alerts' ? '<b id="ws-badge" hidden></b>' : ''}
        </button>`).join('')}
      </nav>
      <div class="ws-content">
        <div class="ws-heading">
          <div>
            <h1 tabindex="-1">Overview</h1>
            <div class="ws-refresh"><span role="status" id="ws-time">Loading monitors…</span>
              <button id="ws-refresh" class="ws-link">${icon('RefreshCw', 15)} Refresh</button>
            </div>
          </div>
          <label class="ws-client" hidden>${icon('Building2', 16)}
            <select id="ws-client" aria-label="Filter by client"></select>${icon('ChevronDown', 15)}
          </label>
          <button class="btn purple small" id="ws-add" hidden>${icon('Plus')} Add monitor</button>
          <button class="btn purple small" id="ws-connect" hidden>${icon('Plus')} Connect Microsoft 365</button>
          <button class="btn purple small" id="ws-google-connect" hidden>${icon('Plus')} Connect Google Workspace</button>
        </div>
        <p role="alert" class="ws-error" id="ws-error"></p>
        <section class="ws-welcome" aria-labelledby="ws-welcome-heading" hidden>
          <div class="ws-intro">
            <div class="ws-emblem">${icon('Activity', 28)}</div>
            <h2 id="ws-welcome-heading">Add your first monitor</h2>
            <p>Monitor a website directly or track check-ins from your jobs, servers and backups.</p>
            <button class="btn purple small" id="ws-first">${icon('Plus')} Add monitor</button>
            <button id="ws-first-sites" data-view="sites" class="btn light small">${icon('Globe')} Websites</button>
            <button data-view="inventory" class="ws-link">Explore cloud resources and repositories ${icon('ArrowRight',16)}</button>
            <button id="ws-first-infra" data-view="infra" class="ws-link">Connect a cloud account ${icon('ArrowRight', 16)}</button>
            <button id="ws-first-cloud" class="ws-link">Connect Microsoft 365 ${icon('ArrowRight', 16)}</button>
            <button id="ws-first-google" class="ws-link">Connect Google Workspace ${icon('ArrowRight', 16)}</button>
          </div>
          <ol>
            <li>${icon('Timer', 22)}<div><strong>Choose a time limit</strong>Allow a little more time than the job usually needs between runs.</div></li>
            <li>${icon('CloudUpload', 22)}<div><strong>Send a check-in</strong>Add the supplied command to your server or job script.</div></li>
            <li>${icon('Bell', 22)}<div><strong>Review alerts here</strong>Failed or late check-ins appear in this dashboard until the next success.</div></li>
          </ol>
        </section>
        <section id="ws-overview" hidden aria-label="Overview">
          <div class="ws-filters">
            ${[
              ['monitors','Total monitors','MonitorCheck','violet'],
              ['alerts','Open alerts','Bell','red'],
              ['backups','Backup success','DatabaseBackup','green'],
              ['cloud','Microsoft 365','Cloud','blue'],
              ['google','Google Workspace','UsersRound','orange'],
              ['infra','Cloud accounts','Server','slate']
            ].map(([key,label,symbol,tone]) => `<button class="${tone}" data-view="${key}">
              <span>${icon(symbol,18)} ${label}</span><strong id="ws-count-${key}"></strong><small></small>
            </button>`).join('')}
          </div>
          <div class="ws-overview-panels">
            <section class="ws-panel">
              <div class="ws-tools">
                <h2>Uptime overview</h2>
                <select id="ws-period" aria-label="Uptime period">
                  <option value="1">Today</option><option value="7" selected>Last 7 days</option><option value="30">Last 30 days</option>
                </select>
              </div>
              <div id="ws-history"></div>
            </section>
            <section class="ws-panel">
              <div class="ws-tools"><h2>Recent alerts</h2>
                <button class="ws-link" data-view="alerts">View all ${icon('ArrowRight',15)}</button>
              </div>
              <div id="ws-recent"></div>
            </section>
          </div>
        </section>
        <section id="ws-alerts" class="ws-panel" aria-label="Current incidents" hidden>
          <div class="ws-tools"><h2>Current incidents</h2><span id="ws-alert-count"></span></div>
          <div id="ws-incidents"></div>
        </section>
        <section id="ws-cloud" aria-label="Microsoft 365 tenants" hidden></section>
        <section id="ws-google" aria-label="Google Workspace" hidden></section>
        <section id="ws-sites" aria-label="Websites" hidden></section>
        <section id="ws-inventory" aria-label="Resource inventory" hidden></section>
        <section id="ws-infra" aria-label="Cloud accounts" hidden>
          <button class="ws-panel inv-shortcut" data-view="inventory">${icon('Layers3',21)} Browse cloud resources, GitHub and GitLab ${icon('ArrowRight',16)}</button>
          <button id="ws-infra-sites" class="ws-panel" data-view="sites">
            ${icon('Globe',22)}<span><strong>Websites</strong>Check HTTPS availability, view customer accounts and track cloud costs by website.</span>
            ${icon('ArrowRight')}
          </button>
          <div class="ia-heading">
            <h2 class="ws-vm-heading">Monitor virtual machines</h2>
          </div>
          <div class="ws-provider-picker">
            ${Object.entries(providers).map(([key,p]) => `
              <div class="ia-provider">
                <button id="ws-${key}-connect" class="ws-panel" data-connect="${key}" aria-label="Connect ${p.name}">
                  ${icon(p.icon,22)}<span>Connect ${p.name}<small>${p.scope}</small></span>${icon('Plus')}
                </button>
                <button class="ws-link ia-manage" id="ws-${key}-connections">Manage ${p.name} connections</button>
              </div>`).join('')}
          </div>
          <p id="ws-infra-limit" class="ws-error" hidden>The 50 monitor limit has been reached.</p>
          <p class="ws-vm-intro">Office &amp; Cloud checks virtual machines every 15 minutes.</p>
          <section id="ws-vm-summary" class="ws-panel" aria-label="Current virtual machine totals"></section>
          <div id="ws-vm-accounts"></div>
        </section>
        <section id="ws-reports" aria-label="Monthly reports" hidden></section>
        <section aria-label="Monitor overview" id="ws-dashboard" hidden>
          <div class="ws-filters" id="ws-statuses" role="group" aria-label="Filter by status">
            ${filters.map(([key, label, symbol, color]) => `<button class="${color}" data-filter="${key}">
                <span>${icon(symbol, 19)} ${label}</span><strong></strong>
              </button>`).join('')}
          </div>
          <div class="ws-panel">
            <div class="ws-tools">
              <h2 id="ws-list-title">Monitors</h2>
              <select id="ws-kind" aria-label="Filter by monitor type"><option value="">All types</option>${kindOptions()}</select>
            </div>
            <div class="ws-grid ws-column-head" aria-hidden="true">
              <span>Monitor</span><span>Status</span><span>Last check-in</span><span>Time limit</span><span>Actions</span>
            </div>
            <ul aria-labelledby="ws-list-title" id="ws-list"></ul>
            <p id="ws-no-results" hidden></p>
          </div>
          <div class="ws-note">
            <button class="ws-link" id="ws-commands">${icon('CircleHelp', 16)} Check-in commands</button>
            <p>Alerts appear here for failed or late check-ins. This page refreshes every minute while open.</p>
          </div>
        </section>
      </div>
    </div>
    <dialog id="ws-dialog" aria-labelledby="ws-dialog-title"></dialog>`;

  const modal = $('#ws-dialog'), clients = $('#ws-client'), refresh = $('#ws-refresh');
  const selectedClient = () => clients.value ? clients.value.slice(1) : null;
  const inScope = item => !clients.value || selectedClient() === item.client;
  const error = $('#ws-error');
  $('.ws-account span').textContent = email;
  $('.ws-account span').title = email;

  function statusOf(m, now) {
    if (infrastructureKind(m.kind) && m.lastResult === 'failure' && !m.cloud?.error) {
      if (m.cloud?.unhealthy > 0) return ['alert', 'Unhealthy VMs', 'red'];
      if (m.cloud?.alertOnStopped && m.cloud.stopped > 0) return ['alert', 'Stopped VMs', 'orange'];
    }
    if (m.lastResult === 'failure') return ['alert', 'Failed', 'red'];
    if (now >= Date.parse(m.lastSeen || m.createdAt) + m.intervalMinutes * 60000) {
      return ['alert', 'Overdue', 'orange'];
    }
    return m.lastSeen ? ['healthy', 'Healthy', 'green'] : ['waiting', 'Waiting', 'blue'];
  }

  function duration(minutes) {
    const [value, unit] = minutes % 1440 === 0 ? [minutes / 1440, 'day']
      : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute'];
    return `${value} ${unit}${value === 1 ? '' : 's'}`;
  }

  function rowFor({monitor: m, status: [key, label, color]}) {
    const row = document.createElement('li');
    row.className = 'ws-grid ws-row';
    row.innerHTML = `
      <div class="ws-name"><strong dir="auto"></strong><span dir="auto"></span></div>
      <div class="ws-state"><span class="status ${color}">${label}</span></div>
      <div class="ws-last"><span>Last check-in</span><time></time></div>
      <div class="ws-limit"><span>Time limit</span>${duration(m.intervalMinutes)}</div>
      <div class="ws-controls">
        ${key === 'alert' ? (m.acknowledgedAt ? '<button data-action="reopen" class="ws-link">Reopen</button>' : '<button data-action="ack" class="ws-link">Acknowledge</button>') : ''}
        <button data-action="remove" class="ws-link ws-remove">Remove</button>
      </div>`;
    row.dataset.id = m.id;
    row.querySelector('.ws-name strong').textContent = m.name;
    row.querySelector('.ws-name span').textContent = [m.client, kinds[m.kind] || kinds.job, m.group].filter(Boolean).join(' · ');
    const last = row.querySelector('time');
    if (m.lastSeen) {
      last.dateTime = m.lastSeen;
      last.textContent = new Date(m.lastSeen).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'});
      last.title = new Date(m.lastSeen).toLocaleString();
    } else last.textContent = 'No check-ins yet';
    if (key === 'alert' && m.acknowledgedAt) {
      const ack = document.createElement('small');
      ack.textContent = 'Acknowledged';
      ack.title = new Date(m.acknowledgedAt).toLocaleString();
      row.querySelector('.ws-state').append(ack);
    }
    for (const button of row.querySelectorAll('button')) {
      button.setAttribute('aria-label', `${button.textContent} ${m.name}${m.client ? ' · ' + m.client : ''}`);
    }
    return row;
  }


  function metric(key, value, detail) {
    const count = $('#ws-count-' + key);
    count.textContent = value;
    count.nextElementSibling.textContent = detail;
  }

  function plot(report) {
    const hourly = !!report.hours?.length;
    const points = hourly ? report.hours : report.days;
    const labels = points.map(d => {
      const date = new Date(hourly ? d.hour : d.date);
      return hourly ? date.toISOString().slice(11,16) : date.toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'});
    });
    const summary = i => `${labels[i]} UTC · ${Number.isFinite(points[i].availability) ? percentage(points[i].availability) + ' uptime' : 'No observations'}`;
    const latest = points.findLastIndex(p => Number.isFinite(p.availability));
    const host = $('#ws-history');
    if (latest === -1) {
      host.innerHTML = `<div class="ws-blank">${icon('ChartColumn',30)}<strong>No uptime data for this period</strong>
        <p>Uptime starts with the first recorded check-in. Unobserved time is excluded.</p></div>`;
      return;
    }
    // Each UTC bucket is independently measured. Leave gaps where there are no observations.
    host.innerHTML = `
      <div class="ws-average"><strong>${percentage(report.availability)}</strong> Average uptime</div>
      <div class="ws-chart" role="group" aria-label="${hourly ? 'Hourly' : 'Daily'} uptime">
        ${points.map((p,i) => {
          const known = Number.isFinite(p.availability);
          const h = known ? Math.min(100,Math.max(0,p.availability)) : 0;
          return `<button aria-label="${escape(summary(i))}" data-point="${i}">
            <svg viewBox="0 0 16 100" preserveAspectRatio="none" aria-hidden="true">
              <rect width="16" height="100" fill="${known ? '#ffe1e6' : '#eef0f7'}" />
              <rect width="16" y="${100-h}" height="${h}" fill="currentColor" />
            </svg>
          </button>`;
        }).join('')}
      </div>
      <div class="ws-axis"><span>${escape(labels[0])}</span><span>${escape(labels.at(-1))}</span></div>
      <p id="ws-bucket"></p>
      <div class="ws-legend">${['Uptime','Downtime','No data'].map(t=>`<span>${t}</span>`).join('')}</div>`;
    const show = i => { $('#ws-bucket').textContent = summary(i); };
    for (const button of host.querySelectorAll('[data-point]')) {
      button.onfocus = button.onpointerenter = button.onclick = () => show(+button.dataset.point);
    }
    show(latest);
  }

  async function historyForClient() {
    const ticket = ++chartGeneration;
    const period = Number($('#ws-period').value);
    const client = selectedClient();
    const label = period === 1 ? 'Today' : `Last ${period} days`;
    metric('backups','—',label);
    const host = $('#ws-history');
    host.innerHTML = '<p class="ws-blank">Loading uptime…</p>';
    try {
      const report = await api('/v1/report', {period, ...(client === null ? {} : {client})});
      if (ticket !== chartGeneration || stopped) return;
      const completed = report.backups.successes, total = completed + report.backups.failures;
      metric('backups',total ? percentage(completed / total * 100) : '—', total ? `${completed} of ${total} runs · ${label}` : `No runs · ${label}`);
      plot(report);
    } catch {
      if (ticket === chartGeneration && !stopped) host.innerHTML = '<p class="ws-blank">Couldn’t load history. Select Refresh to try again.</p>';
    }
  }

  function incidentList(host, items) {
    host.replaceChildren();
    if (!items.length) {
      host.innerHTML = `<div class="ws-blank">${icon('CircleCheck',28)}<strong>No current alerts</strong>
        <span>Failed and overdue checks appear here.</span></div>`;
    }
    items.forEach(item => {
      const button = document.createElement('button');
      const title = item.group || item.names[0];
      const ack = !!item.acknowledgedAt;
      button.className = 'ws-incident';
      button.innerHTML = `
        <span class="alert-mark ${ack ? 'slate' : 'red'}">${icon(ack ? 'CheckCheck' : 'CircleAlert')}</span>
        <span><strong>${escape(title)}</strong>
          <small>${escape(item.client || 'No client')} · ${totals(item.ids.length,'check')}</small>
          <small>${escape(time(item.startedAt))}${ack ? ' · Acknowledged' : ''}</small>
        </span>${icon('ChevronRight',16)}`;
      button.onclick = () => incidentDetails(item);
      host.append(button);
    });
  }

  function incidentDetails(item) {
    const members = monitors.filter(m => item.ids.includes(m.id));
    const reopen = !!item.acknowledgedAt;
    const guidance = [];
    if (members.some(m => m.kind === 'google')) guidance.push('Check Google’s provider-wide service status, the storage limit and the latest account reading in Google Workspace.');
    if (members.some(m => m.kind === 'm365')) guidance.push('Review Microsoft 365 service health, mailbox usage and connection permissions.');
    if (members.some(m => infrastructureKind(m.kind))) guidance.push('Open Cloud accounts to check the latest reading, VM health and stopped VM alert settings.');
    if (members.some(m => m.managedSite)) guidance.push('Open Websites to check the HTTPS response and run a fresh check.');
    if (members.some(m => !managedKind(m.kind) && !m.managedSite)) guidance.push('Review the last check-in and the job logs.');
    openDialog('Alert details', `
      <p><strong>${escape(item.client || 'No client')}${item.group ? ' · ' + escape(item.group) : ''}</strong></p>
      <p>Started ${escape(time(item.startedAt))}${reopen ? ' · Acknowledged ' + escape(time(item.acknowledgedAt)) : ''}</p>
      <ul class="ws-members">${members.map(m => {
        const [,label,tone] = statusOf(m,Date.now());
        const reasons = infrastructureKind(m.kind) ? vmAlerts(m, Date.now()) : [];
        return `<li><div><strong>${escape(m.name)}</strong><small>${escape(kinds[m.kind] || kinds.job)} · ${escape(time(m.lastSeen))}</small>
          ${reasons.map(([,text]) => `<small>${escape(text)}</small>`).join('')}</div>
          <span class="status ${tone}">${label}</span></li>`;
      }).join('')}</ul>
      <p>${members.length > 1 ? 'Check the shared connection or service first. ' : ''}${guidance.join(' ')} A successful check-in clears the affected monitor.</p>
      <div class="ws-buttons">
        <button class="btn light small" data-close>Close</button>
        <button class="btn purple small" id="ws-ack-group">${reopen ? 'Reopen alert' : 'Acknowledge alert'}</button>
      </div>`);
    $('#ws-ack-group').onclick = event => acknowledge({ids:item.ids, ...(reopen ? {reopen:true} : {})}, event.currentTarget);
  }

  // Keep open incidents consistent while the authoritative workspace refresh is in flight.
  function reconcileIncidents() {
    const lookup = new Map(monitors.map(m => [m.id, m]));
    incidents = incidents.map(item => {
      const members = item.ids.map(id => lookup.get(id)).filter(Boolean);
      const acknowledged = members.map(m => m.acknowledgedAt);
      return {
        ...item, ids:members.map(m => m.id), names:members.map(m => m.name),
        acknowledgedAt:acknowledged.every(Boolean) ? acknowledged.sort().at(-1) : null
      };
    }).filter(item => item.ids.length);
  }

  function acknowledge(body, button) {
    write('/v1/acknowledge', body, button, result => {
      const changed = result.monitors || [result.monitor];
      monitors = monitors.map(m => changed.find(c => c.id === m.id) || m);
      reconcileIncidents();
      if (modal.open) modal.close();
      render();
      refresh.focus({preventScroll:true});
    });
  }

  const serviceStates = {
    healthy: ['Healthy','green'], degraded: ['Degraded','orange'], warning: ['Warning','orange'],
    outage: ['Outage','red'], unknown: ['Unknown','slate']
  };
  const microsoftServices = ['Exchange','Teams','SharePoint','OneDrive'];
  const googleServices = ['Gmail','Drive','Calendar','Meet','Docs'];

  function serviceList(services, readings) {
    return `<div class="ws-services">${services.map(name => {
      const [state,tone] = serviceStates[readings?.[name]] || serviceStates.unknown;
      return `<div>${name}<span class="status ${tone}">${services === googleServices && state === 'Healthy' ? 'No reported issues' : state}</span></div>`;
    }).join('')}</div>`;
  }

  function tenantCard({monitor:m,status:[,label,tone]}, content, manage) {
    const cloud = m.cloud || {};
    const card = document.createElement('article');
    card.className = 'ws-panel ws-tenant';
    const messages = {
      configuration:'Check the connection settings.',
      authorization:'Check the connection permissions.',
      collection:'Check the connection and try again.'
    };
    card.innerHTML = `
      <div class="ws-tools"><div><h2>${escape(m.name)}</h2><p>${escape(m.client || 'No client')}</p></div>
        <span class="status ${tone}">${label}</span></div>
      ${cloud.error ? `<p class="ws-error">Collection failed. ${escape(messages[cloud.error] || messages.collection)} Previous readings may be stale.</p>` : ''}
      ${content}
      <div class="ws-tools"><span>${cloud.observedAt ? 'Last reading ' + escape(time(cloud.observedAt)) : 'Waiting for a reading'}</span>
        <button class="ws-link ws-manage">Manage connection</button>
        <button class="ws-link ws-remove">Remove</button></div>`;
    card.querySelector('.ws-manage').onclick = () => manage(m);
    card.querySelector('.ws-remove').onclick = () => confirmRemoval(m);
    return card;
  }

  function microsoft(data) {
    const host = $('#ws-cloud');
    const tenants = data.map(d => d.monitor);
    const licensed = tenants.filter(m => Number.isFinite(m.cloud?.licensesTotal) && Number.isFinite(m.cloud?.licensesUsed));
    const count = field => licensed.reduce((sum,m) => sum + m.cloud[field], 0);
    const warnings = tenants.filter(m => m.cloud?.maxMailboxPercent >= 90).length;
    host.innerHTML = tenants.length ? `<div class="ws-cloud-summary">
      <strong>${totals(tenants.length,'tenant')}</strong>
      <span>${licensed.length ? `${count('licensesUsed')} / ${count('licensesTotal')} licences in use` : 'No licence data'}</span>
      <span>${totals(warnings,'tenant')} with mailbox usage at or above 90%</span>
    </div>` : `<div class="ws-panel ws-blank">${icon('Cloud',30)}<strong>Connect a Microsoft 365 tenant</strong>
      <span>See service health, licence usage and mailbox capacity here.</span></div>`;
    for (const item of data) {
      const m = item.monitor;
      const max = m.cloud?.maxMailboxPercent;
      host.append(tenantCard(item, `
        ${serviceList(microsoftServices,m.cloud?.services)}
        <div class="ws-cloud-summary">
          <span>Licences used <strong>${licensed.includes(m) ? `${m.cloud.licensesUsed} / ${m.cloud.licensesTotal}` : '—'}</strong></span>
          <span>Highest mailbox usage <strong class="${max >= 90 ? 'ws-high' : ''}">${Number.isFinite(max) ? max + '%' : '—'}</strong></span>
        </div>`, connectMicrosoft));
    }
  }

  // Google's public service status is provider-wide. Show it once per view, using the latest
  // snapshot available to this client, separately from the usage recorded for each tenant.
  function latestGoogleStatus(tenants) {
    return tenants.map(item => item.monitor.cloud)
      .filter(cloud => cloud?.services && cloud.observedAt)
      .sort((a,b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
  }

  function googleWorkspace(data) {
    const host = $('#ws-google');
    if (!data.length) {
      host.innerHTML = `<div class="ws-panel ws-blank">${icon('UsersRound',30)}
        <strong>Connect a Google Workspace account</strong>
        <span>Check Google’s provider-wide service status without credentials. To include user and storage data, authorise access through Google Admin.</span>
        <span>Office &amp; Cloud checks every 15 minutes.</span>
      </div>`;
      return;
    }
    const latest = latestGoogleStatus(data);
    host.innerHTML = `<section class="ws-panel ws-google-health">
      <div class="ws-tools"><h2>Google service health</h2><span>${latest ? 'Last reading ' + escape(time(latest.observedAt)) : 'Waiting for a reading'}</span></div>
      ${serviceList(googleServices,latest?.services)}
      <p>Provider-wide status from the public Google Workspace Status Dashboard. These checks run every 15 minutes and may miss issues specific to your organisation.</p>
    </section>`;
    const format = value => Number.isFinite(value) ? value.toLocaleString() : '—';
    for (const item of data) {
      const cloud = item.monitor.cloud || {};
      const {storageUsedMB:used, storageTotalMB:total} = cloud;
      const knownUsed = Number.isFinite(used);
      const knownTotal = Number.isFinite(total) && total > 0;
      const usage = knownUsed && knownTotal ? used / total * 100 : null;
      const warning = usage >= 90;
      const capacity = knownTotal ? ` / ${format(total)} MB configured limit` : '';
      const storage = (knownUsed ? `${format(used)} MB` : '—') + capacity;
      const hasUsage = knownUsed || [cloud.users,cloud.activeUsers,cloud.suspendedUsers].some(Number.isFinite);
      const source = cloud.usageDate || hasUsage
        ? 'Google Admin SDK usage' + (cloud.usageDate ? ' · ' + escape(cloud.usageDate) : '') + '. A dash means no data was reported.'
        : 'No usage data yet. Manage connection lets you authorise Google Admin access for user and storage reports.';
      host.append(tenantCard(item, `
        <dl class="ws-usage">
          <div><dt>Users</dt><dd>${format(cloud.users)}</dd></div>
          <div><dt>Signed in over the past 30 days</dt><dd>${format(cloud.activeUsers)}</dd></div>
          <div><dt>Suspended users</dt><dd>${format(cloud.suspendedUsers)}</dd></div>
          <div><dt>Storage used</dt><dd class="${warning ? 'ws-high' : ''}">${storage}${usage === null ? '' : ' · ' + percentage(usage)}</dd></div>
        </dl>
        <div class="ws-cloud-summary">
          <span>${source}</span>
          ${warning ? '<strong class="ws-high">Storage is at least 90% full.</strong>' : ''}
        </div>`, connectGoogle));
    }
  }

  const vmMetrics = {total:'Total VMs', running:'Running', stopped:'Stopped', other:'Other', unhealthy:'Unhealthy'};
  function vmCounts(source, showRegions = false) {
    const labels = showRegions ? {...vmMetrics, regions:'Regions'} : vmMetrics;
    return `<dl class="ws-vm-counts">${Object.entries(labels).map(([key,label]) => `
      <div><dt>${label}</dt><dd data-vm="${key}">${Number.isSafeInteger(source[key]) ? source[key].toLocaleString() : '—'}</dd></div>`).join('')}
    </dl>`;
  }

  // Never add stale or unavailable observations to current totals. Unhealthy
  // describes VM health and can overlap with a VM's power state.
  function vmSnapshot(m, now) {
    const cloud = m.cloud;
    if (!cloud || !Object.keys(vmMetrics).every(key => Number.isSafeInteger(cloud[key]))) return 'pending';
    const age = now - Date.parse(cloud.observedAt || m.lastSeen);
    return cloud.error || !Number.isFinite(age) || age >= (m.intervalMinutes || 45) * 60000 ? 'stale' : 'current';
  }

  function vmSummary(list, now) {
    const active = list.filter(({monitor}) => vmSnapshot(monitor,now) === 'current');
    const values = {};
    if (active.length) {
      for (const key of Object.keys(vmMetrics)) {
        values[key] = active.reduce((sum,item) => sum + item.monitor.cloud[key], 0);
      }
    }
    return {values, current:active.length};
  }

  function vmAlerts(m, now) {
    const cloud = m.cloud || {};
    if (cloud.error) return [['error', 'The latest cloud check failed. Review the connection settings.']];
    if (vmSnapshot(m,now) === 'stale') return [['stale','The previous VM counts are stale and excluded from current totals.']];
    const reasons = [];
    if (cloud.unhealthy > 0) reasons.push(['unhealthy', totals(cloud.unhealthy,'unhealthy VM')]);
    if (cloud.alertOnStopped && cloud.stopped > 0) reasons.push(['stopped', `${totals(cloud.stopped,'stopped VM')} · alerts enabled`]);
    return reasons;
  }

  function infrastructure(list, now) {
    const host = $('#ws-vm-accounts');
    const summary = $('#ws-vm-summary');
    const atLimit = monitors.length >= 50;
    for (const button of root.querySelectorAll('[data-connect]')) button.disabled = atLimit;
    $('#ws-infra-limit').hidden = !atLimit;
    host.replaceChildren();
    if (!list.length) {
      summary.innerHTML = `<div class="ws-blank">${icon('Server',30)}<strong>Connect a cloud account</strong>
        <span>Choose AWS, Azure or Google Cloud to see VM health for the selected client.</span></div>`;
      return;
    }
    const {values,current} = vmSummary(list, now);
    summary.innerHTML = `
      <div class="ws-tools"><h2>Virtual machines</h2><span>${current} of ${list.length} monitors reporting</span></div>
      ${vmCounts(values)}
      <p>Totals include unhealthy VMs and exclude stale readings. Stopped VMs trigger alerts only when enabled.</p>`;
    for (const item of list) {
      const m = item.monitor, cloud = m.cloud || {};
      const snapshot = vmSnapshot(m,now);
      const {name,scope} = providers[m.kind];
      const alerts = vmAlerts(m,now).filter(([reason]) => reason !== 'error');
      const preference = typeof cloud.alertOnStopped === 'boolean'
        ? `Stopped VM alerts ${cloud.alertOnStopped ? 'on' : 'off'}` : '';
      const card = tenantCard(item, `
        ${snapshot === 'pending' ? '<p class="ws-awaiting">Waiting for the first VM reading.</p>' : vmCounts(cloud,true)}
        <div class="ws-cloud-summary">
          <strong>${name} · ${scope}</strong>
          ${preference ? `<span>${preference}</span>` : ''}
          ${alerts.map(([reason,text]) => `<strong class="ws-vm-warning" data-reason="${reason}">${text}</strong>`).join('')}
        </div>`, monitor => connectCloud(m.kind,monitor));
      card.dataset.provider = m.kind;
      host.append(card);
    }
  }

  function renderOverview(data, alerts) {
    const healthy = data.filter(d => d.status[0] === 'healthy').length;
    const open = alerts.filter(a => !a.acknowledgedAt).length;
    const cloud = data.filter(d => d.monitor.kind === 'm365');
    const readings = cloud.flatMap(({monitor:m}) => Object.values(m.cloud?.services || {}));
    metric('monitors',data.length, `${healthy} healthy`);
    metric('alerts',open, `${alerts.length - open} acknowledged`);
    metric('cloud',readings.length ? `${readings.filter(s => s === 'healthy').length} / ${readings.length}` : '—',
      readings.length ? 'Healthy at last reading' : totals(cloud.length,'tenant'));
    const tenants = data.filter(d => d.monitor.kind === 'google');
    const google = latestGoogleStatus(tenants);
    const states = Object.values(google?.services || {});
    metric('google', states.length ? `${states.filter(s => s === 'healthy').length} / ${states.length}` : '—',
      states.length ? 'Services without reported issues' : totals(tenants.length,'connection'));
    const accounts = data.filter(d => infrastructureKind(d.monitor.kind));
    const {values,current} = vmSummary(accounts, Date.now());
    metric('infra',accounts.length,current ? `${values.running} of ${values.total} VMs running` : (accounts.length ? 'No current readings' : 'Connect a provider'));
    incidentList($('#ws-recent'), alerts.slice(0,3));
    historyForClient();
  }

  function updateClients() {
    const previous = clients.value;
    const names = [...new Set(monitors.map(m => m.client))].sort((a, b) => a.localeCompare(b));
    clients.replaceChildren(new Option('All clients',''), ...names.map(name => new Option(name || 'No client', ':' + name)));
    if (names.some(name => ':' + name === previous)) clients.value = previous;
  }

  function render({openReports = false} = {}) {
    ++chartGeneration;
    for (const button of root.querySelectorAll('#ws-nav button')) {
      if (button.dataset.view === view) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    $('h1').textContent = views[view][0];
    document.title = views[view][0] + ' — Office & Cloud';
    if (!loaded) return;
    const welcome = !monitors.length && view === 'overview';
    const list = view === 'monitors' || view === 'backups';
    $('.ws-welcome').hidden = !welcome;
    $('#ws-overview').hidden = view !== 'overview' || welcome;
    $('#ws-dashboard').hidden = !list;
    $('#ws-alerts').hidden = view !== 'alerts';
    $('#ws-cloud').hidden = view !== 'cloud';
    $('#ws-google').hidden = view !== 'google';
    $('#ws-infra').hidden = view !== 'infra';
    $('#ws-sites').hidden = view !== 'sites';
    $('#ws-inventory').hidden = view !== 'inventory';
    $('#ws-reports').hidden = view !== 'reports';
    $('.ws-client').hidden = !monitors.length || view === 'reports' || view === 'inventory';
    $('.ws-refresh').hidden = view === 'reports' || view === 'inventory';
    $('#ws-add').hidden = welcome || !['overview','alerts','monitors','backups'].includes(view);
    $('#ws-connect').hidden = view !== 'cloud';
    $('#ws-google-connect').hidden = view !== 'google';
    $('#ws-add').disabled = $('#ws-connect').disabled = $('#ws-google-connect').disabled = monitors.length >= 50;
    $('#ws-add').innerHTML = monitors.length >= 50 ? '50 monitor limit' : icon('Plus') + (view === 'backups' ? ' Add backup' : ' Add monitor');
    const now = Date.now();
    const data = monitors.filter(inScope).map(m => ({monitor:m,status:statusOf(m, now)}));
    const alerts = incidents.filter(inScope);
    const open = alerts.filter(a => !a.acknowledgedAt).length;
    $('#ws-badge').textContent = open;
    $('#ws-badge').hidden = !open;
    if (view === 'overview' && !welcome) renderOverview(data, alerts);
    if (view === 'alerts') {
      $('#ws-alert-count').textContent = totals(alerts.length,'incident') + ' · ' + totals(alerts.reduce((n,i) => n + i.ids.length,0),'check');
      incidentList($('#ws-incidents'), alerts);
    }
    if (view === 'cloud') microsoft(data.filter(d => d.monitor.kind === 'm365'));
    if (view === 'google') googleWorkspace(data.filter(d => d.monitor.kind === 'google'));
    if (view === 'infra') infrastructure(data.filter(d => infrastructureKind(d.monitor.kind)), now);
    if (view === 'inventory' && !inventory) {
      inventory=window.createInventory({root:$('#ws-inventory'),api,icon});
    }
    if (view === 'sites') {
      websites ??= window.createWebsites({root:$('#ws-sites'), api, icon, refresh:reload});
      websites.update(selectedClient(),Array.from(clients.options).slice(1).map(o=>o.value.slice(1)));
    }
    if (view === 'reports' && (openReports || !$('#ws-reports').childElementCount)) {
      window.openMonthlyReport({
        root:$('#ws-reports'), api, email, client:selectedClient(),
        clients:Array.from(clients.options).slice(1).map(o => o.value.slice(1)),
        onClientChange(value) {
          clients.value = value === null ? '' : ':' + value;
          if (clients.selectedIndex < 0) clients.value = '';
        }
      });
    }
    if (!list) return;
    const backups = view === 'backups';
    $('#ws-kind').hidden = backups;
    $('#ws-list-title').textContent = backups ? 'Backup jobs' : 'Monitors';
    const kind = backups ? 'backup' : $('#ws-kind').value;
    const matches = data.filter(({monitor:m}) => !kind || (m.kind || 'job') === kind);
    $('#ws-commands').hidden = managedKind(kind) || (matches.length > 0 && matches.every(({monitor:m}) => managedKind(m.kind) || m.managedSite));
    const inFilter = key => item => key === 'all' || item.status[0] === key;
    for (const button of root.querySelectorAll('[data-filter]')) {
      const key = button.dataset.filter;
      button.setAttribute('aria-pressed', key === selected);
      button.querySelector('strong').textContent = matches.filter(inFilter(key)).length;
    }
    const rows = matches.filter(inFilter(selected)).map(rowFor);
    const focused = document.activeElement;
    const focusedId = focused?.closest('.ws-row')?.dataset.id;
    $('#ws-list').replaceChildren(...rows);
    $('#ws-no-results').hidden = !!rows.length;
    $('.ws-column-head').hidden = !rows.length;
    $('#ws-no-results').textContent = backups && !matches.length ? 'Add a backup job to track successful runs, failures and missed schedules.'
      : selected === 'alert' ? 'No alerts for this selection.' : 'No monitors match this filter.';
    if (focusedId) {
      const row = rows.find(r => r.dataset.id === focusedId);
      const button = row?.querySelector(`[data-action="${focused.dataset.action}"]`);
      (button || refresh).focus({preventScroll:true});
    }
  }

  function navigate(next) {
    if (view==='inventory' && next!=='inventory') {
      inventory?.dispose();
      inventory=null;
    }
    view = next;
    selected = 'all';
    $('#ws-kind').value = '';
    render({openReports:true});
    $('h1').focus({preventScroll:true});
  }
  async function reload() {
    if (stopped || writing || refresh.disabled || modal.open) return;
    const current = ++generation;
    refresh.disabled = true;
    try {
      const data = await api('/v1/workspace');
      if (current !== generation) return;
      monitors = data.monitors;
      incidents = data.incidents || [];
      loaded = true;
      updateClients();
      render();
      $('#ws-time').textContent = 'Updated ' + new Date().toLocaleTimeString();
      error.textContent = '';
    } catch {
      if (current === generation) error.textContent = 'Couldn’t refresh your monitors. Check your connection and try again.';
    } finally {
      refresh.disabled = false;
    }
  }

  function openDialog(title, content) {
    modal.innerHTML = `<h2 id="ws-dialog-title" tabindex="-1">${escape(title)}</h2>${content}<p class="ws-error" role="alert"></p>`;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    $('#ws-dialog-title').focus();
  }

  // A list response started before a write must never overwrite its result.
  async function write(path, body, button, done) {
    if (stopped || writing) return;
    ++generation;
    writing = true;
    button.disabled = true;
    const warning = modal.open ? modal.querySelector('.ws-error') : error;
    warning.textContent = '';
    try {
      const response = await api(path, body);
      if (!stopped) {
        done(response);
        if (path !== '/v1/monitors') queueMicrotask(reload);
      }
    } catch (err) {
      warning.textContent = err.message || 'Couldn’t save your changes. Refresh and try again.';
    } finally {
      writing = false;
      button.disabled = false;
    }
  }

  function addMonitor() {
    if (writing) return;
    openDialog('Add monitor', `
      <p>Set the longest time you expect between check-ins, including a little extra time for delays.</p>
      <form>
        <label>Monitor type
          <select name="kind">${kindOptions(true)}</select>
        </label>
        <label>Monitor name
          <input name="monitorName" maxlength="80" required placeholder="Nightly backup" autocomplete="off">
        </label>
        <label>Client <span>(optional)</span>
          <input name="client" maxlength="80" autocomplete="off" list="ws-names">
          <datalist id="ws-names"></datalist>
        </label>
        <label>Site or shared dependency <span>(optional)</span>
          <input name="group" maxlength="80" autocomplete="off" list="ws-groups" placeholder="Branch gateway">
          <datalist id="ws-groups"></datalist>
        </label>
        <small>Use the same name to group related alerts for a client.</small>
        <label for="ws-interval">Time limit</label>
        <div class="ws-pair">
          <input id="ws-interval" name="period" type="number" inputmode="numeric" value="10" min="1" max="43200" required>
          <select aria-label="Time unit" name="unit"><option value="1">Minutes</option><option value="60">Hours</option><option value="1440">Days</option></select>
        </div>
        <div class="ws-buttons"><button type="button" class="btn light small" data-close>Cancel</button>
          <button type="submit" class="btn purple small">Create monitor</button></div>
      </form>`);
    const form = modal.querySelector('form');
    const {monitorName, client, period, unit, kind, group} = form.elements;
    if (view === 'backups') kind.value = 'backup';
    else if ($('#ws-kind').value && !managedKind($('#ws-kind').value)) kind.value = $('#ws-kind').value;
    for (const name of new Set(monitors.map(m => m.group).filter(Boolean))) {
      $('#ws-groups').append(new Option(name, name));
    }
    client.value = clients.value.slice(1);
    for (const name of new Set(monitors.map(m => m.client).filter(Boolean))) {
      $('#ws-names').append(new Option(name, name));
    }
    unit.onchange = () => { period.max = 43200 / Number(unit.value); };
    monitorName.oninput = () => monitorName.setCustomValidity('');
    monitorName.focus();
    form.onsubmit = event => {
      event.preventDefault();
      const name = monitorName.value.trim();
      if (!name) {
        monitorName.setCustomValidity('Enter a monitor name.');
        monitorName.reportValidity();
        return;
      }
      const intervalMinutes = Number(period.value) * Number(unit.value);
      write('/v1/monitors', {name, client:client.value.trim(), intervalMinutes, kind:kind.value, group:group.value.trim()}, form.querySelector('[type=submit]'), ({monitor, token}) => {
        selected = 'all';
        monitors.unshift(monitor);
        updateClients();
        if (clients.value) clients.value = ':' + monitor.client;
        navigate(view === 'backups' && monitor.kind === 'backup' ? 'backups' : 'monitors');
        showSetup(monitor, token);
      });
    };
  }

  function showSetup(monitor, token) {
    const credentials = monitor ? `
      <p>Send a check-in for <strong dir="auto"></strong> within ${duration(monitor.intervalMinutes)} and repeat before each time limit.</p>
      <label for="ws-token">Private token · shown once</label>
      <div class="ws-pair">
        <input id="ws-token" readonly type="password" autocomplete="off">
        <button class="btn light small" data-copy="ws-token">Copy token</button>
      </div>` : '<p>Use the private token you saved when you added your monitor. If you lost the token, remove the monitor and create it again to get a new one.</p>';
    openDialog(monitor ? 'Connect your monitor' : 'Check-in commands', `
      ${credentials}
      <p>Store the token securely on your server in the <code>OAC_HEARTBEAT_TOKEN</code> environment variable. Anyone with the token can submit check-ins for this monitor.</p>
      <div class="ws-pair">
        <select aria-label="Command type" id="ws-shell"><option>curl</option><option>PowerShell</option></select>
        <select aria-label="Check-in result" id="ws-result"><option value="success">Success</option><option value="failure">Failure</option></select>
      </div>
      <textarea id="ws-script" readonly aria-label="Check-in command" spellcheck="false" rows="5"></textarea>
      <div class="ws-copy"><button class="ws-link" data-copy="ws-script">Copy command</button><span role="status"></span></div>
      <p>${guidance[monitor?.kind] || guidance.job}</p>
      ${monitor ? '<label class="ws-saved"><input type="checkbox" id="ws-saved"> I’ve saved the token</label>' : ''}
      <div class="ws-buttons"><button class="btn purple small" data-close>Done</button></div>`);
    if (monitor) {
      modal.querySelector('strong').textContent = monitor.name;
      $('#ws-token').value = token;
      modal.querySelector('[data-close]').disabled = true;
      $('#ws-saved').onchange = event => {
        modal.querySelector('[data-close]').disabled = !event.target.checked;
        modal.querySelector('.ws-error').textContent = '';
      };
    }
    const output = $('#ws-script'), feedback = $('.ws-copy span');
    function snippet() {
      const json = JSON.stringify({result:$('#ws-result').value});
      output.value = $('#ws-shell').value === 'curl'
        ? `curl -fsS -H "Authorization: Bearer $OAC_HEARTBEAT_TOKEN" -H 'Content-Type: application/json' --data '${json}' '${heartbeatUrl}'`
        : `Invoke-RestMethod -Method Post -Uri '${heartbeatUrl}' -Headers @{ Authorization = "Bearer $env:OAC_HEARTBEAT_TOKEN" } -ContentType 'application/json' -Body '${json}'`;
      feedback.textContent = '';
    }
    $('#ws-shell').onchange = $('#ws-result').onchange = snippet;
    snippet();
    for (const button of modal.querySelectorAll('[data-copy]')) {
      button.onclick = async () => {
        const field = document.getElementById(button.dataset.copy);
        try {
          await navigator.clipboard.writeText(field.value);
          feedback.textContent = field === output ? 'Command copied' : 'Token copied';
        } catch {
          if (field.type === 'password') field.type = 'text';
          field.focus();
          field.select();
          feedback.textContent = 'Copy the selected text manually.';
        }
      };
    }
  }

  function confirmRemoval(monitor) {
    openDialog('Remove monitor?', `
      <p>Removing <strong dir="auto"></strong> ${monitor.managedSite ? 'stops HTTPS checks and removes its website settings. Shared cloud connections remain available.' : infrastructureKind(monitor.kind) ? 'stops VM checks for this monitor. Shared '+providers[monitor.kind].name+' connections remain available. Any dedicated credentials saved for this monitor are removed.' : managedKind(monitor.kind) ? 'disconnects this monitor and deletes any saved credentials.' : 'disables its check-in token.'} Past reports may still include its recorded checks.</p>
      <div class="ws-buttons"><button class="btn light small" data-close>Cancel</button>
        <button class="btn small ws-danger" id="ws-confirm">Remove monitor</button></div>`);
    modal.querySelector('strong').textContent = monitor.name;
    $('#ws-confirm').onclick = event => write('/v1/remove', {id:monitor.id}, event.currentTarget, () => {
      monitors = monitors.filter(m => m.id !== monitor.id);
      reconcileIncidents();
      updateClients();
      modal.close();
      render();
      refresh.focus({preventScroll:true});
    });
  }

  modal.onclick = event => {
    if (!writing && event.target.closest('[data-close]')) modal.close();
  };
  modal.oncancel = event => {
    const saved = $('#ws-saved');
    if (writing || (saved && !saved.checked)) event.preventDefault();
    if (saved && !saved.checked) modal.querySelector('.ws-error').textContent = 'Save your token and tick the box before closing.';
  };
  modal.onclose = () => {
    const added = !!$('#ws-saved');
    modal.replaceChildren();
    if (added) {
      refresh.focus({preventScroll:true});
      reload();
    }
  };

  function connectMicrosoft(monitor) {
    if (writing) return;
    window.setupMicrosoft({root,api,refresh:reload,client:monitor?.client || selectedClient() || '',heartbeatUrl,monitor});
  }
  function connectGoogle(monitor) {
    if (writing) return;
    window.setupGoogle({root,api,refresh:reload,client:monitor?.client ?? selectedClient() ?? '',monitor});
  }
  function connectCloud(provider, monitor, accountsOnly=false) {
    if (writing) return;
    window.setupCloud({root, api, refresh:reload, client:monitor?.client ?? selectedClient() ?? '', monitor, provider, accountsOnly});
  }
  for (const kind of Object.keys(providers)) {
    $('#ws-'+kind+'-connections').onclick = () => connectCloud(kind, null, true);
  }
  for (const button of root.querySelectorAll('[data-connect]')) {
    button.onclick = () => connectCloud(button.dataset.connect);
  }
  $('#ws-google-connect').onclick = $('#ws-first-google').onclick = () => connectGoogle();
  $('#ws-connect').onclick = $('#ws-first-cloud').onclick = () => connectMicrosoft();
  $('#ws-commands').onclick = () => showSetup();
  $('#ws-add').onclick = $('#ws-first').onclick = addMonitor;
  $('#ws-list').onclick = event => {
    const action = event.target.closest('[data-action]');
    if (!action || writing) return;
    const monitor = monitors.find(m => String(m.id) === action.closest('.ws-row').dataset.id);
    if (!monitor) return;
    if (action.dataset.action === 'remove') return confirmRemoval(monitor);
    if (action.dataset.action === 'reopen') return acknowledge({ids:[monitor.id],reopen:true}, action);
    acknowledge({id:monitor.id}, action);
  };
  $('#ws-statuses').onclick = event => {
    const button = event.target.closest('[data-filter]');
    if (button) {
      selected = button.dataset.filter;
      render();
    }
  };
  for (const button of root.querySelectorAll('[data-view]')) button.onclick = () => navigate(button.dataset.view);
  $('#ws-period').onchange = historyForClient;
  $('#ws-kind').onchange = clients.onchange = () => {
    selected = 'all';
    render();
  };
  refresh.onclick = reload;
  const whenVisible = () => {
    if (!document.hidden && view !== 'reports' && !root.querySelector('dialog[open]')) reload();
  };
  const timer = setInterval(whenVisible, 60000);
  document.addEventListener('visibilitychange', whenVisible);
  function cleanup() {
    stopped = true;
    websites?.dispose();
    inventory?.dispose();
    ++generation;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', whenVisible);
    root.replaceChildren();
  }
  $('#ws-logout').onclick = () => {
    cleanup();
    signOut();
  };
  render();
  reload();
  return cleanup;
};
