'use strict';
(() => {
  const callback='https://app.officeandcloud.com/google-callback.html';
  const scope='https://www.googleapis.com/auth/admin.reports.usage.readonly';
  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

  // Keep the login tab, PKCE verifier and one-time state in memory. The
  // callback removes query parameters and sends its code over this origin only.
  function authorize(clientId,signal) {
    if (!window.BroadcastChannel || !crypto.subtle) throw new Error('Open the app in a current browser to connect Google.');
    const popup=window.open('about:blank','_blank','popup,width=520,height=720');
    if (!popup)throw new Error('Allow pop-ups for this site and try again.');
    popup.opener=null;
    const state=random(), verifier=random();
    const channel=new BroadcastChannel('oac-google-'+state);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>stop('Google approval expired. Start again.'),300000);
      function stop(message,code) {
        clearTimeout(timer);
        channel.close();
        signal.removeEventListener('abort',cancel);
        try{popup.close();}catch{}
        if(message)reject(new Error(message));
        else resolve({code,verifier});
      }
      function cancel(){stop('Approval cancelled.');}
      signal.addEventListener('abort',cancel,{once:true});
      channel.onmessage=event=>{
        const result=event.data;
        if(result?.state!==state)return;
        channel.postMessage('received');
        if(result.denied||!result.code)return stop('Google access was declined. No credentials were saved.');
        stop('',result.code);
      };
      crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)).then(digest=>{
        if(signal.aborted)return;
        popup.location.replace('https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({
          client_id:clientId,redirect_uri:callback,response_type:'code',scope,
          access_type:'offline',prompt:'consent select_account',state,
          code_challenge:encode(digest),code_challenge_method:'S256'
        }));
      }).catch(()=>stop('Could not open Google approval. Please try again.'));
    });
  }
  window.setupGoogle=function setupGoogle({root,api,refresh,client,monitor}) {
    if(root.querySelector('#google-dialog'))return;
    const dialog=document.createElement('dialog');
    dialog.id='google-dialog';
    dialog.setAttribute('aria-labelledby','google-heading');
    dialog.innerHTML=`
      <h2 id="google-heading">${monitor?'Manage Google Workspace':'Connect Google Workspace'}</h2>
      <p>Check Gmail, Drive, Calendar, Meet and Docs every 15 minutes. <a href="https://www.google.com/appsstatus/dashboard/" target="_blank" rel="noopener noreferrer">Google’s status dashboard</a> reports incidents across the service.</p>
      <form autocomplete="off">
        <div class="google-pair" ${monitor?'hidden':''}>
          <label>Monitor name<input name="titleField" maxlength="80" value="Google Workspace"></label>
          <label>Client (optional)<input name="clientField" maxlength="80" placeholder="Company name"></label>
        </div>
        <fieldset>
          <legend>Monitoring options</legend>
          <label><input type="radio" name="mode" value="status" checked>Service status only
            <small>Get alerts for reported incidents. No Google account required.</small></label>
          <label><input type="radio" name="mode" value="usage">Service status and organisation usage
            <small>Include account counts, recent sign-ins and storage. Requires a Google Workspace administrator.</small></label>
        </fieldset>
        <div id="google-org" hidden>
          <details>
            <summary>Set up read-only access in Google Cloud</summary>
            <ol>
              <li>Use a dedicated project in your organisation in <a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">Google Cloud</a>. Enable the Admin SDK API.</li>
              <li>Configure Google Auth Platform with an internal audience. Request only <code>${scope}</code>.</li>
              <li>Create a Web application OAuth client with this exact authorised redirect URI<br><code>${callback}</code></li>
              <li>Enter the client details below. Approve the request in the pop-up with an administrator who can view usage reports.</li>
            </ol>
          </details>
          <label>OAuth client ID<input name="clientId" maxlength="220" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
          <label>OAuth client secret<input type="password" name="secret" autocomplete="new-password" minlength="8" maxlength="512" placeholder="Secret for this web application"></label>
          <label>Storage limit in GB (optional)<input type="number" name="limit" step="0.001" min="0.001" max="1000000000" placeholder="Alert at 90% of this limit"></label>
          <small>Office &amp; Cloud requests read-only usage reports and stores aggregated figures. AWS KMS encrypts the saved client secret and refresh token. Remove the monitor to delete its connection. You can also revoke access in Google.</small>
        </div>
        <div role="status" aria-live="polite"></div>
        <div class="google-actions">
          <button type="button" id="google-close" class="btn small light">Cancel</button>
          <button type="button" id="google-sync" class="btn small light" hidden>Check now</button>
          <button type="submit" id="google-save" class="btn small purple">Start monitoring</button>
        </div>
      </form>`;
    root.append(dialog);
    const $=s=>dialog.querySelector(s);
    const form=$('form'),fields=form.elements,status=$('[role=status]'),sync=$('#google-sync'),save=$('#google-save');
    fields.clientField.value=client||'';
    let draft=null,busy=false,approval=null,connectedUsage=false;
    function update(){
      const usage=fields.mode.value==='usage';
      fields.clientId.required=fields.secret.required=usage;
      for(const input of $('#google-org').querySelectorAll('input')) input.disabled=!usage;
      $('#google-org').hidden=!usage;
      save.textContent=usage?'Continue with Google':'Start monitoring';
      save.hidden=!!monitor&&!usage;
      sync.hidden=!monitor;
      fields.mode[0].disabled=connectedUsage;
    }
    function pending(value,canCancel=false){
      busy=value;
      form.querySelectorAll('button,input').forEach(e=>e.disabled=value);
      if(canCancel)$('#google-close').disabled=false;
      if(!value)update();
    }
    function message(text,error=false) {
      status.textContent=text;
      status.classList.toggle('google-error',error);
      if(text)status.scrollIntoView({block:'nearest'});
    }
    function finish() {
      fields.secret.value='';
      draft=null;
      dialog.close();
      dialog.remove();
      refresh();
    }
    async function cancel(){
      if(approval){approval.abort();approval=null;}
      else if(busy)return;
      if(draft){
        pending(true);
        try{await api('/v1/remove',{id:draft.monitor.id});}
        catch{message('Could not remove the unfinished monitor. Try again.',true);pending(false);return;}
      }
      finish();
    }
    dialog.oncancel=e=>{e.preventDefault();cancel();};
    $('#google-close').onclick=cancel;
    fields.mode.forEach(r=>r.onchange=()=>{message('');fields.secret.value='';update();});
    dialog.showModal();
    update();
    if(monitor){
      pending(true);
      api('/v1/google',{action:'info',id:monitor.id}).then(data=>{
        if(!data.connected)throw new Error('Connection missing. Remove this monitor and connect again.');
        connectedUsage=data.mode==='usage';
        fields.mode.value=data.mode;
        fields.clientId.value=data.clientId||'';
        fields.limit.value=data.storageTotalMB ? data.storageTotalMB/1000 : '';
        pending(false);
      }).catch(err=>{message(err.message,true);busy=false;$('#google-close').disabled=false;});
    }
    sync.onclick=async()=>{
      if(busy)return;
      pending(true);
      message('Checking Google Workspace…');
      try{await api('/v1/google',{action:'sync',id:monitor.id});finish();}
      catch(err){pending(false);message(err.message,true);refresh();}
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy)return;
      const config={action:'connect',mode:fields.mode.value};
      try{
        if(config.mode==='usage'){
          config.clientId=fields.clientId.value.trim();
          if(!/^[a-z0-9-]{8,180}\.apps\.googleusercontent\.com$/i.test(config.clientId))
            throw new Error('Enter a Google OAuth web client ID.');
          config.secret=fields.secret.value.trim();
          if(fields.limit.value)config.storageTotalMB=Math.round(Number(fields.limit.value)*1000);
          approval=new AbortController();
          pending(true,true);
          message('Approve read-only access in the Google window. If you cancel here, close that window too.');
          Object.assign(config,await authorize(config.clientId,approval.signal));
          approval=null;
          if(!dialog.isConnected)return;
        }
        pending(true);
        message('Checking Google Workspace…');
        if(!monitor&&!draft){
          draft=await api('/v1/monitors',{name:fields.titleField.value.trim()||'Google Workspace',
            client:fields.clientField.value.trim(),intervalMinutes:45,kind:'google'});
          fields.titleField.readOnly=fields.clientField.readOnly=true;
        }
        const id=monitor?.id||draft.monitor.id;
        await api('/v1/google',{...config,id,token:draft?.token});
        finish();
      }catch(err){
        if(dialog.isConnected){pending(false);message(err.message||'Unable to connect. Try again.',true);}
      }finally{
        approval=null;
        fields.secret.value='';
        config.secret=config.verifier=config.code='';
      }
    };
  };
})();
