'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
function icon(name, size = 18) {
  if (name === 'Microsoft') {
    return '<svg aria-hidden="true" viewBox="0 0 21 21" width="'+size+'" height="'+size+'"><path fill="#f35325" d="M0 0h10v10H0z"/><path fill="#81bc06" d="M11 0h10v10H11z"/><path fill="#05a6f0" d="M0 11h10v10H0z"/><path fill="#ffba08" d="M11 11h10v10H11z"/></svg>';
  }
  return `<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`;
}
$$('[data-i]').forEach(node => node.outerHTML = icon(node.dataset.i));
const views = {
  overview: ['Overview', 'LayoutDashboard', 'One dashboard', 'See which sites, services and clients need your attention, then go straight to the details.'],
  monitors: ['Monitors', 'Activity', 'Uptime monitoring', 'Spot a failed connection, slow website or offline server before the first support ticket arrives.'],
  alerts: ['Alerts', 'Bell', 'Smart alerts', 'Group related failures into one incident. See the likely cause and let your team know who’s on it.'],
  backups: ['Backups', 'DatabaseBackup', 'Backup monitoring', 'Catch failed and overdue jobs across providers. Check when each system last backed up successfully.'],
  cloud: ['Microsoft 365', 'Microsoft', 'Microsoft 365', 'Check Exchange, Teams and SharePoint alongside licence usage and mailbox capacity for each tenant.'],
  google: ['Google Workspace', 'Cloud', 'Google Workspace', 'Follow service updates for Gmail, Drive, Calendar, Meet and Docs. Connect usage reports to review users and storage.'],
  infra: ['Cloud accounts', 'Server', 'Cloud accounts', 'Track virtual machines in AWS, Azure and Google Cloud. See unhealthy machines and choose whether stopped machines trigger alerts.'],
  reports: ['Reports', 'FileText', 'Monthly reports', 'Turn uptime, backup results and incident history into a branded report for your clients or leadership team.']
};
const list = Object.entries(views);
$('#platform-menu').innerHTML = list.map(([id, v]) =>
  `<button data-open="${id}">${icon(v[1], 17)} ${v[2]}</button>`).join('') +
  '<a class="all-features" href="#platform">See all features '+icon('ArrowRight',16)+'</a>';
$('#feature-list').innerHTML = list.map(([id, v]) =>
  `<button data-open="${id}" class="feature"><span class="feature-icon">${icon(v[1],23)}</span><span class="feature-name">${v[2]} ${icon('ArrowUpRight',18)}</span><span>${v[3]}</span></button>`).join('');

