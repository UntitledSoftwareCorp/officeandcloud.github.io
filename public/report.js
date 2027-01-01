(() => {
  const month = 'November 2026';
  const clients = ['Northstar Health', 'Summit Legal', 'Harbour Studio'];
  const services = ['Internet', 'Backups', 'Microsoft 365', 'Google Workspace', 'Cloud accounts'];
  // Fictional month-end readings for the public preview only.
  const virtualMachines = [
    {provider:'AWS EC2', running:12, stopped:0},
    {provider:'Azure Virtual Machines', running:8, stopped:2},
    {provider:'Google Cloud Compute Engine', running:4, stopped:1}
  ];
  const incidents = [
    { day: 6, client: 0, service: 0, minutes: 9, notices: 14, issue: 'Internet outage', outcome: 'The office link came back online after 9 minutes.' },
    { day: 12, client: 1, service: 2, minutes: 17, notices: 6, issue: 'Exchange Online outage', outcome: 'Mail access returned after 17 minutes.' },
    { day: 18, client: 0, service: 1, notices: 3, issue: 'File backup failed', outcome: 'A second run completed and passed verification.' },
    { day: 20, service: 3, minutes: 12, notices: 2, issue: 'Google Drive disruption', outcome: 'Google reported service restored after 12 minutes.' },
    { day: 22, client: 0, service: 4, minutes: 15, notices: 2, issue: 'Unhealthy EC2 instance', outcome: 'The system check passed on the next reading.' },
    { day: 24, client: 1, service: 0, minutes: 7, notices: 8, issue: 'Internet outage', outcome: 'The office link came back online after 7 minutes.' },
    { day: 29, client: 2, service: 1, notices: 3, issue: 'Archive backup delayed', outcome: 'The archive finished 23 minutes behind schedule.' }
  ];
  const escapeText = value => String(value).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  window.monthlyReport = (client = 'All clients', brand = 'Office & Cloud') => {
    const all = client === 'All clients';
    const index = Math.max(0, clients.indexOf(client));
    const events = incidents.filter(event => all || event.client == null || event.client === index);
    const total = events.length;
    const notices = events.reduce((sum, event) => sum + event.notices, 0);
    const count = all ? clients.length : 1;
    // One internet link and one Microsoft 365 tenant per client. Google status is provider-wide.
    const minutes = 30 * 24 * 60 * count;
    const jobs = 30 * 20 * count;
    const lost = id => events.filter(e => e.service === id).reduce((sum, e) => sum + e.minutes, 0);
    const late = events.filter(e => e.service === 1).length;
    const percent = (missed, expected) => missed ? (100 * (1 - missed / expected)).toFixed(2) + '%' : '100%';
    const metrics = [
      ['Internet uptime', percent(lost(0), minutes)],
      ['On-time backups', percent(late, jobs)],
      ['Microsoft 365 uptime', percent(lost(2), minutes)],
      ['Google Workspace', percent(lost(3), 30 * 24 * 60)]
    ];
    const days = Array.from({ length: 30 }, (_, i) => i + 1);
    const history = services.map((label, id) => {
      const dates = events.filter(e => e.service === id).map(e => e.day);
      return `<div class="mr-series">
        <span>${label}</span>
        <div class="mr-days" role="img" aria-label="${dates.length ? 'Incident days in November — ' + dates.join(', ') : 'Healthy every day'}">
          ${days.map(d => `<i class="${dates.includes(d) ? 'mr-issue' : 'mr-ok'}" title="${d} Nov · ${dates.includes(d) ? 'Incident' : 'Healthy'}"></i>`).join('')}
        </div>
      </div>`;
    }).join('');

    return `<article class="mr-page" aria-label="Monthly IT health report">
      <div class="mr-mast"><strong>${escapeText(brand)}</strong><span>${month}</span></div>
      <h2 class="mr-title">Monthly IT health report</h2>
      <p class="mr-for">Prepared for <strong>${escapeText(client)}</strong></p>
      <dl class="mr-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <div class="mr-heading"><h3>Daily service health</h3>
        <div class="mr-key"><span><i class="mr-ok"></i>Healthy</span><span><i class="mr-issue"></i>Incident</span></div>
      </div>
      ${history}
      <div class="mr-series mr-dates" aria-hidden="true"><span></span><div><span>1 Nov</span><span>8</span><span>15</span><span>22</span><span>30</span></div></div>
      <div class="mr-heading"><h3>Cloud accounts</h3><span class="mr-for">Month-end readings</span></div>
      <ul class="mr-accounts">${virtualMachines.map((m, i) => all || i === index
        ? `<li><strong>${m.provider}${all ? ' · ' + clients[i] : ''}</strong><span>${m.running} running · ${m.stopped} stopped · 0 unhealthy</span></li>`
        : '').join('')}</ul>
      <div class="mr-heading"><h3>Incident log</h3><span class="mr-resolved">${total} of ${total} resolved</span></div>
      <p class="mr-note">Grouping related alerts reduced ${notices} notifications to ${total} ${total === 1 ? 'incident' : 'incidents'}.</p>
      <ol class="mr-events">
        ${events.map(e => `<li><time datetime="2026-11-${String(e.day).padStart(2, '0')}">${e.day} Nov</time>
          <div><strong>${e.issue}</strong>${e.client == null ? ' · Provider-wide' : all ? ' · ' + clients[e.client] : ''}<p>${e.outcome}</p></div>
        </li>`).join('')}
      </ol>
      <p class="mr-foot">Sample report using fictional data for ${count === 1 ? 'one internet link' : count + ' internet links'}, ${jobs.toLocaleString('en-US')} scheduled backups, ${count === 1 ? 'one Microsoft 365 tenant' : count + ' Microsoft 365 tenants'} and provider-wide Google Workspace status.</p>
    </article>`;
  };
})();
