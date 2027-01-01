'use strict';

window.setupCloud=function setupCloud({root,api,refresh,client,monitor,provider,accountsOnly=false}) {
  const names={aws:'AWS',azure:'Azure',gcp:'Google Cloud'};
  if(!Object.hasOwn(names,provider)||root.querySelector('#infra-dialog'))return;
  const aws=provider==='aws',azure=provider==='azure';
  const platform=names[provider];
  const editing=!!monitor;
  const dialog=document.createElement('dialog');
  dialog.id='infra-dialog';
  dialog.setAttribute('aria-labelledby','infra-heading');
  const accountPicker=aws?`
    <section id="infra-aws-fields" class="ia-data" hidden>
      <div id="infra-picker">
        <label>AWS connection<select name="linkId"></select></label>
        <p id="infra-scopes"></p>
        <div class="ia-actions">
          <button type="button" class="ws-link" id="infra-manage">Manage permissions</button>
          <button type="button" class="ws-link" id="infra-new" ${editing?'hidden':''}>Connect another account</button>
          <button type="button" class="ws-link ws-remove" id="infra-unlink" hidden>Remove</button>
        </div>
      </div>
      <div id="infra-disconnect" hidden>
        <strong>Remove this AWS connection?</strong>
        <p id="infra-unlink-name"></p>
        <p>Delete its role stack in AWS to revoke access. Earlier reports keep their recorded readings.</p>
        <div class="ia-actions">
          <button type="button" class="btn light small" id="infra-keep">Cancel</button>
          <button type="button" class="btn small ws-danger" id="infra-confirm">Remove connection</button>
        </div>
      </div>
    </section>`:'';
  const guide=aws?`
    <label id="infra-region">EC2 region<select name="region"></select></label>
    <section class="ia-data" id="infra-trust" hidden>
      <strong>Dedicated EC2 role</strong>
      <p id="infra-aws-summary"></p>
      <ol>
        <li>Download and review the template. It grants only <code>ec2:DescribeInstanceStatus</code> in the selected region to a role protected by a unique external ID.</li>
        <li>In the target account, open <a id="infra-console" target="_blank" rel="noopener noreferrer">AWS CloudFormation</a>. Choose Create stack, upload the template and acknowledge the named IAM role.</li>
        <li>Once the stack is ready, choose Connect account. You can finish later under Manage connection.</li>
      </ol>
      <button type="button" id="infra-download" class="btn light small">Download template</button>
      <small>Role ARN<br><code id="infra-role"></code></small>
      <small>External ID<br><code id="infra-external"></code></small>
    </section>` : azure?`
    <details class="ia-data">
      <summary>Set up read-only Azure access</summary>
      <ol>
        <li>In <a href="https://entra.microsoft.com/" target="_blank" rel="noopener noreferrer">Microsoft Entra</a>, register a dedicated single-tenant application. Copy the directory and application IDs. Create a client secret and copy its value.</li>
        <li>In the <a href="https://portal.azure.com/" target="_blank" rel="noopener noreferrer">Azure portal</a> open the target subscription and copy its ID. Under Access control (IAM), assign the application a custom role on the subscription with only <code>Microsoft.Compute/virtualMachines/read</code> and <code>Microsoft.Compute/virtualMachines/instanceView/read</code>.</li>
        <li>Allow a few minutes for permission changes. Update the secret here before it expires.</li>
      </ol>
    </details>
    <label>Directory (tenant) ID<input required name="tenantId" autocomplete="off" spellcheck="false" maxlength="36"></label>
    <label>Subscription ID<input required name="subscriptionId" autocomplete="off" spellcheck="false" maxlength="36"></label>
    <label>Application (client) ID<input required name="clientId" autocomplete="off" spellcheck="false" maxlength="36"></label>
    <label>Client secret value<input name="secret" type="password" autocomplete="new-password" minlength="8" maxlength="512" ${editing?'placeholder="Leave blank to keep the current secret"':'required'}></label>`:`
    <details class="ia-data">
      <summary>Set up read-only Google Cloud access</summary>
      <ol>
        <li>In <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud</a>, select the target project and enable the Compute Engine API.</li>
        <li>Under IAM &amp; Admin create a dedicated service account. Assign a custom role with only <code>compute.instances.list</code> on this project.</li>
        <li>If your organisation permits service account keys, create a JSON key. Keep the file private. Never use an owner or administrator key.</li>
      </ol>
    </details>
    <label>Project ID<input name="projectId" required autocomplete="off" spellcheck="false" maxlength="30" placeholder="my-project-123"></label>
    <label>Service account JSON key<input name="keyFile" type="file" accept=".json,application/json" ${editing?'':'required'}></label>
    <small id="infra-service"></small>`;
  const description=aws?'EC2 instance states and impaired status checks':azure?'VM power states and reported provisioning or health failures':'Compute Engine VM states, including repairs';
  const title=accountsOnly?'AWS connections':aws?(editing?'Manage EC2 monitor':'Monitor EC2'):(editing?'Manage ':'Connect ')+platform;
  dialog.innerHTML=`
    <h2 id="infra-heading" tabindex="-1">${title}</h2>
    <p>${accountsOnly?'Use one read-only connection per AWS account across websites and EC2 monitors.':'Check '+description+' every 15 minutes. Only aggregate counts appear in your workspace and reports.'}</p>
    <form autocomplete="off">
      ${accountPicker}
      <section id="infra-settings" ${aws?'hidden':''}>
        <div class="ia-grid" ${editing?'hidden':''}>
          <label>Monitor name<input name="titleField" maxlength="80"></label>
          <label>Client (optional)<input name="clientField" maxlength="80" placeholder="Company name"></label>
        </div>
        ${guide}
        <label><input type="checkbox" name="alertOnStopped">Alert when any VM is stopped</label>
        <small>Unhealthy machines and missed checks always raise alerts. Leave this off for machines you intentionally stop.</small>
        <small id="infra-access-note">${aws?'Each monitor checks one region. Removing it leaves your shared AWS connection in place.':'AWS KMS encrypts the saved credential. Removing the monitor deletes its connection. Revoke the credential in the provider account too.'}</small>
      </section>
      <p class="ia-message" role="status" aria-live="polite"></p>
      <div class="ia-bottom">
        <button type="button" class="btn light small" id="infra-close">${accountsOnly?'Close':'Cancel'}</button>
        <button type="button" class="btn light small" id="infra-sync" hidden>Check now</button>
        <button type="submit" class="btn purple small" id="infra-save" ${aws?'hidden':''}>${aws?'Add monitor':'Connect account'}</button>
      </div>
    </form>`;
  root.append(dialog);
  const $=selector=>dialog.querySelector(selector);
  const form=$('form'),fields=form.elements,save=$('#infra-save'),close=$('#infra-close'),sync=$('#infra-sync');
  const warning=$('[role=status]');
  let busy=false,draft=null,details=null;
  fields.clientField.value=client||'';
  fields.titleField.value=monitor?.name||({aws:'',azure:'Azure VMs',gcp:'Google Compute Engine'})[provider];
  if(azure){
    for(const k of ['tenantId','clientId','subscriptionId'])fields[k].pattern='[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}';
  }else if(!aws)fields.projectId.pattern='[a-z][a-z0-9\\-]{4,28}[a-z0-9]';
  function pending(value){
    busy=value;
    for(const field of form.querySelectorAll('button,input,select'))field.disabled=value;
    if(aws&&editing)fields.linkId.disabled=fields.region.disabled=true;
  }
  function message(text,error=false){
    warning.textContent=text;
    warning.classList.toggle('problem',error);
    if(text)warning.scrollIntoView({block:'nearest'});
  }
  function clearSecret(){
    if(fields.secret)fields.secret.value='';
    if(fields.keyFile)fields.keyFile.value='';
  }
  function finish(){
    clearSecret();
    draft=null;details=null;
    dialog.close();
    dialog.remove();
    refresh();
  }
  function populate(data){
    details=data;
    if(!data.connected&&!data.pending){
      $('#infra-settings').hidden=save.hidden=true;
      message('This setup was interrupted. Remove the monitor and start a new connection.',true);
      return;
    }
    fields.alertOnStopped.checked=data.alertOnStopped===true;
    save.textContent=data.connected?'Save and check':'Connect account';
    sync.hidden=!data.connected;
    close.textContent=data.pending?'Finish later':'Close';
    if(aws){
      // Existing dedicated roles keep their original trust and region.
      $('#infra-settings').hidden=save.hidden=false;
      $('#infra-region').hidden=true;
      $('#infra-access-note').textContent='Only this monitor uses its role. After removal, delete the dedicated stack in AWS to revoke access.';
      $('#infra-trust').hidden=false;
      $('#infra-aws-summary').textContent='Account '+data.account+' · '+data.region;
      $('#infra-role').textContent=data.roleArn;
      $('#infra-external').textContent=data.externalId;
      $('#infra-console').href='https://console.aws.amazon.com/cloudformation/home?region='+encodeURIComponent(data.region);
      if(data.connected)$('#infra-trust ol').hidden=true;
      $('#infra-download').onclick=()=>{
        const href=URL.createObjectURL(new Blob([JSON.stringify(data.template,null,2)],{type:'application/json'}));
        const a=document.createElement('a');
        a.href=href;
        a.download='OfficeAndCloud-EC2-'+data.region+'.json';
        document.body.append(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(href),30000);
      };
    } else if(azure){
      for(const k of ['tenantId','subscriptionId','clientId'])fields[k].value=data[k];
      fields.tenantId.readOnly=fields.subscriptionId.readOnly=true;
    } else {
      fields.projectId.value=data.projectId;
      fields.projectId.readOnly=true;
      $('#infra-service').textContent='Current account: '+data.serviceAccount+'. Leave the file empty to keep this key.';
    }
    if(data.pending)message('The monitor is waiting for its AWS role. Finish setup within 45 minutes to avoid an overdue alert.');
  }
  async function discard(){
    if(busy)return;
    if(draft&&!details?.pending){
      pending(true);
      try{await api('/v1/remove',{id:draft.monitor.id});}
      catch{message('Unable to discard this draft. Try again or remove the monitor later.',true);pending(false);return;}
    }
    finish();
  }
  // One connection can be used by several websites and regional monitors.
  // Only create the monitor after AWS approval, on explicit submission.
  const sites=(action,data={})=>api('/v1/sites',{action,...data});
  function awsAccounts(vm) {
    const picker=$('#infra-picker'),remove=$('#infra-disconnect'),manage=$('#infra-manage');
    const newLink=$('#infra-new'),unlink=$('#infra-unlink'),scopes=$('#infra-scopes');
    let links=[],websites=[];
    const current=()=>links.find(link=>link.id===fields.linkId.value);
    const ready=link=>!link?.pending&&link?.regions?.length;
    fields.region.onchange=()=>{fields.titleField.placeholder='AWS EC2 · '+fields.region.value;};
    if(vm){
      fields.alertOnStopped.checked=vm.alertOnStopped;
      save.textContent='Save and check';
      close.textContent='Close';
    }
    function show() {
      const link=current(), canMonitor=!accountsOnly&&ready(link);
      message('');
      picker.hidden=false;
      remove.hidden=true;
      fields.linkId.parentElement.hidden=manage.hidden=!link;
      newLink.textContent=link?'Connect another account':'Connect AWS';
      save.hidden=$('#infra-settings').hidden=!canMonitor;
      sync.hidden=!vm||!canMonitor;
      unlink.hidden=true;
      if(!link){
        scopes.textContent='Connect an AWS account to start monitoring.';
        return;
      }
      const usedBy=websites.filter(s=>s.directory?.linkId===link.id||s.costs.some(c=>c.linkId===link.id)).length;
      const count=link.vmCount||0;
      const options=[link.billing?'Costs':'',link.cognito?'Cognito':'',link.regions?.length?'EC2':''].filter(Boolean);
      const status=link.pending?'Setup pending':link.replacement?'Permission change pending':'Connected';
      scopes.textContent=status+' · '+options.join(', ');
      if(accountsOnly){
        unlink.hidden=!!(usedBy||count);
        scopes.textContent+=' · '+usedBy+' website'+(usedBy===1?'':'s')+' · '+count+' VM monitor'+(count===1?'':'s');
      }else if(!link.pending&&!canMonitor){
        scopes.textContent+=' · Enable EC2 access to monitor virtual machines.';
      }
      manage.textContent=link.pending?'Finish setup':link.replacement?'Resume permission change':
        !accountsOnly&&!canMonitor?'Enable EC2':'Manage permissions';
      if(!canMonitor)return;
      const preferred=vm?.region||fields.region.value||'ca-central-1';
      fields.region.replaceChildren(...link.regions.map(r=>new Option(r,r)));
      if(link.regions.includes(preferred))fields.region.value=preferred;
      fields.region.onchange();
    }
    function wizard(link) {
      window.setupAwsAccount({root,api,links,link,forVm:!accountsOnly,
        onDone:connected=>load(connected.id),onCancel:saved=>load(saved?.id||fields.linkId.value)});
    }
    async function load(id,first=false) {
      if(!dialog.isConnected)return;
      pending(true);
      message('Loading AWS connections…');
      try{
        const result=await sites('list');
        if(!dialog.isConnected)return;
        websites=result.sites;
        links=result.links.filter(l=>l.kind==='aws');
        if(vm&&!links.some(l=>l.id===vm.linkId&&ready(l)&&l.regions.includes(vm.region)))
          throw new Error('This monitor’s AWS connection or region is unavailable.');
        fields.linkId.replaceChildren(...links.map(l=>new Option(l.name+' · '+l.account+(l.pending?' (pending)':''),l.id)));
        const selected=links.find(l=>l.id===(vm?.linkId||id))||links.find(ready)||links[0];
        if(selected)fields.linkId.value=selected.id;
        $('#infra-aws-fields').hidden=false;
        pending(false);
        show();
        if(first&&!selected&&!accountsOnly)wizard();
      }catch(e){
        message(e.message||'Could not load AWS connections. Close and try again.',true);
        busy=false;
        close.disabled=false;
      }
    }
    fields.linkId.onchange=show;
    newLink.onclick=()=>wizard();
    manage.onclick=()=>wizard(current());
    unlink.onclick=()=>{
      const link=current();
      $('#infra-unlink-name').textContent=link.name+' · '+link.account;
      picker.hidden=true;
      remove.hidden=false;
      $('#infra-keep').focus();
    };
    $('#infra-keep').onclick=()=>{show();unlink.focus();};
    $('#infra-confirm').onclick=async()=>{
      pending(true);
      try{
        await sites('unlink',{id:current().id});
        await load();
      }catch(e){pending(false);message(e.message,true);}
    };
    return load(vm?.linkId,true);
  }
  async function initial() {
    pending(true);
    try{
      if(aws){
        const vm=editing?(await sites('vmInfo',{id:monitor.id})).vm:null;
        if(!editing||vm)return await awsAccounts(vm);
      }
      const data=await api('/v1/cloud',{action:'info',id:monitor.id});
      pending(false);populate(data);
    }catch{
      message('Could not load connection settings. Close and try again.',true);
      busy=false;close.disabled=false;
    }
  }
  dialog.oncancel=e=>{e.preventDefault();discard();};
  close.onclick=discard;
  dialog.showModal();
  if(aws||editing)initial();
  sync.onclick=async()=>{
    if(busy)return;
    pending(true);message('Checking virtual machines…');
    try{
      if(aws&&!details)await sites('vmSync',{id:monitor.id});
      else await api('/v1/cloud',{action:'sync',id:monitor.id});
      finish();
    }
    catch(e){pending(false);message(e.message,true);refresh();}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy||save.hidden||save.disabled)return;
    const config={action:'connect',alertOnStopped:fields.alertOnStopped.checked};
    pending(true);
    try{
      if(aws&&!details){
        message('Checking EC2 access and collecting VM status…');
        await sites('vmSave',{id:monitor?.id,linkId:fields.linkId.value,region:fields.region.value,
          name:fields.titleField.value.trim()||fields.titleField.placeholder,
          client:fields.clientField.value.trim(),alertOnStopped:config.alertOnStopped});
        finish();
        return;
      }else if(aws){
        config.account=details.account;
        config.region=details.region;
      }else if(azure){
        for(const k of ['tenantId','subscriptionId','clientId','secret'])config[k]=fields[k].value.trim();
        if(details && config.clientId.toLowerCase()!==details.clientId && !config.secret)throw new Error('Enter the secret for the new application.');
      }else{
        config.projectId=fields.projectId.value.trim();
        const file=fields.keyFile.files[0];
        if(file){
          if(file.size>16384)throw new Error('Choose the service account JSON key, up to 16 KB.');
          let key;
          try{key=JSON.parse(await file.text());}catch{throw new Error('Choose a valid JSON key file.');}
          if(key?.type!=='service_account'||typeof key.private_key!=='string'||!key.private_key.startsWith('-----BEGIN PRIVATE KEY-----')||
             typeof key.client_email!=='string'||!key.client_email.endsWith('.iam.gserviceaccount.com'))
            throw new Error('Choose a Google Cloud service account key. Personal credentials are not supported.');
          config.serviceAccount=key.client_email;
          config.privateKey=key.private_key;
        }
      }
      clearSecret();
      if(!dialog.isConnected)return;
      message('Checking read access and collecting VM status…');
      if(!editing&&!draft){
        draft=await api('/v1/monitors',{kind:provider,intervalMinutes:45,
          name:fields.titleField.value.trim()||platform,client:fields.clientField.value.trim()});
        fields.titleField.readOnly=fields.clientField.readOnly=true;
      }
      const id=monitor?.id||draft.monitor.id;
      await api('/v1/cloud',{...config,id,token:draft?.token});
      finish();
    }catch(e){
      pending(false);message(e.message||'Could not connect. Check the details and try again.',true);
    }finally{
      clearSecret();
      config.privateKey=config.secret='';
    }
  };
};
