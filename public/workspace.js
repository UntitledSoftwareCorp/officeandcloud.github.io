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
  let monitors = [], selected = 'all', generation = 0, writing = false, stopped = false;
  root.innerHTML = `
    <header class="ws-top">
      <div class="ws-wrap">
        <a href="https://officeandcloud.com/"><img width="1371" height="264" src="assets/cloudcase-logo-for-light.svg" alt="Office &amp; Cloud home"></a>
        <div class="ws-account">${icon('UserRound', 16)}<span dir="auto"></span></div>
        <button class="ws-link" id="ws-logout">Log out</button>
      </div>
    </header>
    <div class="ws-wrap ws-content">
      <div class="ws-heading">
        <div>
          <h1>Monitoring</h1>
          <div class="ws-refresh"><span role="status" id="ws-time">Loading monitors…</span>
            <button id="ws-refresh" class="ws-link">${icon('RefreshCw', 15)} Refresh</button>
          </div>
        </div>
        <button class="btn purple small" id="ws-add" hidden>${icon('Plus')} Add monitor</button>
      </div>
      <p role="alert" class="ws-error" id="ws-error"></p>
      <section class="ws-welcome" aria-labelledby="ws-welcome-heading" hidden>
        <div class="ws-intro">
          <div class="ws-emblem">${icon('Activity', 28)}</div>
          <h2 id="ws-welcome-heading">Add your first monitor</h2>
          <p>Track a backup, scheduled job or server. Each check-in tells you when it last ran and whether it succeeded.</p>
          <button class="btn purple small" id="ws-first">${icon('Plus')} Add monitor</button>
        </div>
        <ol>
          <li>${icon('Timer', 22)}<div><strong>Choose a time limit</strong>Allow a little more time than the job usually needs between runs.</div></li>
          <li>${icon('CloudUpload', 22)}<div><strong>Send a check-in</strong>Add the supplied command to your server or job script.</div></li>
          <li>${icon('Bell', 22)}<div><strong>Review alerts here</strong>Failed or late check-ins appear in this dashboard until the next success.</div></li>
        </ol>
      </section>
      <section aria-label="Monitor overview" id="ws-dashboard" hidden>
        <div class="ws-filters" role="group" aria-label="Filter by status">
          ${filters.map(([key, label, symbol, color]) => `<button class="${color}" data-filter="${key}">
              <span>${icon(symbol, 19)} ${label}</span><strong></strong>
            </button>`).join('')}
        </div>
        <div class="ws-panel">
          <div class="ws-tools">
            <h2 id="ws-list-title">Monitors</h2>
            <label class="ws-client">${icon('Building2', 16)}
              <select id="ws-client" aria-label="Filter by client"></select>${icon('ChevronDown', 15)}
            </label>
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
    <dialog aria-labelledby="ws-dialog-title"></dialog>`;

  const modal = $('dialog'), clients = $('#ws-client'), refresh = $('#ws-refresh');
  const error = $('#ws-error');
  $('.ws-account span').textContent = email;
  $('.ws-account span').title = email;

  function statusOf(m, now) {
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
        ${key === 'alert' && !m.acknowledgedAt ? '<button data-action="ack" class="ws-link">Acknowledge</button>' : ''}
        <button data-action="remove" class="ws-link ws-remove">Remove</button>
      </div>`;
    row.dataset.id = m.id;
    row.querySelector('.ws-name strong').textContent = m.name;
    row.querySelector('.ws-name span').textContent = m.client;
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

  function render() {
    const empty = monitors.length === 0;
    $('.ws-welcome').hidden = !empty;
    $('#ws-dashboard').hidden = empty;
    $('#ws-add').hidden = empty;
    $('#ws-add').disabled = monitors.length >= 50;
    $('#ws-add').innerHTML = monitors.length >= 50 ? '50 monitor limit' : icon('Plus') + ' Add monitor';
    if (empty) {
      selected = 'all';
      $('#ws-list').replaceChildren();
      clients.replaceChildren();
      return;
    }
    const previous = clients.value;
    const names = [...new Set(monitors.map(m => m.client))].sort((a, b) => a.localeCompare(b));
    clients.replaceChildren(new Option('All clients',''), ...names.map(name => new Option(name || 'No client', ':' + name)));
    if (names.some(name => ':' + name === previous)) clients.value = previous;
    const now = Date.now();
    const data = monitors
      .filter(m => !clients.value || clients.value === ':' + m.client)
      .map(m => ({monitor:m, status:statusOf(m, now)}));
    const inFilter = key => item => key === 'all' || item.status[0] === key;
    for (const button of root.querySelectorAll('[data-filter]')) {
      const key = button.dataset.filter;
      button.setAttribute('aria-pressed', key === selected);
      button.querySelector('strong').textContent = data.filter(inFilter(key)).length;
    }
    const rows = data.filter(inFilter(selected)).map(rowFor);
    const focused = document.activeElement;
    const focusedId = focused?.closest('.ws-row')?.dataset.id;
    $('#ws-list').replaceChildren(...rows);
    $('#ws-no-results').hidden = !!rows.length;
    $('.ws-column-head').hidden = !rows.length;
    $('#ws-no-results').textContent = selected === 'alert' ? 'No alerts for this selection.' : 'No monitors match this filter.';
    if (focusedId) {
      const row = rows.find(r => r.dataset.id === focusedId);
      const button = row?.querySelector(`[data-action="${focused.dataset.action}"]`);
      (button || refresh).focus({preventScroll:true});
    }
  }

  async function reload() {
    if (stopped || writing || refresh.disabled || modal.open) return;
    const current = ++generation;
    refresh.disabled = true;
    try {
      const data = await api('/v1/workspace');
      if (current !== generation) return;
      monitors = data.monitors;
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
    modal.innerHTML = `<h2 id="ws-dialog-title" tabindex="-1">${title}</h2>${content}<p class="ws-error" role="alert"></p>`;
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
      if (!stopped) done(response);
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
        <label>Monitor name
          <input name="monitorName" maxlength="80" required placeholder="Nightly backup" autocomplete="off">
        </label>
        <label>Client <span>(optional)</span>
          <input name="client" maxlength="80" autocomplete="off" list="ws-names">
          <datalist id="ws-names"></datalist>
        </label>
        <label for="ws-interval">Time limit</label>
        <div class="ws-pair">
          <input id="ws-interval" name="period" type="number" inputmode="numeric" value="10" min="1" max="43200" required>
          <select aria-label="Time unit" name="unit"><option value="1">Minutes</option><option value="60">Hours</option><option value="1440">Days</option></select>
        </div>
        <div class="ws-buttons"><button type="button" class="btn light small" data-close>Cancel</button>
          <button type="submit" class="btn purple small">Create monitor</button></div>
      </form>`);
    const form = modal.querySelector('form');
    const {monitorName, client, period, unit} = form.elements;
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
      write('/v1/monitors', {name, client:client.value.trim(), intervalMinutes}, form.querySelector('[type=submit]'), ({monitor, token}) => {
        selected = 'all';
        clients.value = '';
        monitors.unshift(monitor);
        render();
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
      <p>Run the matching command when your job succeeds or fails. The dashboard will flag late or failed check-ins.</p>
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
      <p>Removing <strong dir="auto"></strong> permanently deletes this monitor and disables its check-in token.</p>
      <div class="ws-buttons"><button class="btn light small" data-close>Cancel</button>
        <button class="btn small ws-danger" id="ws-confirm">Remove monitor</button></div>`);
    modal.querySelector('strong').textContent = monitor.name;
    $('#ws-confirm').onclick = event => write('/v1/remove', {id:monitor.id}, event.currentTarget, () => {
      monitors = monitors.filter(m => m.id !== monitor.id);
      modal.close();
      render();
      (monitors.length ? $('#ws-add') : $('#ws-first')).focus({preventScroll:true});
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
  $('#ws-commands').onclick = () => showSetup();
  $('#ws-add').onclick = $('#ws-first').onclick = addMonitor;
  $('#ws-list').onclick = event => {
    const action = event.target.closest('[data-action]');
    if (!action || writing) return;
    const monitor = monitors.find(m => m.id === action.closest('.ws-row').dataset.id);
    if (action.dataset.action === 'remove') return confirmRemoval(monitor);
    write('/v1/acknowledge', {id:monitor.id}, action, result => {
      monitors = monitors.map(m => m.id === monitor.id ? result.monitor : m);
      render();
    });
  };
  $('.ws-filters').onclick = event => {
    const button = event.target.closest('[data-filter]');
    if (button) {
      selected = button.dataset.filter;
      render();
    }
  };
  clients.onchange = render;
  refresh.onclick = reload;
  const whenVisible = () => { if (!document.hidden) reload(); };
  const timer = setInterval(whenVisible, 60000);
  document.addEventListener('visibilitychange', whenVisible);
  function cleanup() {
    stopped = true;
    ++generation;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', whenVisible);
    root.replaceChildren();
  }
  $('#ws-logout').onclick = () => {
    cleanup();
    signOut();
  };
  reload();
  return cleanup;
};