const clients = ['All clients', 'Northstar Health', 'Summit Legal', 'Harbour Studio'];
const fleet = [
  { id: 1, monitors: [6, 12, 64, 14], backups: [12, 8], licences: [171, 180], storage: 64 },
  { id: 2, monitors: [4, 8, 58, 10], backups: [10, 10], licences: [130, 150], storage: 72 },
  { id: 3, monitors: [3, 6, 56, 7], backups: [8, 12], licences: [74, 80], storage: 96 }
];
// Fictional usage belongs only to this public preview. Provider status is shared across clients.
const googleUsage = {
  1: {users:168, active:158, suspended:3, used:1750, limit:2500},
  2: {users:124, active:116, suspended:2, used:1840, limit:4000},
  3: {users:85, active:76, suspended:1, used:870, limit:1500}
};
const googleServices = ['Gmail','Drive','Calendar','Meet','Docs'];
const machineSamples = {
  1: {kind:'aws',provider:'AWS',service:'Amazon EC2',scope:'Sydney region',running:12,stopped:0,alertOnStopped:true},
  2: {kind:'azure',provider:'Azure',service:'Azure Virtual Machines',scope:'Business subscription',running:8,stopped:2,alertOnStopped:false},
  3: {kind:'gcp',provider:'Google Cloud',service:'Compute Engine',scope:'Studio project',running:4,stopped:1,alertOnStopped:false}
};
const navLabels = {
  google:'Google<span class="extended"> Workspace</span>',
  cloud:'<span class="extended">Microsoft </span>365',
  infra:'Cloud<span class="extended"> accounts</span>'
};
const alerts = [
  { id: 1, title: 'Gateway offline', level: 'Critical', time: '2m ago', icon: 'WifiOff', color: 'red', view: 'monitors',
    source: 'Brisbane office · Gateway 01', count: 6, description: 'The primary internet link stopped responding. Five checks behind the gateway also failed. These checks share one incident.',
    next: 'Check the office connection and gateway power before investigating the devices behind it.' },
  { id: 2, title: 'Backup failed', level: 'Warning', time: '18m ago', icon: 'DatabaseBackup', color: 'orange', view: 'backups',
    source: 'Sydney office · FILE-02', count: 2, description: 'The scheduled file backup and its automatic retry failed. The last successful backup finished yesterday at 08:42.',
    next: 'Check storage capacity on the backup target, then retry the job in the backup console.' },
  { id: 3, title: 'Mailbox nearly full', level: 'Warning', time: '42m ago', icon: 'Mail', color: 'orange', view: 'cloud',
    source: 'Microsoft 365 · Studio mailbox', count: 1, description: 'The shared studio mailbox has used 48 GB of its 50 GB allowance. Mail is still flowing.',
    next: 'Review the largest folders and check the archive policy with the mailbox owner.' }
];
let current = 'overview', selected = 0, period = 0;
const seen = new Set();
const dashboard = $('#dashboard');
const scoped = () => fleet.filter(c => !selected || c.id === selected);
const incidents = () => alerts.filter(a => !selected || selected === a.id);
const options = index => clients.map((c,i) => `<option value="${i}" ${index===i?'selected':''}>${c}</option>`).join('');
const chip = (value, tone='green') => `<span class="status ${tone}">${value}</span>`;
const mark = a => `<span class="alert-mark ${a.color}">${icon(a.icon,16)}</span>`;
function render(keepFocus=false) {
  const focus = keepFocus && document.activeElement;
  const activeCount = incidents().filter(a=>!seen.has(a.id)).length;
  dashboard.innerHTML = `
    <aside class="side">
      <img class="db-logo" src="assets/cloudcase-logo-for-light.svg" alt="Office &amp; Cloud" width="1371" height="264">
      <nav class="db-nav" aria-label="Dashboard sections">${list.map(([id, v]) =>
        `<button data-view="${id}" aria-label="${v[0]}" title="${v[0]}" ${id===current?'aria-current="page"':''}>
         ${icon(v[1],17)}<span>${navLabels[id] || v[0]}</span>${id==='alerts'&&activeCount?'<b>'+activeCount+'</b>':''}</button>`).join('')}</nav>
      <div class="sample-note">${icon('Layers3',15)} Sample data</div>
    </aside>
    <div class="workspace">
      <div class="workspace-head">
        <h3>${views[current][0]}</h3>
        <span class="live"><i></i> Demo</span>
        <label class="client-select">${icon('Building2',15)}
          <select id="client" aria-label="Choose a client">${options(selected)}</select>${icon('ChevronDown',14)}
        </label>
        <button class="notify" aria-label="View alerts" data-view="alerts">${icon('Bell',18)}${activeCount?'<i></i>':''}</button>
        <span class="avatar" aria-label="Demo user Alex Morgan">AM</span>
      </div>
      ${current==='overview'?summary():sectionBody()}
    </div>`;
  if (focus) {
    if (focus.id) document.getElementById(focus.id)?.focus({preventScroll:true});
    else if (focus.dataset.view) $('.db-nav [data-view="'+current+'"]')?.focus({preventScroll:true});
  }
}

