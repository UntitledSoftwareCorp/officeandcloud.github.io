'use strict';

// The same dialog is also opened from Cloud accounts. Only this dialog handles
// the temporary CloudFormation URL. Credentials stay in AWS.
window.awsEc2Regions=('us-east-1 us-east-2 us-west-1 us-west-2 af-south-1 ap-east-1 ap-east-2 '+
  'ap-south-1 ap-south-2 ap-southeast-1 ap-southeast-2 ap-southeast-3 ap-southeast-4 ap-southeast-5 ap-southeast-6 ap-southeast-7 '+
  'ap-northeast-1 ap-northeast-2 ap-northeast-3 ca-central-1 ca-west-1 eu-central-1 eu-central-2 eu-west-1 eu-west-2 eu-west-3 '+
  'eu-north-1 eu-south-1 eu-south-2 il-central-1 me-south-1 me-central-1 mx-central-1 sa-east-1').split(' ').sort();

window.setupAwsAccount=function setupAwsAccount({root,api,link,links=[],onDone,onCancel,forVm=false}) {
  if (root.querySelector('#aws-account-dialog')) return;
  const dialog=document.createElement('dialog');
  dialog.id='aws-account-dialog';
  dialog.setAttribute('aria-labelledby','aws-title');
  root.append(dialog);
  const $=selector=>dialog.querySelector(selector);
  const call=(action,data)=>api('/v1/sites',{action,...data});
  const live=()=>dialog.open && dialog.isConnected;
  let active=link && !link.pending ? link : null;
  let pending=link?.pending ? link : link?.replacement;
  let saved, verified, timer, until, busy=false;
  const target=()=>({id:pending.id,externalId:pending.externalId,...(active?{replacement:true}:{})});
  const permissions=account=>[account.billing?'Cost Explorer':'', account.cognito?'Cognito':'',
    account.regions?.length?'EC2 in '+account.regions.join(', '):''].filter(Boolean).join(' · ');

  function status(message,problem=false) {
    const node=$('#aws-status');
    node.textContent=message;
    node.classList.toggle('ws-error',problem);
    if (problem) node.scrollIntoView({block:'nearest'});
  }
  function lock(value) {
    busy=value;
    for (const el of dialog.querySelectorAll('button,input,select')) el.disabled=value;
  }
  function stopChecks() {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange',onReturn);
  }
  function close() {
    stopChecks();
    dialog.close();
    dialog.remove();
    if (verified) onDone(verified);
    else onCancel(saved);
  }
  dialog.oncancel=e=>{e.preventDefault(); if (!busy) close();};
  function view(title,content) {
    stopChecks();
    busy=false;
    dialog.innerHTML='<h2 id="aws-title" tabindex="-1"></h2>'+content;
    $('#aws-title').textContent=title;
    $('#aws-close').onclick=close;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $('#aws-title').focus({preventScroll:true});
  }
  function advanced(account) {
    const details=$('#aws-advanced');
    details.hidden=!account;
    if (!account) return;
    details.innerHTML=`
      <summary>Advanced setup</summary>
      <small>Role ARN</small><code id="aws-arn"></code>
      <small>External ID</small><code id="aws-external"></code>
      <p>For manual setup, review the template and upload it to
        <a href="https://ca-central-1.console.aws.amazon.com/cloudformation/home?region=ca-central-1"
          target="_blank" rel="noopener noreferrer">CloudFormation</a>. Create the stack once per account.</p>
      <button type="button" class="btn small light" id="aws-download">Download template</button>`;
    $('#aws-arn').textContent=account.roleArn;
    $('#aws-external').textContent=account.externalId;
    $('#aws-download').onclick=()=>{
      const a=document.createElement('a');
      const url=URL.createObjectURL(new Blob([JSON.stringify(account.template,null,2)],{type:'application/json'}));
      a.href=url;
      a.download='OfficeAndCloud-AWS.json';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
  }

  function edit() {
    const existing=pending || active;
    view(existing?'Manage AWS connection':'Connect AWS',`
      <p>Choose read-only access for this account. Sign in directly with AWS. Office &amp; Cloud never asks for your password or access keys.</p>
      <form id="aws-form" autocomplete="off">
        <div class="aws-pair">
          <label>AWS account ID<input name="account" required inputmode="numeric" pattern="[0-9]{12}" maxlength="12" placeholder="12 digits"></label>
          <label>Connection name<input name="name" maxlength="80" placeholder="Optional"></label>
        </div>
        <button id="aws-existing" type="button" class="ws-link" hidden>Manage existing connection</button>
        <div class="aws-options">
          <label><input type="checkbox" name="billing">Costs by service
            <small>Cost Explorer can read account costs and usage. Website queries filter by a cost allocation tag and may incur AWS fees.</small></label>
          <label><input type="checkbox" name="cognito">Cognito users
            <small>List user pools and users in this account. Each website reads users from its selected pool.</small></label>
          <label><input type="checkbox" name="ec2">Virtual machines
            <small>Read EC2 instance status in the regions you select.</small></label>
          <div id="aws-regions" hidden>
            <div id="aws-choices"></div>
            <button type="button" class="ws-link" id="aws-add-region">+ Add region</button>
          </div>
        </div>
        <small id="aws-change-note" hidden>Changing permissions requires a new AWS stack. Keep the current stack until we verify the new connection.</small>
        <details id="aws-advanced" hidden></details>
        <div id="aws-status" role="status"></div>
        <div class="aws-actions">
          <button type="button" id="aws-close" class="btn light small">Cancel</button>
          <button type="submit" id="aws-prepare" class="btn purple small">Continue</button>
        </div>
      </form>`);
    const form=$('#aws-form'), field=name=>form.elements.namedItem(name);
    field('account').value=existing?.account || '';
    field('name').value=existing?.name || '';
    field('account').readOnly=field('name').readOnly=!!existing;
    field('billing').checked=!!existing?.billing;
    field('cognito').checked=!!existing?.cognito;
    field('ec2').checked=!!existing?.regions?.length || (forVm && !pending);
    $('#aws-change-note').hidden=!active;
    if (active && !pending) {
      advanced(active);
      $('#aws-prepare').textContent='Review changes';
      const check=document.createElement('button');
      check.type='button';
      check.className='ws-link';
      check.textContent='Verify current access';
      check.onclick=async()=>{
        lock(true);
        status('Checking the current AWS role…');
        try {
          await call('connect',{id:active.id,externalId:active.externalId});
          if (live()) status('Current AWS role verified. Unsaved changes are excluded.');
        } catch(e) {
          if (live()) status(e.message,true);
        } finally {if (live()) lock(false);}
      };
      $('#aws-advanced').append(check);
    }
    if (existing) $('#aws-close').textContent=pending?'Finish later':'Close';
    const choices=$('#aws-choices');
    const selected=()=>Array.from(choices.querySelectorAll('select'),el=>el.value);
    function addRegion(region) {
      const row=document.createElement('div');
      row.innerHTML='<label>EC2 region<select name="region" required></select></label><button type="button" class="ws-link">Remove</button>';
      const select=row.querySelector('select');
      for (const value of window.awsEc2Regions) select.add(new Option(value,value));
      select.value=region;
      row.querySelector('button').onclick=()=>{
        row.remove();
        if (!choices.children.length) {
          field('ec2').checked=false;
          $('#aws-regions').hidden=true;
          field('ec2').focus();
        } else $('#aws-add-region').focus();
      };
      choices.append(row);
      return select;
    }
    for (const region of existing?.regions || []) addRegion(region);
    field('ec2').onchange=()=>{
      $('#aws-regions').hidden=!field('ec2').checked;
      if (field('ec2').checked && !choices.children.length) addRegion('ca-central-1');
    };
    field('ec2').onchange();
    $('#aws-add-region').onclick=()=>{
      const used=selected();
      if (used.length<window.awsEc2Regions.length) addRegion(window.awsEc2Regions.find(r=>!used.includes(r))).focus();
    };
    field('account').oninput=()=>{
      const other=!existing && links.find(l=>l.kind==='aws' && l.account===field('account').value);
      $('#aws-existing').hidden=!other;
      status(other?'This account already has a connection. Manage it to change permissions.':'');
      $('#aws-existing').onclick=()=>{
        active=other.pending?null:other;
        pending=other.pending?other:other.replacement;
        if (pending) review();
        else edit();
      };
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if (busy) return;
      if (!$('#aws-existing').hidden) return $('#aws-existing').focus();
      const account=field('account').value.trim(), name=field('name').value.trim() || 'AWS '+account;
      const billing=field('billing').checked, cognito=field('cognito').checked;
      const regions=field('ec2').checked?selected().sort():[];
      if (!billing && !cognito && !regions.length) return status('Select at least one permission.',true);
      if (new Set(regions).size!==regions.length) return status('Choose each EC2 region once.',true);
      const matches=l=>l && l.cognito===cognito && l.billing===billing && [...(l.regions || [])].sort().join()===regions.join();
      if (matches(pending)) return review();
      if (matches(active)) return status('These permissions are already active. Select different permissions or close this window.');
      lock(true);
      status('Preparing your AWS connection…');
      try {
        const result=await call('prepare',{kind:'aws',name,account,billing,cognito,regions,...(existing?{id:existing.id}:{})});
        if (!live()) return;
        pending=result.link;
        saved=active?{...active,replacement:pending}:pending;
        review();
      } catch (e) {
        if (live()) {lock(false);status(e.message,true);}
      }
    };
  }

  function review() {
    view(active?'Approve permission changes':'Approve access in AWS',`
      <div class="aws-summary"><strong id="aws-account"></strong><small id="aws-scope"></small>
        <button id="aws-edit" type="button" class="ws-link">Edit permissions</button></div>
      <p>Sign in to the account above. Review the prefilled CloudFormation page, acknowledge the named IAM role and choose <strong>Create stack</strong>. We’ll verify access automatically.</p>
      <div id="aws-launch-row">
        <a id="aws-launch" class="btn purple small" target="_blank" rel="noopener noreferrer" hidden>Connect with AWS ↗</a>
        <button type="button" class="ws-link" id="aws-refresh">Refresh link</button>
      </div>
      <small id="aws-lifetime">The AWS link expires in 30 minutes. You’ll need permission to create a stack and an IAM role.</small>
      <div id="aws-status" role="status"></div>
      <details id="aws-advanced"></details>
      <div class="aws-actions">
        <button id="aws-cancel-change" type="button" class="ws-link ws-remove" hidden>Discard changes</button>
        <button id="aws-close" type="button" class="btn light small">Finish later</button>
        <button id="aws-verify" type="button" class="btn light small">Check now</button>
      </div>`);
    $('#aws-account').textContent=pending.name+' · '+pending.account;
    $('#aws-scope').textContent=permissions(pending);
    $('#aws-edit').onclick=edit;
    $('#aws-verify').onclick=()=>verify(true);
    $('#aws-cancel-change').hidden=!active;
    $('#aws-cancel-change').onclick=async()=>{
      stopChecks();
      lock(true);
      try {
        const {link}=await call('cancelChange',target());
        if (!live()) return;
        saved=active={vmCount:active.vmCount,...link};
        const discarded=pending.roleArn;
        pending=null;
        edit();
        status('Your original access is unchanged. If you created a new stack for '+discarded+', remove that unused stack in AWS.');
      } catch(e) {
        if (live()) {lock(false);status(e.message,true);}
      }
    };
    if (active) $('#aws-lifetime').textContent+=' Keep the original stack until this change is verified.';
    advanced(pending);
    const launch=$('#aws-launch'),refresh=$('#aws-refresh');
    refresh.onclick=async()=>{
      launch.hidden=true;
      refresh.disabled=true;
      refresh.textContent='Creating link…';
      status('');
      try {
        const {url}=await call('launch',target());
        if (!launch.isConnected) return;
        const u=new URL(url);
        if (u.origin!=='https://ca-central-1.console.aws.amazon.com' || u.username || u.password ||
          u.pathname!=='/cloudformation/home' || !u.hash.startsWith('#/stacks/create/review?')) throw Error();
        launch.href=u.href;
        launch.hidden=false;
      } catch {
        if (launch.isConnected) status('Couldn’t create an AWS link. Refresh it or use Advanced setup.',true);
      } finally {
        refresh.textContent='Refresh link';
        refresh.disabled=busy;
      }
    };
    launch.onclick=()=>{
      stopChecks();
      until=Date.now()+180000;
      document.addEventListener('visibilitychange',onReturn);
      status('Waiting for AWS approval. You can leave this window open while the stack is created.');
      timer=setTimeout(()=>verify(false),6000);
    };
    refresh.onclick();
  }

  // Poll only after the user opens AWS. Bound attempts, never overlap requests
  // and stop when the modal changes or the user leaves the workspace.
  function onReturn() {
    if (!document.hidden) verify(false);
  }
  async function verify(manual) {
    if (!live()) return stopChecks();
    if (busy) return;
    clearTimeout(timer);
    if (!manual && Date.now()>=until) {
      stopChecks();
      status('Automatic checks paused. Choose Check now after AWS finishes creating your stack.');
      return;
    }
    lock(true);
    if (manual) status('Checking the AWS role…');
    try {
      const {link}=await call('connect',target());
      if (!live()) return;
      verified={vmCount:active?.vmCount || 0,...link};
    } catch(e) {
      if (!live()) return;
      lock(false);
      if (!manual && Date.now()<until) {
        status('Waiting for AWS. We’ll check again shortly.');
        timer=setTimeout(()=>verify(false),12000);
      } else {
        stopChecks();
        status(e.message+' If AWS is still creating your stack, wait for it to finish and check again.',true);
      }
      return;
    }
    if (!active) return close();
    view('AWS connection updated',`
      <p>The new role is verified. Remove the old CloudFormation stack in AWS to revoke its access.</p>
      <small>Old role to retire</small><code id="aws-old"></code>
      <small>New role to keep</small><code id="aws-new"></code>
      <div class="aws-actions"><button id="aws-close" type="button" class="btn purple small">Done</button></div>`);
    $('#aws-old').textContent=active.roleArn;
    $('#aws-new').textContent=verified.roleArn;
  }
  if (pending) review();
  else edit();
};

// Azure and Google Cloud use one provider-side identity per subscription or
// project. The browser forwards only the public IDs produced by the script.
function providerIdentity(link) {
  return link.externalId ? 'oac-'+link.externalId.replaceAll('-','').slice(0,20) : '';
}

window.setupProviderAccount=function setupProviderAccount({root,api,kind,link,links=[],onDone,onCancel,forVm=false,legacyGroups=[],onLegacy}) {
  if (!['azure','gcp'].includes(kind) || root.querySelector('#provider-account-dialog')) return;
  const azure=kind==='azure', label=azure?'Azure':'Google Cloud', key=azure?'subscriptionId':'projectId';
  const subject=azure?'subscription':'project';
  const uid=/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
  const dialog=document.createElement('dialog');
  dialog.id='provider-account-dialog';
  dialog.setAttribute('aria-labelledby','provider-title');
  root.append(dialog);
  const $=selector=>dialog.querySelector(selector);
  const live=()=>dialog.isConnected && dialog.open;
  let active=link && !link.pending?link:null, pending=link?.pending?link:link?.replacement;
  let saved,verified,busy=false;
  const target=()=>({id:pending.id,externalId:pending.externalId,...(active?{replacement:true}:{})});
  function status(message,error=false) {
    const el=$('#provider-status');
    el.textContent=message;
    el.classList.toggle('ws-error',error);
    if (error) el.scrollIntoView({block:'nearest'});
  }
  function close() {
    if (busy) return;
    dialog.close();
    dialog.remove();
    if (verified) onDone(verified);
    else onCancel(saved);
  }
  dialog.oncancel=e=>{e.preventDefault();close();};
  function view(title,content) {
    dialog.innerHTML='<h2 id="provider-title" tabindex="-1"></h2>'+content;
    $('#provider-title').textContent=title;
    $('#provider-close').onclick=close;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $('#provider-title').focus({preventScroll:true});
  }
  async function submit(request,message,success) {
    if (busy) return;
    const elements=[...dialog.querySelectorAll('button:enabled,input:enabled,textarea:enabled')];
    busy=true;
    elements.forEach(el=>el.disabled=true);
    status(message);
    try {
      const result=await api('/v1/sites',request);
      busy=false;
      if (live()) success(result.link);
    } catch (e) {
      if (live()) status(e.message || 'Could not update this connection. Try again.',true);
    } finally {
      busy=false;
      for (const el of elements) if (el.isConnected) el.disabled=false;
    }
  }
  function edit() {
    const existing=pending || active, legacy=active && !active.externalId;
    view((existing?'Manage ':'Connect ')+label,`
      <p>Connect this ${subject} once for websites and VM monitors. Grant read access in ${label} Cloud Shell without sharing passwords or private keys.</p>
      <form id="provider-form" autocomplete="off">
        <div class="aws-pair">
          <label>${azure?'Subscription ID':'Project ID'}<input name="${key}" required spellcheck="false" maxlength="${azure?36:30}" placeholder="${azure?'Subscription GUID':'my-project-id'}"></label>
          <label>Connection name<input name="name" maxlength="80" placeholder="Optional"></label>
        </div>
        <button id="provider-existing" type="button" class="ws-link" hidden>Manage existing connection</button>
        <div class="aws-options">
          <label><input name="billing" type="checkbox">Website costs
            <small>${azure?'Read costs for the resource groups you specify.':'Read a standard BigQuery billing export and filter costs to this project. Queries may incur charges.'}</small></label>
          <label><input name="vm" type="checkbox">Virtual machines
            <small>Check ${azure?'Azure VM':'Compute Engine'} status across this ${subject}.</small></label>
        </div>
        <fieldset id="provider-costs" hidden disabled>
          ${azure?`
            <label>Resource groups<textarea name="resourceGroups" rows="3" required spellcheck="false" placeholder="One group per line"></textarea></label>
            <small>Enter up to 20 resource groups, one per line. Keep any groups your websites already use.</small>`:`
            <label>Billing export project ID<input name="billingProject" placeholder="Same as project above" maxlength="30" spellcheck="false"></label>
            <label>BigQuery dataset<input name="dataset" required maxlength="1024" pattern="[A-Za-z0-9_]+" spellcheck="false"></label>
            <label>Standard export table<input name="table" required maxlength="1024" pattern="[A-Za-z0-9_]+" placeholder="gcp_billing_export_v1_…" spellcheck="false"></label>
            <small>Use an existing <a href="https://cloud.google.com/billing/docs/how-to/export-data-bigquery-setup" target="_blank" rel="noopener noreferrer">standard billing export</a>. Access covers the whole export table. Website queries use this project's ID.</small>`}
        </fieldset>
        ${active?`<small>${legacy?'Switch this connection to keyless access.':'Permission changes use a new identity.'} Keep the current access in place until verification succeeds.</small>`:''}
        ${legacy && onLegacy && !pending?'<button type="button" class="ws-link" id="provider-legacy">Rotate existing app secret</button>':''}
        <div id="provider-status" role="status"></div>
        <div class="aws-actions">
          <button type="button" class="btn light small" id="provider-close">${pending?'Finish later':active?'Close':'Cancel'}</button>
          <button type="submit" class="btn purple small" id="provider-prepare">${active?'Review changes':'Continue'}</button>
        </div>
      </form>`);
    const field=name=>$('#provider-form').elements.namedItem(name);
    const read=name=>field(name).value.trim();
    const id=field(key),duplicate=$('#provider-existing');
    id.value=existing?.[key] || '';
    field('name').value=existing?.name || '';
    id.readOnly=field('name').readOnly=!!existing;
    field('vm').checked=!!existing?.vm || (forVm && !pending);
    field('billing').checked=existing ? existing.billing!==false : false;
    if (azure) field('resourceGroups').value=(existing?.resourceGroups || legacyGroups).join('\n');
    else for (const k of ['billingProject','dataset','table']) field(k).value=existing?.[k] || '';
    field('billing').onchange=()=>$('#provider-costs').disabled=$('#provider-costs').hidden=!field('billing').checked;
    field('billing').onchange();
    if ($('#provider-legacy')) $('#provider-legacy').onclick=()=>{
      dialog.close();
      dialog.remove();
      onLegacy(active);
    };
    id.oninput=()=>{
      const match=!existing && links.find(l=>l.kind===kind && l[key]?.toLowerCase()===read(key).toLowerCase());
      duplicate.hidden=!match;
      status(match?'This '+subject+' already has a connection.':'');
      duplicate.onclick=()=>{
        active=match.pending?null:match;
        pending=match.pending?match:match.replacement;
        if (pending) review(); else edit();
      };
    };
    $('#provider-form').onsubmit=e=>{
      e.preventDefault();
      if (busy) return;
      if (!duplicate.hidden) return duplicate.focus();
      const billing=field('billing').checked,vm=field('vm').checked;
      if (!billing && !vm) return status('Select at least one permission.',true);
      const identity=azure?read(key).toLowerCase():read(key), project=/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
      if (!(azure?uid:project).test(identity)) return status('Enter a valid '+subject+' ID.',true);
      const request={action:'prepare',kind,name:read('name') || label+' '+identity,[key]:identity,billing,vm};
      if (existing) request.id=existing.id;
      if (billing && azure) {
        const groups=read('resourceGroups').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
        if (!groups.length || groups.length>20 || groups.some(g=>!/^[a-zA-Z0-9_().-]{1,90}$/.test(g)||g.endsWith('.')))
          return status('Enter 1–20 valid resource group names, one per line.',true);
        if (new Set(groups.map(g=>g.toLowerCase())).size!==groups.length)
          return status('List each resource group only once.',true);
        request.resourceGroups=groups;
      } else if (billing) {
        request.billingProject=read('billingProject') || identity;
        if (!project.test(request.billingProject)) return status('Enter a valid billing export project ID.',true);
        request.dataset=read('dataset');
        request.table=read('table');
      }
      const matches=l=>l?.externalId && billing===l.billing && vm===l.vm && (!billing ||
        (azure?JSON.stringify([...request.resourceGroups].sort())===JSON.stringify([...(l.resourceGroups || [])].sort()):
          ['billingProject','dataset','table'].every(k=>l[k]===request[k])));
      if (matches(pending)) return review();
      if (matches(active)) return status('These permissions are already active.',true);
      submit(request,'Preparing setup…',next=>{
        const prior=pending && providerIdentity(pending);
        pending=next;
        saved=active?{...active,replacement:next}:next;
        review();
        if (prior) status('If you ran the earlier script, retire its unused '+prior+' identity in '+label+'.');
      });
    };
  }
  function review() {
    const expected=azure?'tenantId and clientId':'projectNumber';
    view('Finish '+label+' setup',`
      <div class="aws-summary">
        <strong id="provider-account"></strong>
        <small id="provider-scope"></small>
        <button id="provider-edit" type="button" class="ws-link">Edit permissions</button>
      </div>
      <form id="provider-confirm" autocomplete="off">
        <h3>1. Review and copy the setup script</h3>
        <small>${azure?'An administrator needs permission to create an Entra app, a service principal and custom roles, and to assign the roles.':'An administrator needs permission to enable APIs, create a service account and workload identity pool, and grant roles.'}</small>
        <details id="provider-details">
          <summary>Review Bash script</summary>
          <textarea id="provider-script" rows="7" spellcheck="false" readonly aria-label="Setup script"></textarea>
        </details>
        <button type="button" class="btn light small" id="provider-copy">Copy script</button>
        <h3>2. Run the script in Cloud Shell</h3>
        <small>Sign in to ${label}, ${azure?'select Bash, ':''}paste the script and press Enter. Review any prompts from ${label}.</small>
        <a id="provider-shell" class="btn purple small" target="_blank" rel="noopener noreferrer">Open ${azure?'Azure':'Google'} Cloud Shell ↗</a>
        <h3>3. Paste the final result here</h3>
        <label><small>Use only the JSON line showing ${expected}. Never paste passwords, tokens or keys.</small>
          <textarea id="provider-result" required rows="2" spellcheck="false" maxlength="512" aria-label="Setup result"></textarea>
        </label>
        <div id="provider-status" role="status"></div>
        <div class="aws-actions">
          ${active?'<button type="button" class="ws-link ws-remove" id="provider-discard">Discard changes</button>':''}
          <button type="button" class="btn light small" id="provider-close">Finish later</button>
          <button type="submit" class="btn purple small" id="provider-verify">Verify connection</button>
        </div>
      </form>`);
    $('#provider-account').textContent=pending.name+' · '+pending[key];
    $('#provider-scope').textContent=[
      pending.vm?'Virtual machines':'',
      pending.billing?'Costs for '+(azure?pending.resourceGroups.join(', '):pending.projectId):''
    ].filter(Boolean).join(' · ');
    $('#provider-edit').onclick=edit;
    $('#provider-shell').href=azure?'https://shell.azure.com/':'https://shell.cloud.google.com/?project='+encodeURIComponent(pending.projectId);
    const script=$('#provider-script');
    script.value=pending.setupScript;
    $('#provider-copy').onclick=async e=>{
      const button=e.currentTarget;
      try {
        await navigator.clipboard.writeText(script.value);
        button.textContent='Copied';
      } catch {
        $('#provider-details').open=true;
        script.focus();
        script.select();
        button.textContent='Copy selected text manually';
      }
    };
    if (active) $('#provider-discard').onclick=()=>submit({action:'cancelChange',...target()},'Discarding changes…',original=>{
      const staged=providerIdentity(pending);
      saved=active={vmCount:active.vmCount,...original};
      pending=null;
      edit();
      status('Your existing connection is unchanged. If you ran the script, revoke the unused '+staged+' identity in '+label+'.');
    });
    $('#provider-confirm').onsubmit=e=>{
      e.preventDefault();
      if (busy) return;
      const result=$('#provider-result');
      let json;
      try { json=JSON.parse(result.value); } catch {}
      const valid=json && typeof json==='object' && !Array.isArray(json) &&
        (azure?Object.keys(json).length===2 && [json.tenantId,json.clientId].every(v=>typeof v==='string' && uid.test(v)):
          Object.keys(json).length===1 && (typeof json.projectNumber==='string'||Number.isSafeInteger(json.projectNumber)) && /^[1-9][0-9]{4,19}$/.test(json.projectNumber));
      if (!valid) {
        result.value='';
        return status('Paste only the final JSON line with '+expected+'.',true);
      }
      const ids=azure?{tenantId:json.tenantId,clientId:json.clientId}:{projectNumber:String(json.projectNumber)};
      submit({action:'connect',...target(),...ids},'Checking access. New permissions can take a few minutes…',next=>{
        verified={vmCount:active?.vmCount || 0,...next};
        if (!active) return close();
        view(label+' connection updated',`
          <p>Verification succeeded. Retire the old identity and its unused role grants in ${label}.</p>
          <small>Old identity to retire</small><code id="provider-old"></code>
          <small>New identity to keep</small><code id="provider-new"></code>
          <div class="aws-actions"><button type="button" id="provider-close" class="btn purple small">Done</button></div>`);
        $('#provider-old').textContent=providerIdentity(active) || active.clientId;
        $('#provider-new').textContent=providerIdentity(next);
      });
    };
  }
  if (pending) review(); else edit();
};

// All website data belongs to the signed-in workspace. Only the directory dialog
// asks for user records, and its page data is discarded as soon as it closes.
window.createWebsites = function createWebsites({root,api,icon,refresh}) {
  const $ = sel => root.querySelector(sel);
  const call = (action,body={}) => api('/v1/sites',{action,...body});
  const labels = {aws:'AWS',azure:'Azure',gcp:'Google Cloud'};
  const providers = Object.keys(labels);
  const text = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const date = value => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}) : '—';
  const money = (amount,currency) => {
    if (!Number.isFinite(amount)) return '—';
    const tiny=amount!==0 && Math.abs(amount)<0.01;
    const value = amount.toLocaleString(undefined,tiny ? {maximumSignificantDigits:3} : {minimumFractionDigits:2,maximumFractionDigits:2});
    return value + (currency ? ' ' + text(currency) : '');
  };
  const input = (name,label,value='',options='required maxlength="80"',type='text') => `
    <label>${label}<input name="${name}" type="${type}" autocomplete="off" value="${text(value)}" ${options}></label>`;
  const option = (value,label) => `<option value="${text(value)}">${text(label)}</option>`;
  const message = '<p role="alert" class="ws-error"></p>';
  const close = '<button type="button" class="btn light small" data-close>Close</button>';
  const linkName = id => links.find(l=>l.id===id)?.name || 'Connection unavailable';
  const field = (form,key) => form.elements.namedItem(key);
  const read = (form,key) => field(form,key).value.trim();
  const errorText = err => err.message || 'The request could not be completed. Try again.';
  let sites=[], links=[], month='', clients=[], client=null;
  let stopped=false, generation=0, ready=false, expiryTimer;
  root.innerHTML = `
    <div class="site-toolbar">
      <button class="btn purple small" id="site-add" disabled>${icon('Plus')} Add website</button>
      <button class="btn light small" id="site-connections" disabled>${icon('CloudCog')} Connections</button>
    </div>
    <p id="site-notice" role="status">Loading websites…</p>
    <div id="site-list"></div>
    <dialog id="site-dialog" aria-labelledby="site-title"></dialog>
    <dialog id="site-links" aria-labelledby="site-link-title"></dialog>`;
  const dialog=$('#site-dialog'), setup=$('#site-links'), notice=$('#site-notice'), list=$('#site-list');
  function display(el,title,content) {
    const id=el===setup ? 'site-link-title' : 'site-title';
    el.innerHTML=`<h2 id="${id}" tabindex="-1">${text(title)}</h2>${content}${message}`;
    if (!el.open) el.showModal();
    el.scrollTop=0;
    el.querySelector('h2').focus({preventScroll:true});
  }
  for (const el of [dialog,setup]) {
    el.onclick=event=>{ if (event.target.closest('[data-close]')) el.close(); };
    el.oncancel=event=>{ if (el.hasAttribute('aria-busy')) event.preventDefault(); };
    el.onclose=()=>{
      if (!el.open) el.replaceChildren();
      if (el===setup && dialog.open) syncLinks();
    };
  }

  // Lock each dialog independently. Refreshing the background list cannot
  // reset unsaved form fields or overwrite a more recent response.
  async function run(el,task) {
    if (stopped || el.hasAttribute('aria-busy')) return;
    const buttons=[...el.querySelectorAll('button:enabled')];
    const warning=el.querySelector('.ws-error');
    warning.textContent='';
    el.setAttribute('aria-busy','true');
    buttons.forEach(button=>button.disabled=true);
    try { await task(); }
    catch (e) {
      if (warning.isConnected) warning.textContent=errorText(e);
    } finally {
      el.removeAttribute('aria-busy');
      for (const button of buttons) if (button.isConnected) button.disabled=false;
    }
  }

  async function update(nextClient,allClients) {
    if (client!==nextClient) {
      list.replaceChildren();
      notice.textContent='Loading websites…';
    }
    client=nextClient;
    clients=allClients;
    const ticket=++generation;
    if (!ready) list.replaceChildren();
    try {
      const data=await call('list');
      if (stopped || ticket!==generation) return;
      ({sites,links,month}=data);
      ready=true;
      notice.textContent='';
      $('#site-add').disabled=$('#site-connections').disabled=false;
      render();
    } catch (err) {
      if (stopped || ticket!==generation) return;
      list.replaceChildren();
      notice.textContent='Couldn’t load websites. Select Refresh to try again.';
    }
  }

  function changed() {
    if (stopped) return;
    ++generation;
    render();
    refresh();
  }

  function costScope(cost) {
    if (cost.kind==='aws') return cost.tagKey+' = '+cost.tagValue;
    return cost.kind==='azure' ? cost.resourceGroup : cost.projectId;
  }

  // Age readings in place even when refreshing is paused by another dialog.
  function ageReadings() {
    clearTimeout(expiryTimer);
    const now=Date.now();
    let next=Infinity;
    for (const node of list.querySelectorAll('[data-expires]')) {
      const expires=Number(node.dataset.expires);
      if (expires>now) {
        next=Math.min(next,expires);
      } else {
        if (node.classList.contains('site-status')) {
          node.className='site-status status orange';
          node.textContent='Overdue';
        } else node.hidden=false;
        delete node.dataset.expires;
      }
    }
    if (Number.isFinite(next)) expiryTimer=setTimeout(ageReadings,Math.min(next-now,2147483647));
  }

  function costLine(cost) {
    const reason={
      authorization:'Check billing access.', configuration:'Review the billing scope.',
      collection:'The latest cost check failed.', unavailable:'Billing data is unavailable.'
    };
    const hasCost=Number.isFinite(cost.amount);
    const over=hasCost && Number.isFinite(cost.budget) && cost.amount > cost.budget;
    return `<div class="site-cost">
      <div><strong>${labels[cost.kind]}</strong><small>${text(linkName(cost.linkId))} · ${text(costScope(cost))}</small>
        <small>${cost.at ? 'Checked '+text(date(cost.at)) : 'Awaiting first update'}${cost.estimated?' · Estimate':''}</small></div>
      <div><strong>${hasCost ? money(cost.amount,cost.currency) : '—'}</strong>
        ${Number.isFinite(cost.budget)?`<small>Budget ${money(cost.budget,cost.currency)}</small>`:''}
        ${over?'<span class="status orange">Over budget</span>':''}
        ${hasCost?`<span hidden data-expires="${Date.parse(cost.at)+48*3600000}"><span class="status orange">Stale cost</span></span>`:''}
        ${cost.error?`<small class="site-warning">${text(reason[cost.error] || 'Check the connection.')}${hasCost?' Showing prior cost.':''}</small>`:''}</div>
      <button class="ws-link" data-cost="${text(cost.kind)}">Update cost</button>
    </div>`;
  }

  function render() {
    clearTimeout(expiryTimer);
    const visible=sites.filter(site=>client===null || site.client===client);
    list.replaceChildren();
    const pending=links.some(l=>l.pending || l.replacement);
    $('#site-connections').innerHTML=icon('CloudCog')+' Connections'+(links.length ? ' ('+links.length+')':'');
    notice.textContent=pending ? 'Finish cloud setup in Connections.' : '';
    if (!visible.length) {
      list.innerHTML=`<div class="ws-panel site-empty">
        <span>${icon('Globe',28)}</span><h2>${sites.length ? 'No websites for this client' : 'Monitor your websites'}</h2>
        <p>Start with a public domain. Office &amp; Cloud checks HTTPS every five minutes.</p>
        <div class="site-tip">${icon('CloudCog',21)}<div><strong>One connection, many websites</strong>
          <p>Reuse cloud connections for website costs and virtual machine monitoring. An AWS connection can also provide access to Cognito users.</p></div></div>
      </div>`;
      return;
    }
    for (const site of visible) {
      const card=document.createElement('article');
      const check=site.check, dir=site.directory;
      card.className='site-card ws-panel';
      card.dataset.id=site.id;
      const state=!check?'Pending':check.ok?'Online':'Offline';
      const details=check ? [check.status?'HTTP '+check.status:'No HTTP response',Number.isFinite(check.ms)?check.ms+' ms':'',date(check.at)].filter(Boolean).join(' · ') : 'Awaiting the first check';
      card.innerHTML=`<div class="site-heading">
          <div class="site-name"><strong>${text(site.name)}</strong><span class="site-domain">${text(site.domain)}</span>
            ${site.client?`<small>${text(site.client)}</small>`:''}</div>
          <div class="site-options"><button class="ws-link site-edit">Edit</button><button class="ws-link ws-remove site-remove">Remove</button></div>
        </div>
        <div class="site-reading">
          <div><h3>${icon('Activity',17)} HTTPS <span class="site-status status ${!check?'slate':check.ok?'green':'red'}" ${check?`data-expires="${Date.parse(check.at)+15*60000}"`:''}>${state}</span></h3>
            <small>${text(details)}</small><button class="ws-link site-check">${icon('RefreshCw',15)} Check now</button>
            <small>Checks run every five minutes. You can check manually once a minute.</small></div>
          <div><h3>${icon('UsersRound',17)} Cognito users</h3><small>${dir?text(dir.poolName || dir.poolId):'No user pool selected'}</small>
            <button class="ws-link site-users">${dir?'View users':'Link user pool'} ${icon('ArrowRight',15)}</button></div>
        </div>
        <div class="site-billing">
          <h3>${icon('ChartColumn',17)} Cloud costs <small>${text(month)} · Month to date</small></h3>
          ${site.costs.length?site.costs.map(costLine).join(''):'<button class="ws-link site-add-cost">Link a billing scope</button>'}
          ${site.costs.length?'<small>Costs update daily. You can update each cost manually every five minutes. Provider fees may apply.</small>':''}
        </div>${message}`;
      function sync(action,kind) {
        run(card,async()=>{
          const result=await call(action,{id:site.id,...(kind?{kind}:{})});
          if (stopped) return;
          sites=sites.map(s=>s.id===site.id ? result.site : s);
          changed();
        });
      }
      card.querySelector('.site-check').onclick=()=>sync('check');
      for (const btn of card.querySelectorAll('[data-cost]')) btn.onclick=()=>sync('cost',btn.dataset.cost);
      card.querySelector('.site-edit').onclick=()=>editor(site);
      card.querySelector('.site-users').onclick=()=>dir ? users(site) : editor(site,'directory');
      const link=card.querySelector('.site-add-cost');
      if (link) link.onclick=()=>editor(site,'costs');
      card.querySelector('.site-remove').onclick=()=>confirmRemove(site);
      list.append(card);
    }
    ageReadings();
  }

  function confirmRemove(site) {
    display(dialog,'Remove website?',`
      <p>Remove <strong>${text(site.domain)}</strong> and stop its checks? Shared cloud connections and Cognito users will remain unchanged.</p>
      <div class="site-actions">${close}<button id="site-confirm" class="btn small ws-danger">Remove website</button></div>`);
    $('#site-confirm').onclick=()=>run(dialog,async()=>{
      await call('remove',{id:site.id});
      sites=sites.filter(s=>s.id!==site.id);
      dialog.close();
      changed();
    });
  }

  function users(site) {
    const {poolName,poolId}=site.directory;
    display(dialog,'Cognito users',`
      <p><strong>${text(poolName || poolId)}</strong> · ${text(site.domain)}</p>
      <p>All accounts in this pool are included, even if another website uses the same pool.</p>
      <div class="site-user-filter">
        <label>Show on this page<select id="site-user-filter"><option value="all">All users</option><option value="disabled">Disabled users</option></select></label>
        <span role="status" id="site-user-count"></span>
      </div>
      <ul id="site-user-list"></ul>
      <div class="site-actions">
        <button id="site-users-prev" class="ws-link">Previous</button>
        <button id="site-users-next" class="ws-link">Next</button>
        ${close}
      </div>`);
    const container=$('#site-user-list'), filter=$('#site-user-filter');
    const prev=$('#site-users-prev'), next=$('#site-users-next'), count=$('#site-user-count');
    const cursors=[null];
    let rows=[], page=0;
    function draw() {
      const shown=rows.filter(user=>filter.value==='all' || !user.enabled);
      count.textContent=`Page ${page+1} · ${shown.length} of ${rows.length} shown`;
      container.innerHTML=shown.map(user=>`<li>
        <div><strong>${text(user.email || user.username)}</strong>
          ${user.email && user.username !== user.email ? `<small>${text(user.username)}</small>` : ''}
          <small>${text(user.status)}${user.email ? user.emailVerified?' · Verified email':' · Unverified email':''}</small>
          <small>Created ${text(date(user.createdAt))}</small></div>
        <span class="status ${user.enabled?'green':'slate'}">${user.enabled?'Enabled':'Disabled'}</span>
      </li>`).join('') || '<li>No matching users on this page.</li>';
      prev.disabled=!page;
      next.disabled=!cursors[page+1];
    }
    async function load(target) {
      prev.disabled=next.disabled=filter.disabled=true;
      count.textContent='Loading users…';
      const warning=dialog.querySelector('.ws-error');
      warning.textContent='';
      try {
        const cursor=cursors[target];
        const result=await call('users',{id:site.id,...(cursor?{cursor}:{})});
        if (stopped || !dialog.open || !container.isConnected) return;
        rows=result.users;
        page=target;
        cursors[page+1]=result.cursor;
        filter.disabled=false;
        draw();
        dialog.scrollTop=0;
      } catch (err) {
        if (!container.isConnected || stopped) return;
        draw();
        filter.disabled=false;
        warning.textContent=errorText(err);
      }
    }
    filter.onchange=draw;
    prev.onclick=()=>load(page-1);
    next.onclick=()=>load(page+1);
    load(0);
  }

  const scopeFields={
    aws:[['tagKey','Tag key'],['tagValue','Tag value']],
    azure:[['resourceGroup','Resource group']],
    gcp:[['projectId','Project ID']]
  };
  const scopeHelp={
    aws:'Use an activated AWS cost allocation tag. Only costs matching this account and exact tag are included.',
    azure:'Use a resource group approved for cost monitoring.',
    gcp:'Use the project ID as it appears in your BigQuery billing export.'
  };
  const spec = {
    tagKey:'required maxlength="128"',tagValue:'required maxlength="256"',resourceGroup:'required maxlength="90"',
    projectId:'required maxlength="30"'
  };

  // Rebuild only the connection selectors so a new link can be added mid-form.
  function syncLinks(site) {
    const form=$('#site-form');
    if (!form) return;
    const aws=$('#site-first-aws'), accounts=links.filter(l=>l.kind==='aws');
    const pending=accounts.find(l=>l.pending || l.replacement);
    const existing=pending || accounts[0];
    aws.hidden=!pending && accounts.some(l=>l.cognito || l.billing);
    aws.textContent=pending?'Finish AWS setup':existing?'Manage AWS':'Connect AWS';
    aws.onclick=()=>linkForm('aws',existing);
    for (const key of ['directory',...providers]) {
      const select=field(form,key), directory=key==='directory';
      const active=links.filter(l=>!l.pending && (directory ? l.kind==='aws' && l.cognito : l.kind===key && (l.billing || (l.kind!=='aws' && l.billing===undefined && !l.externalId))));
      const prior=directory ? site?.directory : site?.costs?.find(cost=>cost.kind===key);
      const value=prior?.linkId || select.value;
      select.replaceChildren(new Option(active.length ? 'None' : 'No matching connection',''),
        ...active.map(l=>new Option(l.name,l.id)));
      if (active.some(l=>l.id===value)) select.value=value;
      const group=form.querySelector('[data-fields="'+key+'"]');
      function showScope() {
        group.hidden=group.disabled=!select.value;
        if (!['azure','gcp'].includes(key)) return;
        const l=active.find(l=>l.id===select.value);
        const [[name]]=scopeFields[key],old=field(form,name);
        const allowed=key==='azure'?l?.resourceGroups:l?.projectId?[l.projectId]:null;
        if (!allowed && old.tagName==='INPUT') return;
        const control=document.createElement(allowed?'select':'input');
        control.name=name;
        control.required=true;
        if (allowed) {
          if (allowed.length>1) control.add(new Option('Choose a resource group',''));
          for (const scope of allowed) control.add(new Option(scope,scope));
          const match=allowed.find(x=>x.toLowerCase()===old.value.toLowerCase());
          if (match) control.value=match;
        } else {
          control.maxLength=key==='azure'?90:30;
          control.autocomplete='off';
        }
        old.replaceWith(control);
      }
      showScope();
      select.onchange=()=>{
        showScope();
        if (directory) resetPool(form);
      };
      if (directory && select.value!==value) resetPool(form);
    }
  }

  function resetPool(form) {
    field(form,'pool').replaceChildren(new Option('Choose a pool',''));
    field(form,'manualPool').value='';
    $('#site-pool-note').textContent='';
  }

  function editor(site=null,focus='') {
    const assigned=site?.directory;
    const immutable='required maxlength="80"'+(site?' readonly':'');
    display(dialog,site?'Edit website':'Add website',`
      <form id="site-form">
        ${input('domain','Domain','', 'required maxlength="253" spellcheck="false"'+(site?' readonly':''))}
        <small>${site?'To change the domain, name or client, remove this website and add it again.':'Enter a public hostname without a path. HTTPS checks start when you save.'}</small>
        <div class="site-pair">
          ${input('name','Website name',site?.name,immutable)}
          ${input('client','Client (optional)',site?.client,'maxlength="80" list="site-client-list"'+(site?' readonly':''))}
          <datalist id="site-client-list">${clients.filter(Boolean).map(c=>option(c,c)).join('')}</datalist>
        </div>
        <div class="site-tip"><span>Use the same cloud connections for websites and virtual machines.</span>
          <div class="site-link-actions">
            <button id="site-first-aws" type="button" class="ws-link"></button>
            <button id="site-open-links" type="button" class="ws-link">All connections ${icon('ArrowRight',15)}</button>
          </div></div>
        <details id="site-directory" ${assigned || focus==='directory'?'open':''}>
          <summary>Cognito users (optional)</summary>
          <label>AWS connection<select name="directory"></select></label>
          <fieldset data-fields="directory">
            <div class="site-pair">
              ${input('region','AWS region',assigned?.poolId?.split('_')[0] || 'ca-central-1','maxlength="30"')}
              <button type="button" class="btn light small" id="site-load-pools">Load pools</button>
            </div>
            <small id="site-pool-note" role="status"></small>
            <label>User pool<select name="pool"><option value="">Choose a pool</option></select></label>
            ${input('manualPool','Or enter a user pool ID','','maxlength="128"')}
            <small>Anyone viewing this directory sees users of the entire pool, including accounts for other sites sharing it.</small>
          </fieldset>
        </details>
        <details id="site-costs" ${site?.costs.length || focus==='costs'?'open':''}>
          <summary>Cloud costs (optional)</summary>
          <small>Use a distinct billing scope per website. Monthly budgets use the provider’s billing currency. AWS and BigQuery queries may incur fees.</small>
          ${providers.map(kind=>{
            const cost=site?.costs.find(c=>c.kind===kind);
            return `<label>${labels[kind]} connection<select name="${kind}"></select></label>
              <fieldset data-fields="${kind}">
                <small>${scopeHelp[kind]}</small>
                ${scopeFields[kind].map(([key,label])=>input(key,label,cost?.[key],spec[key])).join('')}
                ${input(kind+'Budget','Monthly budget (optional)',cost?.budget,'min="0.01" step="0.01"','number')}
              </fieldset>`;
          }).join('')}
        </details>
        <div class="site-actions">${close}<button id="site-save" class="btn purple small">${site?'Save changes':'Save website'}</button></div>
      </form>`);
    const form=$('#site-form'), pool=field(form,'pool'), region=field(form,'region'), manual=field(form,'manualPool');
    const domain=field(form,'domain'), name=field(form,'name');
    domain.value=site?.domain || '';
    field(form,'client').value=site?.client ?? client ?? '';
    if (!site) {
      domain.onchange=()=>{
        domain.value=domain.value.trim().replace(/^https:\/\//i,'').replace(/\/$/,'').toLowerCase();
        if (!name.value.trim()) name.value=domain.value.slice(0,80);
      };
    }
    syncLinks(site);
    if (assigned) pool.add(new Option(assigned.poolName || assigned.poolId,assigned.poolId,true,true));
    $('#site-open-links').onclick=connections;
    region.oninput=()=>resetPool(form);
    pool.onchange=()=>{if(pool.value) manual.value='';};
    manual.oninput=()=>{if(manual.value) pool.value='';};
    $('#site-load-pools').onclick=async event=>{
      const button=event.currentTarget, note=$('#site-pool-note');
      const id=read(form,'directory'), where=read(form,'region');
      if (!where) {note.textContent='Enter an AWS region.';return;}
      note.textContent='Loading pools…';
      button.disabled=true;
      try {
        const {pools}=await call('pools',{id,region:where});
        if (!form.isConnected || id!==read(form,'directory') || where!==read(form,'region')) return;
        const prior=pool.value;
        pool.replaceChildren(new Option('Choose a pool',''),...pools.map(p=>new Option(p.name+' · '+p.id,p.id)));
        for (const [index,p] of pools.entries()) pool.options[index+1].dataset.name=p.name;
        if (pools.some(p=>p.id===prior)) pool.value=prior;
        note.textContent=pools.length?'Select the pool used by this website.':'No pools found in this region.';
      } catch (err) {note.textContent=errorText(err);}
      finally {button.disabled=false;}
    };
    form.addEventListener('invalid',e=>{const group=e.target.closest('details');if(group) group.open=true;},true);
    form.onsubmit=event=>{
      event.preventDefault();
      const linkId=read(form,'directory'), poolId=manual.value.trim() || pool.value;
      if (linkId && !poolId) {
        $('#site-directory').open=true;
        $('#site-pool-note').textContent='Select a pool or enter its ID.';
        pool.focus();
        return;
      }
      const directory=linkId ? {linkId,poolId,poolName:pool.selectedOptions[0]?.dataset.name ||
        (poolId===assigned?.poolId ? assigned.poolName : poolId)} : null;
      const costs=providers.filter(kind=>read(form,kind)).map(kind=>{
        const budget=read(form,kind+'Budget');
        const scope=Object.fromEntries(scopeFields[kind].map(([key])=>[key,read(form,key)]));
        return {kind,linkId:read(form,kind),...scope,...(budget?{budget:Number(budget)}:{})};
      });
      const data={...(site ? {id:site.id}:{}),domain:read(form,'domain'),name:read(form,'name'),client:read(form,'client'),directory,costs};
      run(dialog,async()=>{
        const result=await call('save',data);
        sites=[result.site,...sites.filter(s=>s.id!==result.site.id)];
        dialog.close();
        changed();
      });
    };
    if (focus) $('#site-'+focus).scrollIntoView({block:'nearest'});
    else if (!site) domain.focus();
  }

  function connections() {
    display(setup,'Connections',`
      <p>Connect each AWS account, Azure subscription or Google Cloud project once. Choose which permissions to grant for websites and virtual machines.</p>
      <div class="site-provider-buttons">${providers.map(kind=>`
        <button id="site-link-${kind}" data-provider="${kind}" class="btn light small">${icon('Plus',16)} ${labels[kind]}</button>`).join('')}</div>
      <div id="site-link-list"></div><div class="site-actions">${close}</div>`);
    for (const btn of setup.querySelectorAll('[data-provider]')) btn.onclick=()=>linkForm(btn.dataset.provider);
    const host=$('#site-link-list');
    if (!links.length) host.innerHTML='<p>Select a provider to set up your first connection.</p>';
    for (const link of links) {
      const row=document.createElement('article');
      row.className='site-link';
      row.dataset.id=link.id;
      const usage=sites.filter(s=>s.directory?.linkId===link.id || s.costs.some(c=>c.linkId===link.id)).length;
      const vms=link.vmCount || 0;
      const permissions=link.kind==='aws'
        ? [link.billing?'Costs':'',link.cognito?'Cognito':'',link.regions?.length?'EC2':''].filter(Boolean).join(' + ')
        : [link.billing!==false?'Costs':'',link.vm?'Virtual machines':''].filter(Boolean).join(' + ');
      const status=link.pending?'Setup pending':'Connected · '+usage+' '+(usage===1?'website':'websites')+
        (vms?' · '+vms+(link.kind==='aws'?' EC2 ':' VM ')+(vms===1?'monitor':'monitors'):'')+(link.replacement?' · Changes pending':'');
      row.innerHTML=`<div><strong>${text(link.name)}</strong>
        <small>${labels[link.kind]}${' '+text(link.account || link.subscriptionId || link.projectId || 'billing export')} · ${permissions}</small>
        <small>${text(status)}</small></div>
        <button class="ws-link site-link-manage">${link.pending || link.replacement?'Finish setup':'Manage'}</button>
        <button class="ws-link ws-remove site-link-remove" ${usage || vms?'disabled title="Unassign all websites and remove connected VM monitors first"':''}>Remove</button>`;
      row.querySelector('.site-link-manage').onclick=()=>linkForm(link.kind,link);
      row.querySelector('.site-link-remove').onclick=()=>{
        display(setup,'Remove connection?',`
          <p>Disconnect <strong>${text(link.name)}</strong> and delete its saved settings. ${link.kind==='aws'?'Delete the corresponding role stack in the AWS account to retire its trust.':
            link.externalId?'Retire the '+text(providerIdentity(link))+' identity and its grants in '+labels[link.kind]+'.':'Revoke the credential in your provider account as well.'}${link.replacement && link.kind!=='aws'?' If you ran the replacement script, also retire '+text(providerIdentity(link.replacement))+'.':''}</p>
          <div class="site-actions"><button id="site-link-back" class="btn light small">Cancel</button>
            <button id="site-link-confirm" class="btn ws-danger small">Remove connection</button></div>`);
        $('#site-link-back').onclick=connections;
        $('#site-link-confirm').onclick=()=>run(setup,async()=>{
          await call('unlink',{id:link.id});
          links=links.filter(item=>item.id!==link.id);
          if (stopped) return;
          connections();
          changed();
        });
      };
      host.append(row);
    }
  }

  function linkForm(kind,link=null) {
    if (kind==='gcp' && link && !link.projectId) return legacyCredential(kind,link);
    const resume=updated=>{
      if (stopped || !updated) return;
      links=[updated,...links.filter(l=>l.id!==updated.id)];
      if (setup.open) connections();
      else if (dialog.open) syncLinks();
      changed();
    };
    const options={root,api,link,links,onDone:resume,onCancel:resume};
    if (kind==='aws') return window.setupAwsAccount(options);
    const legacyGroups=[...new Set(sites.flatMap(site=>site.costs)
      .filter(c=>c.kind==='azure' && c.linkId===link?.id).map(c=>c.resourceGroup))];
    window.setupProviderAccount({...options,kind,legacyGroups,onLegacy:l=>legacyCredential(kind,l)});
  }

  // Existing credential-based connections remain editable until retired.
  function legacyCredential(kind,link) {
    const fixed='required readonly';
    const uuid=' maxlength="36" pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"';
    const body=kind==='azure' ? `
      <p>Rotate credentials for this existing billing connection. For keyless setup, go back and choose Manage.</p>
      ${input('tenantId','Directory (tenant) ID',link?.tenantId,fixed+uuid)}
      ${input('subscriptionId','Subscription ID',link?.subscriptionId,fixed+uuid)}
      ${input('clientId','Application (client) ID',link?.clientId,'required'+uuid)}
      ${input('secret','New client secret (optional)','','minlength="8" maxlength="512"','password')}
      <small>A new application ID requires a new client secret.</small>` : `
      <p>Enable the BigQuery API and standard Cloud Billing export. Give a dedicated service account <strong>BigQuery Job User</strong> on the billing project and <strong>BigQuery Data Viewer</strong> on the export table.</p>
      <small>Each query is capped at 1 GiB and may incur charges.</small>
      ${input('billingProject','Billing project ID',link?.billingProject,fixed+' maxlength="30"')}
      ${input('dataset','Dataset',link?.dataset,fixed+' pattern="[A-Za-z0-9_]+" maxlength="1024"')}
      ${input('table','Standard export table name only',link?.table,fixed+' pattern="[A-Za-z0-9_]+" maxlength="1024"')}
      <label>Service account JSON key (optional)<input type="file" name="keyFile" accept=".json,application/json"></label>
      <small>Current service account · ${text(link.serviceAccount)}</small>`;
    display(setup,'Manage '+labels[kind],`<form id="site-link-form">
      ${input('name','Connection name',link?.name,fixed+' maxlength="80"')}
      ${body}
      <div class="site-actions">
        <button type="button" id="site-link-back" class="ws-link">Back</button>
        <button id="site-link-save" class="btn purple small">Save and verify</button>
      </div></form>`);
    $('#site-link-back').onclick=connections;
    const form=$('#site-link-form');
    form.onsubmit=event=>{
      event.preventDefault();
      run(setup,async()=>{
        const request={id:link.id};
        if (kind==='azure') {
          for (const key of ['tenantId','subscriptionId','clientId']) request[key]=read(form,key);
          const secret=read(form,'secret');
          field(form,'secret').value='';
          if (secret) request.secret=secret;
          else if (request.clientId.toLowerCase()!==link?.clientId) throw new Error('Enter a secret for this application.');
        } else if (kind==='gcp') {
          for (const key of ['billingProject','dataset','table']) request[key]=read(form,key);
          const file=field(form,'keyFile').files[0];
          field(form,'keyFile').value='';
          if (file) {
            if (file.size>16384) throw new Error('Choose a service account JSON file up to 16 KB.');
            let key;
            try { key=JSON.parse(await file.text()); } catch { throw new Error('Choose a valid JSON file.'); }
            if (key?.type!=='service_account' || typeof key.client_email!=='string' || !key.private_key?.startsWith?.('-----BEGIN PRIVATE KEY-----')) {
              throw new Error('Choose a Google Cloud service account key.');
            }
            request.serviceAccount=key.client_email;
            request.privateKey=key.private_key;
          }
        }
        if (stopped) return;
        const result=await call('connect',request);
        if (stopped) return;
        const updated=result.link;
        links=[updated,...links.filter(l=>l.id!==updated.id)];
        connections();
        changed();
      });
    };
  }

  $('#site-add').onclick=()=>editor();
  $('#site-connections').onclick=connections;
  return {
    update,
    dispose() {
      stopped=true;
      clearTimeout(expiryTimer);
      ++generation;
      root.replaceChildren();
    }
  };
};
