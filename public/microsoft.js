'use strict';
window.setupMicrosoft = function setupMicrosoft({root,api,refresh,client,monitor}) {
  if (root.querySelector('#ms-dialog')) return;
  const editing=!!monitor;
  const dialog=document.createElement('dialog');
  dialog.id='ms-dialog';
  dialog.setAttribute('aria-labelledby','ms-heading');
  dialog.innerHTML=`
    <h2 id="ms-heading">${editing?'Manage Microsoft 365':'Connect Microsoft 365'}</h2>
    <p>Check Microsoft 365 service health every 15 minutes. A tenant administrator must grant read access through Microsoft Graph.</p>
    <details ${editing?'':'open'}>
      <summary>Set up Microsoft Entra access</summary>
      <ol>
        <li>Open <a href="https://entra.microsoft.com/" target="_blank" rel="noopener noreferrer">Microsoft Entra</a> and create a dedicated single-tenant app under <b>App registrations</b>. Leave the redirect URI blank.</li>
        <li>In <b>API permissions</b> add Microsoft Graph <b>Application permissions</b>. Select <b>ServiceHealth.Read.All</b> for service health. For the optional metrics below, add <b>LicenseAssignment.Read.All</b> for licences and <b>Reports.Read.All</b> for mailbox usage. Grant admin consent.</li>
        <li>Copy the Directory (tenant) ID and Application (client) ID from Overview. Under <b>Certificates &amp; secrets</b> create a client secret and copy its <b>Value</b>. Update the connection before the secret expires.</li>
      </ol>
    </details>
    <form autocomplete="off">
      <div class="ms-line" ${editing?'hidden':''}>
        <label>Monitor name<input name="titleField" placeholder="Microsoft 365" maxlength="80" value="Microsoft 365"></label>
        <label>Client (optional)<input name="clientField" maxlength="80" placeholder="Company name"></label>
      </div>
      <label>Directory (tenant) ID<input required name="tenant" maxlength="36" spellcheck="false" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></label>
      <label>Application (client) ID<input required name="appId" maxlength="36" spellcheck="false" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></label>
      <label>Client secret value<input required type="password" name="secret" autocomplete="new-password" minlength="8" maxlength="512" placeholder="${editing?'Enter a new secret to update':'Paste the secret value'}"></label>
      <label><input name="licenses" type="checkbox">Include licence usage</label>
      <label><input name="mailbox" type="checkbox">Include highest mailbox storage percentage</label>
      <p class="ms-note">The connector encrypts your app secret with AWS KMS. Mailbox reports are processed in memory. Only the highest percentage is saved. Removing this monitor deletes its connection. Revoke the app in Entra if you no longer use it.</p>
      <div role="status" aria-live="polite"></div>
      <div class="ms-buttons">
        <button type="button" id="ms-close" class="btn light small">Cancel</button>
        <button type="button" id="ms-sync" class="btn light small" hidden>Check now</button>
        <button type="submit" class="btn purple small" id="ms-save">${editing?'Update connection':'Connect tenant'}</button>
      </div>
    </form>`;
  root.append(dialog);
  const $=s=>dialog.querySelector(s);
  const form=$('form'),fields=form.elements, status=$('[role=status]');
  fields.clientField.value=client||'';
  fields.tenant.pattern=fields.appId.pattern='[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}';
  let busy=false, draft=null;
  function message(text,err=false) {
    status.textContent=text;
    status.classList.toggle('ms-error',err);
    if(text) status.scrollIntoView({block:'nearest'});
  }
  function pending(value) {
    busy=value;
    form.querySelectorAll('button,input').forEach(el=>el.disabled=value);
  }
  function finish() {
    fields.secret.value='';
    draft=null;
    dialog.close();
    dialog.remove();
    refresh();
  }
  function describe(err) {
    message(err.message || 'Connection unavailable. Check your settings and try again.',true);
  }
  async function cancel() {
    if(busy)return;
    if(draft) {
      pending(true);
      try {await api('/v1/remove',{id:draft.monitor.id});}
      catch {message('Remove the unfinished monitor from Monitors to cancel setup.',true);}
    }
    finish();
  }
  $('#ms-close').onclick=cancel;
  dialog.oncancel=e=>{e.preventDefault();cancel();};
  dialog.showModal();
  if(editing) {
    pending(true);
    api('/v1/microsoft',{id:monitor.id,action:'info'}).then(data=>{
      if(!data.connected)throw new Error('Connection missing. Remove this monitor and connect the tenant again.');
      fields.tenant.value=data.tenantId;
      fields.tenant.readOnly=true;
      fields.appId.value=data.clientId;
      fields.licenses.checked=data.licenses;
      fields.mailbox.checked=data.mailbox;
      $('#ms-sync').hidden=false;
      pending(false);
    }).catch(err=>{describe(err);busy=false;$('#ms-close').disabled=false;});
  }
  $('#ms-sync').onclick=async()=>{
    if(busy)return;
    pending(true);
    message('Checking Microsoft 365…');
    try {await api('/v1/microsoft',{id:monitor.id,action:'sync'}); finish();}
    catch(err){describe(err);pending(false);refresh();}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const config={action:'connect',tenantId:fields.tenant.value.trim(),clientId:fields.appId.value.trim(),
      secret:fields.secret.value.trim(),licenses:fields.licenses.checked,mailbox:fields.mailbox.checked};
    pending(true);
    message('Checking permissions and collecting service health…');
    try {
      if(!editing && !draft) {
        draft=await api('/v1/monitors',{kind:'m365',intervalMinutes:45,
          name:fields.titleField.value.trim() || 'Microsoft 365',client:fields.clientField.value.trim()});
        fields.titleField.readOnly=fields.clientField.readOnly=true;
      }
      const id=editing?monitor.id:draft.monitor.id;
      await api('/v1/microsoft',{...config,id,token:draft?.token});
      finish();
    } catch(err) {
      fields.secret.value='';
      pending(false);
      describe(err);
    } finally {config.secret='';}
  };
};