const lines = [
  [8,10,9,14,12,13,18,17,16,22,19,21,20,24,26,23,25,29,28,31],
  [10,12,11,18,13,14,12,13,25,17,15,16,13,21,24,19,18,23,20,26],
  [9,11,16,12,14,20,18,19,17,23,24,21,25,23,22,26,31,29,32,31],
  [10,11,16,15,14,18,15,19,18,24,21,20,22,25,24,27,31,27,28,31],
  [24,25,26,22,24,28,25,26,27,29,27,28,27,28,31,29,31,30,31,31,29,31,31,31],
  [21,21,21,25,25,25,24,24,22,22,20,20,23,23,27,27,25,25,28,28,28,28,28,28]
];
function pathFor(values,w,h,low,high) {
  const pts = values.map((n,i) => [w*i/(values.length-1),h-(n-low)*h/(high-low)]);
  let path = 'M'+pts[0].join(',');
  for (let i=1; i<pts.length; i++) {
    const [a,b] = pts[i-1], [x,y] = pts[i], d=(x-a)*.36;
    path += ` C${a+d},${b} ${x-d},${y} ${x},${y}`;
  }
  return path;
}
function plot(id,values,w,h,low,high,stroke) {
  const path = pathFor(values,w,h,low,high);
  return `<svg class="graph" aria-hidden="true" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="fill${id}" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/>
    </linearGradient></defs>
    <path fill="url(#fill${id})" d="${path} V${h} H0Z"/>
    <path fill="none" d="${path}" stroke="currentColor" stroke-width="${stroke}" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>`;
}
function summary() {
  const count = scoped().reduce((n,c) => n+c.monitors.reduce((s,v)=>s+v,0),0);
  const active = incidents().filter(a=>!seen.has(a.id));
  const missed = !selected||selected===2 ? 1 : 0;
  const jobs = scoped().length*20;
  const services = scoped().length*4;
  const machines = scoped().map(c => machineSamples[c.id]);
  const running = machines.reduce((sum,m) => sum + m.running,0);
  const total = running + machines.reduce((sum,m) => sum + m.stopped,0);
  const metrics = [
    ['monitors','Total monitors','MonitorCheck', count,'green'],
    ['alerts','Open alerts','Bell',active.length,'red'],
    ['backups','Backup success','DatabaseBackup', missed ? ((jobs-missed)*100/jobs).toFixed(1)+'%' : '100%', 'violet'],
    ['cloud','Microsoft 365','Microsoft',services+'<small> / '+services+'</small>', 'blue'],
    ['google',navLabels.google,'Cloud',googleServices.length+'<small> / '+googleServices.length+'</small>', 'teal'],
    ['infra','VMs running','Server',running+'<small> / '+total+'</small>', 'orange']
  ];
  return `<div class="metrics">${metrics.map(([id,label,symbol,value,tone],i)=>
    `<button class="metric ${tone}" data-view="${id}"><span class="metric-label">${icon(symbol,17)} ${label}</span>
      <span class="metric-value"><strong>${value}</strong>${plot(i,lines[i],90,36,0,36,1.75)}</span>
    </button>`).join('')}</div>
    <div class="panel-grid">
      <section class="panel chart-panel">${uptime()}</section>
      <section class="panel alert-panel">
        <div class="panel-heading"><h4>Recent alerts</h4><button class="text-link" data-view="alerts">View all ${icon('ArrowRight',13)}</button></div>
        ${incidents().map(a=>alertRow(a,false)).join('')}
      </section>
    </div>`;
}

