'use strict';

window.setupCloud=function setupCloud({root,api,refresh,client,monitor,provider}) {
  const names={aws:'AWS',azure:'Azure',gcp:'Google Cloud'};
  if(!Object.hasOwn(names,provider)||root.querySelector('#infra-dialog'))return;
  const aws=provider==='aws',azure=provider==='azure';
  const platform=names[provider];
  const editing=!!monitor;
  const dialog=document.createElement('dialog');
  dialog.id='infra-dialog';
  dialog.setAttribute('aria-labelledby','infra-heading');
  const guide=aws?`
    <div id="infra-aws-fields">
      <p>Prepare a read-only role for one AWS account and region. You’ll create it in your own AWS console. No access keys are required.</p>
      <div class="ia-grid">
        <label>AWS account ID<input name="account" pattern="[0-9]{12}" inputmode="numeric" required maxlength="12" placeholder="12 digits"></label>
        <label>EC2 region<select name="region"></select></label>
      </div>
    </div>
    <section class="ia-data" id="infra-trust" hidden>
      <strong>Read-only EC2 role</strong>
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
  dialog.innerHTML=`
    <h2 id="infra-heading">${editing?'Manage':'Connect'} ${platform}</h2>
    <p>Check ${description} every 15 minutes. Only aggregate counts appear in your workspace and reports.</p>
    <form autocomplete="off">
      <div class="ia-grid" ${editing?'hidden':''}>
        <label>Monitor name<input name="titleField" maxlength="80"></label>
        <label>Client (optional)<input name="clientField" maxlength="80" placeholder="Company name"></label>
      </div>
      <section id="infra-settings">
        ${guide}
        <label><input type="checkbox" name="alertOnStopped">Alert when any VM is stopped</label>
        <small>Unhealthy machines and missed checks always raise alerts. Leave this off for machines you intentionally stop.</small>
        <small>${aws?'Removing the monitor disconnects it. Delete the role stack in AWS to retire its trust.':'AWS KMS encrypts the saved credential. Removing the monitor deletes its connection. Revoke the credential in the provider account too.'}</small>
      </section>
      <p class="ia-message" role="status" aria-live="polite"></p>
      <div class="ia-bottom">
        <button type="button" class="btn light small" id="infra-close">Cancel</button>
        <button type="button" class="btn light small" id="infra-sync" hidden>Check now</button>
        <button type="submit" class="btn purple small" id="infra-save">${aws?'Prepare role':'Connect account'}</button>
      </div>
    </form>`;
  root.append(dialog);
  const $=selector=>dialog.querySelector(selector);
  const form=$('form'),fields=form.elements,save=$('#infra-save'),close=$('#infra-close'),sync=$('#infra-sync');
  const warning=$('[role=status]');
  let busy=false,draft=null,details=null;
  fields.clientField.value=client||'';
  fields.titleField.value=monitor?.name||({aws:'AWS EC2',azure:'Azure VMs',gcp:'Google Compute Engine'})[provider];
  if(aws){
    const regions='us-east-1 us-east-2 us-west-1 us-west-2 af-south-1 ap-east-1 ap-east-2 ap-south-1 ap-south-2 ap-southeast-1 ap-southeast-2 ap-southeast-3 ap-southeast-4 ap-southeast-5 ap-southeast-6 ap-southeast-7 ap-northeast-1 ap-northeast-2 ap-northeast-3 ca-central-1 ca-west-1 eu-central-1 eu-central-2 eu-west-1 eu-west-2 eu-west-3 eu-north-1 eu-south-1 eu-south-2 il-central-1 me-south-1 me-central-1 mx-central-1 sa-east-1';
    for(const region of regions.split(' ').sort()) fields.region.add(new Option(region,region));
    fields.region.value='ca-central-1';
  }else if(azure){
    for(const k of ['tenantId','clientId','subscriptionId'])fields[k].pattern='[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}';
  }else fields.projectId.pattern='[a-z][a-z0-9\\-]{4,28}[a-z0-9]';
  function pending(value){
    busy=value;
    for(const field of form.querySelectorAll('button,input,select'))field.disabled=value;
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
      $('#infra-aws-fields').hidden=true;
      fields.account.value=data.account;
      fields.region.value=data.region;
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
  dialog.oncancel=e=>{e.preventDefault();discard();};
  close.onclick=discard;
  dialog.showModal();
  if(editing){
    pending(true);
    api('/v1/cloud',{action:'info',id:monitor.id}).then(data=>{
      pending(false);populate(data);
    }).catch(()=>{message('Could not load connection settings. Close and try again.',true);busy=false;close.disabled=false;});
  }
  sync.onclick=async()=>{
    if(busy)return;
    pending(true);message('Checking virtual machines…');
    try{await api('/v1/cloud',{action:'sync',id:monitor.id});finish();}
    catch(e){pending(false);message(e.message,true);refresh();}
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(busy)return;
    const config={action:aws&&!details?'prepare':'connect',alertOnStopped:fields.alertOnStopped.checked};
    pending(true);
    try{
      if(aws){
        config.account=fields.account.value;
        config.region=fields.region.value;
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
      message(config.action==='prepare'?'Preparing your role template…':'Checking read access and collecting VM status…');
      if(!editing&&!draft){
        draft=await api('/v1/monitors',{kind:provider,intervalMinutes:45,
          name:fields.titleField.value.trim()||platform,client:fields.clientField.value.trim()});
        fields.titleField.readOnly=fields.clientField.readOnly=true;
      }
      const id=monitor?.id||draft.monitor.id;
      const data=await api('/v1/cloud',{...config,id,token:draft?.token});
      if(data.pending){
        draft.token=null;
        pending(false);populate(data);dialog.scrollTop=0;
      }else finish();
    }catch(e){
      pending(false);message(e.message||'Could not connect. Check the details and try again.',true);
    }finally{
      clearSecret();
      config.privateKey=config.secret='';
    }
  };
};