// Demo measurements cover three selectable intervals ending at the same snapshot.
const readings = [
 [99,99,98,99,98,97,98,96,97,98,96,98,99,98,98,95,92,95,94,96,98,98,97,98,99,98,97,99,97,98,97,96,97,96,98,99,98,96,97,98,99,98,99,99,98,99,97,98,98],
 [98,97,96,97,95,96,97,94,92,91,94,97,98,99,98,96,98,99,97,97,98,99,97,99,97,96,97,98,98],
 [99,96,97,98,99,98,97,96,97,98,99,99,97,98,96,97,98,99,96,93,96,97,98,97,98,99,98,96,98,98]
];
const periods = ['Last 24 hours','Last 7 days','Last 30 days'];
function atTime(i) {
  if(!period) return i===48?'Now':(Math.floor(i/2)+10)%24+':'+(i%2?'30':'00');
  return period===1 ? (24+Math.floor(i/4))+' Dec'+(i%4?' '+(i%4*6)+':00':'') : (i+2)+' Dec';
}
function series() {
  const m = selected ? [0,1.25,.95,.8][selected] : 1;
  return readings[period].map(v=>100-(100-v)*m/100);
}
function uptime() {
  const data=series();
  const avg=(data.reduce((a,b)=>a+b)/data.length).toFixed(2);
  return `<div class="panel-heading"><h4>Uptime overview</h4>
    <label class="period"><select aria-label="Uptime period" id="period">${periods.map((v,i)=>`<option value="${i}" ${i===period?'selected':''}>${v}</option>`).join('')}</select>${icon('ChevronDown',13)}</label>
    </div>
    <div class="average"><strong>${avg}%</strong><span>Average uptime</span></div>
    <div class="chart" role="img" aria-label="${avg}% average uptime for ${clients[selected]}, ${periods[period]}">
      ${['100%','99.97%','99.94%','99.91%','99.88%'].map((y,i)=>`<div class="guide" style="top:${i*25}%"><span>${y}</span></div>`).join('')}
      ${plot('up',data,480,130,99.88,100,2.25)}
      <div class="ticks">${[0,1,2,3,4].map(n=>'<span>'+atTime(Math.round((data.length-1)*n/4))+'</span>').join('')}</div>
      <div class="tracker" hidden><i></i><span></span></div>
    </div>`;
}
function alertRow(a,full) {
  const done=seen.has(a.id);
  return `<button class="alert-row" data-alert="${a.id}">
    ${mark(a)}<span class="a-title"><b>${a.title}</b><span>${clients[a.id]}</span></span>
    ${full?'<span class="n-signals">'+a.count+(a.count===1?' check':' related checks')+'</span>':''}
    ${done?chip('Acknowledged','slate'):full?chip(a.level,a.color):''}
    ${!done||full?'<span class="a-time">'+a.time+'</span>':''}
    ${full?icon('ChevronRight',15):''}
  </button>`;
}
function googlePreview(group) {
  const rows = group.map(c => {
    const sample = googleUsage[c.id];
    const label = selected ? clients[c.id] : `<button class="client-link" data-client="${c.id}">${clients[c.id]}${icon('ChevronRight',14)}</button>`;
    return `<tr><td>${label}</td><td>${sample.users}</td><td>${sample.active}</td><td>${sample.suspended}</td>
      <td>${Math.round(100*sample.used/sample.limit)}%</td></tr>`;
  }).join('');
  const example = googleUsage[selected];
  return `<div class="section-intro">${icon('Cloud')} Simulated Google Workspace data</div>
    <section class="panel google-demo">
      <h4>Provider-wide service status</h4>
      <div class="google-services">${googleServices.map(s => `<div><strong>${s}</strong>${chip('Healthy')}</div>`).join('')}</div>
      <p class="extra">These sample updates apply to all clients. You can monitor public service status without connecting a Google account.</p>
    </section>
    <section class="panel table-panel google-demo">
      <h4>Organisation usage</h4>
      <table><thead><tr><th>Client</th><th>Users</th><th>Signed in</th><th>Suspended</th><th>Storage</th></tr></thead>
        <tbody>${rows}</tbody></table>
      <p class="extra">Sign-ins cover the past 30 days. ${example ? example.used.toLocaleString('en-GB')+' GB used against a configured limit of '+example.limit.toLocaleString('en-GB')+' GB.' : 'Storage shows the share of each configured limit in use.'}</p>
    </section>`;
}
function machinePreview(group) {
  const cards = group.map(({id}) => {
    const m = machineSamples[id];
    const client = selected ? clients[id] : `<button class="client-link" data-client="${id}">${clients[id]}${icon('ChevronRight',14)}</button>`;
    return `<section class="panel vm-card" data-provider="${m.kind}">
      <div class="vm-header"><div><h4>${m.provider}</h4><p>${m.service} · ${m.scope}</p></div>${client}</div>
      <dl>${[['Total',m.running+m.stopped],['Running',m.running],['Stopped',m.stopped],['Other',0],['Unhealthy',0]].map(([label,n]) =>
        `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}</dl>
      <p>Stopped VM alerts ${m.alertOnStopped?'on':'off'}</p>
    </section>`;
  });
  return `<div class="section-intro">${icon('Server')} Simulated virtual machines · Read-only checks every 15 minutes</div>
    <div class="vm-demo">${cards.join('')}</div>
    <p class="extra">Unhealthy machines trigger alerts. Each cloud account can also flag stopped machines.</p>`;
}
function sectionBody() {
  const group = scoped();
  if(current==='google') return googlePreview(group);
  if(current==='infra') return machinePreview(group);
  if(current==='alerts') {
    const n = incidents().reduce((s,a)=>s+a.count,0);
    const total = incidents().length;
    return `<div class="section-intro">${icon('BellRing')} ${n} ${n===1?'check':'checks'} grouped into ${total} ${total===1?'incident':'incidents'}</div>
      <div class="panel rows">${incidents().map(a=>alertRow(a,true)).join('')}</div>`;
  }
  if(current==='reports') {
    return '<div class="section-intro">'+icon('CalendarDays')+' November 2026 · Monthly IT health reports</div><div class="panel rows">'+
      (selected?[selected]:[0,1,2,3]).map(i=>`<button class="alert-row" data-report="${i}"><span class="alert-mark violet">${icon('FileText',17)}</span>
      <span class="a-title"><b>${clients[i]}</b><span>${i?'Client report':'Combined report'}</span></span>
      <span class="text-link">View report ${icon('ArrowRight',14)}</span></button>`).join('')+'</div>';
  }
  let table = {
    monitors: ['Uptime checks', 'Monitors', 'Online', 'Status'],
    backups: ['Backup jobs', 'Scheduled', 'Successful', 'Status'],
    cloud: ['Microsoft 365 tenants','Services up', 'Licences used', 'Top mailbox']
  }[current];
  if(selected) table = {
    monitors: ['Check type', 'Total', 'Online', 'Status'],
    backups: ['Backup group', 'Jobs', 'Last success', 'Status'],
    cloud: ['Service', 'Availability', 'Status']
  }[current];
  const show = {monitors:1,backups:2,cloud:3}[current];
  function entries(c) {
    const name = clients[c.id];
    if(selected && current==='monitors') {
      const unavailable = c.id===1 ? [1,1,4,0] : [0,0,0,0];
      return c.monitors.map((count,i)=>[['Internet links','Servers','Network devices','Websites'][i],
        count, count-unavailable[i],unavailable[i]?chip(unavailable[i]+' offline','red'):chip('Online')]);
    }
    if(selected && current==='backups') {
      return [
        ['Server files',c.backups[0]-(c.id===2?1:0),'Today 08:42',chip('Complete')],
        ...(c.id===2?[['FILE-02',1,'Yesterday 08:42',chip('Failed','orange')]]:[]),
        ['Microsoft 365',c.backups[1],'Today 09:30',chip('Complete')]
      ];
    }
    if(selected && current==='cloud') {
      return ['Exchange Online','Teams','SharePoint','OneDrive'].map(s=>[s,'Available',chip('Healthy')]);
    }
    if(current==='monitors') {
      const total=c.monitors.reduce((s,v)=>s+v);
      return [[name,total,total-(c.id===1?6:0),c.id===1?chip('6 offline','red'):chip('Online')]];
    }
    if(current==='backups') return [[name,20,c.id===2?19:20,c.id===2?chip('1 failed','orange'):chip('Complete')]];
    return [[name, '4 / 4',c.licences.join(' / '),chip(c.storage+'%',c.storage>90?'orange':'green')]];
  }
  const note = {monitors:'Internet links, servers, devices and websites',backups:'Server and cloud backup jobs · Last 24 hours',cloud:'Exchange Online, Teams, SharePoint and OneDrive'}[current];
  const c = group[0];
  const extra = selected ? {
    monitors: 'Last checked 30 seconds ago · '+clients[c.id],
    backups: (c.id===2?'19 of 20':'20 of 20')+' jobs completed · Next scheduled run at 08:42 tomorrow',
    cloud: c.licences[0]+' of '+c.licences[1]+' licences in use · Largest mailbox at '+c.storage+'% capacity'
  }[current]:'';
  return `<div class="section-intro">${icon(views[current][1])}${note}</div>
    <div class="panel table-panel"><table><thead><tr>${table.map(t=>'<th>'+t+'</th>').join('')}</tr></thead>
    <tbody>${group.map(c=>entries(c).map(row=>'<tr>'+row.map((v,i)=>'<td>'+(i===0&&!selected?'<button class="client-link" data-client="'+c.id+'">'+v+icon('ChevronRight',14)+'</button>':v)+'</td>').join('')+'</tr>').join('')).join('')}</tbody></table>
    ${extra?'<p class="extra">'+extra+'</p>':''}</div>
    ${!selected || selected===show ? '<div class="panel rows related">'+alertRow(alerts[show-1],true)+'</div>':
    '<div class="ok">'+icon('CircleCheck',17)+' No current alerts for '+clients[selected]+'</div>'}`;
}
function showAlert(id) {
  const a = alerts[id-1], done = seen.has(id);
  $('#detail').innerHTML = `<div class="modal-head">${mark(a)}<strong id="detail-heading">${a.title}</strong>
    <button class="icon-button" data-close aria-label="Close alert" autofocus>${icon('X')}</button></div>
    <div class="detail-content"><div class="statuses">${chip(a.level,a.color)}<span>${a.time}</span><span>${a.count} ${a.count===1?'check':'related checks'}</span></div>
    <h3>${clients[id]}</h3><div class="source">${a.source}</div><p>${a.description}</p>
    <h4>What to check next</h4><p>${a.next}</p>
    <button class="btn ${done?'light':'purple'}" id="acknowledge">${icon(done?'Bell':'CheckCheck')}${done?'Reopen alert':'Acknowledge alert'}</button>
    </div>`;
  $('#acknowledge').onclick=()=>{
    done?seen.delete(id):seen.add(id);
    $('#detail').close();
    render();
    document.querySelector('[data-alert="'+id+'"]')?.focus({preventScroll:true});
  };
  $('#detail').showModal();
}
function fillReport() {
  const name = $('#brand').value.trim() || 'Office & Cloud';
  $('#report-body').innerHTML=window.monthlyReport(clients[+$('#report-client').value],name);
}
function showReport(index) {
  $('#report-client').innerHTML=options(index);
  fillReport();
  $('#report').showModal();
  $('#report').scrollTop=0;
}
$('#report-client').onchange=$('#brand').oninput=fillReport;
$('#print').onclick=()=>window.print();

function solution(team) {
  const it = team==='it';
  $$('.switch button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.team===team));
  $('#scenario').innerHTML = it ?
    `<h2 id="solution-title">Catch the outage before the calls start.</h2>
     <p>When a branch drops offline, see which connection failed and what depends on it. Start with the gateway instead of chasing every device.</p>
     <button class="text-link" data-scenario="it">Inspect the incident ${icon('ArrowRight')}</button>` :
    `<h2 id="solution-title">Give every client a clear picture.</h2>
     <p>Check all your clients from one dashboard. Switch to a single tenant to investigate a warning, then share a monthly report under your own name.</p>
     <button class="text-link" data-scenario="msp">Explore all clients ${icon('ArrowRight')}</button>`;
  $('#example').innerHTML=it?
    `<button class="example-card" data-scenario="it">
      <span class="example-kicker">${icon('Building2',17)} Northstar Health ${chip('Critical','red')}</span>
      <span class="example-title">${mark(alerts[0])}<strong>Gateway offline</strong></span>
      <span class="example-detail">Brisbane office · 2m ago</span>
      <span class="example-foot">${icon('Layers3',17)}6 checks grouped into 1 alert ${icon('ChevronRight',16)}</span></button>`:
    `<button class="example-card" data-scenario="msp"><span class="example-kicker">${icon('UsersRound',18)}Client overview</span>
     ${fleet.map(c=>`<span class="example-foot">${clients[c.id]}${chip(alerts[c.id-1].level,alerts[c.id-1].color)}${icon('ChevronRight',14)}</span>`).join('')}</button>`;
}
const demo = $('#demo');
function openDemo(view) {
  current=view;
  if (!demo.open) {
    $('#preview').style.minHeight=$('#preview').offsetHeight+'px';
    $('#demo-slot').append(dashboard);
    demo.showModal();
  }
  render();
  demo.scrollTop=0;
}
demo.onclose=()=>{
  $('#preview').append(dashboard);
  $('#preview').style.minHeight='';
};
$('#reset').onclick=()=>{
  selected=period=0;current='overview';seen.clear();render();
};
function closeMenus() {
  $$('.dropdown-menu').forEach(m=>m.hidden=true);
  $$('.dropdown > button, .mobile-menu').forEach(b=>b.setAttribute('aria-expanded','false'));
  $('#nav').classList.remove('shown');
  $('.mobile-menu').innerHTML=icon('Menu',22);
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button,a');
  if(b?.matches('.mobile-menu')){
    const show=!$('#nav').classList.contains('shown');
    closeMenus();
    b.setAttribute('aria-expanded',show);
    b.innerHTML=icon(show?'X':'Menu',22);
    $('#nav').classList.toggle('shown',show);
    return;
  }
  if(b?.matches('.dropdown > button')) {
    const menu=b.nextElementSibling, open=menu.hidden;
    $$('.dropdown > button').forEach(t=>{t.setAttribute('aria-expanded','false');t.nextElementSibling.hidden=true;});
    b.setAttribute('aria-expanded',open);menu.hidden=!open;
    return;
  }
  closeMenus();
  if(e.target instanceof HTMLDialogElement) {
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
  }
  if(!b)return;
  const d=b.dataset;
  if('close' in d)b.closest('dialog').close();
  else if('open' in d)openDemo(d.open);
  else if('report' in d)showReport(d.report===''?selected:+d.report);
  else if(d.view){current=d.view;render(true);}
  else if(d.alert)showAlert(+d.alert);
  else if(d.client){selected=+d.client;render();$('#client').focus({preventScroll:true});}
  else if(d.team)solution(d.team);
  else if(d.scenario) {
    selected=d.scenario==='it'?1:0;
    openDemo(selected?'alerts':'overview');
    if(selected)showAlert(selected);
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]')){
    const b=$('.dropdown > button[aria-expanded=true]')||$('.mobile-menu[aria-expanded=true]');
    closeMenus();b?.focus();
  }
});
$('.header').addEventListener('focusout',e=>{if(!$('.header').contains(e.relatedTarget))closeMenus();});
dashboard.addEventListener('change',e=>{
  if(e.target.id==='client'){selected=+e.target.value;render(true);}
  if(e.target.id==='period'){period=+e.target.value;render(true);}
});
dashboard.addEventListener('pointermove',e=>{
  const target=e.target.closest('.chart'), marker=$('.tracker');
  if(!marker)return;
  if(!target){marker.hidden=true;return;}
  const data=series(), r=target.getBoundingClientRect();
  const x=Math.min(1,Math.max((e.clientX-r.left)/r.width,0));
  const n=Math.round(x*(data.length-1));
  marker.style.left=100*n/(data.length-1)+'%';
  marker.style.setProperty('--position',(100-data[n])*100/.12+'%');
  marker.classList.toggle('at-end',x>.6);
  marker.querySelector('span').textContent=atTime(n)+' · '+data[n].toFixed(2)+'%';
  marker.hidden=false;
});
dashboard.addEventListener('pointerleave',()=>{if($('.tracker'))$('.tracker').hidden=true;});
// A cached marketing document on the app host must preserve the sign-in callback.
if (location.origin === 'https://app.officeandcloud.com') {
  document.body.hidden = true;
  location.replace('/product.html' + location.search + location.hash);
} else {
  solution('it');
  render();
  loadSnapshot();
}

// Start with the embedded sample to keep the dashboard usable offline. Only
// validated numbers from this public preview API may replace the initial data.
async function loadSnapshot() {
  if (location.protocol !== 'https:') return;
  const endpoint = 'https://api.officeandcloud.com/v1/demo';
  const number = x => Number.isSafeInteger(x) && x >= 0 && x <= 100000;
  const vector = (v,n) => Array.isArray(v) && v.length === n && v.every(number);
  try {
    const response = await fetch(endpoint, {
      mode:'cors', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error('Preview API unavailable');
    const data = await response.json();
    const validClients = Array.isArray(data.clients) && data.clients.length===fleet.length &&
      data.clients.every((c,i)=>c.id===i+1 && vector(c.monitors,4) && vector(c.backups,2) &&
        vector(c.licences,2) && c.licences[0]<=c.licences[1] && number(c.storage) && c.storage<=100);
    const validIncidents = Array.isArray(data.incidents) && data.incidents.length===alerts.length &&
      data.incidents.every((a,i)=>a.id===i+1 && a.cause===['gateway','backup','mailbox'][i] &&
        number(a.count) && a.count>0);
    if(data.version!==1 || data.mode!=='demo' || !validClients || !validIncidents)
      throw new Error('Incompatible preview data');
    let changed = false;
    for (const c of data.clients) {
      const item = fleet[c.id-1];
      for (const prop of ['monitors','backups','licences','storage']) {
        if(String(c[prop])!==String(item[prop])) changed = true;
        item[prop]=c[prop];
      }
    }
    for (const incident of data.incidents) {
      const item=alerts[incident.id-1];
      if(item.count!==incident.count) changed=true;
      item.count=incident.count;
    }
    dashboard.dataset.source='api';
    if(changed) render(true);
  } catch {
    dashboard.dataset.source='embedded';
  }
}
