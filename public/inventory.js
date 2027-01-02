'use strict';

// The page reads one selected scope at a time. The backend resolves the
// owner from the signed-in session and never returns a repository token.
window.createInventory=function createInventory({root,api,icon}){
  const $=s=>root.querySelector(s);
  const names={github:'GitHub',gitlab:'GitLab',aws:'AWS',azure:'Azure',gcp:'Google Cloud'};
  const services={ec2:'EC2 instances',cloudformation:'CloudFormation stacks',lambda:'Lambda functions',rds:'RDS instances',dynamodb:'DynamoDB tables'};
  const code=k=>k==='github'||k==='gitlab';
  const ready=l=>!l.pending&&(code(l.kind)||!!l.inventoryRegions?.length||!!l.inventory);
  // A directory-only Entra grant and a legacy export table have no cloud
  // subscription or project to inventory. They remain available in Websites.
  const scoped=l=>!(l.kind==='azure'&&l.customerDirectory&&!l.vm&&!l.billing&&!l.inventory)
    && !(l.kind==='gcp'&&!l.projectId);
  const call=(action,fields={})=>api('/v1/sites',{action,...fields});
  const when=v=>new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  const text=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const opt=(id,name)=>`<option value="${text(id)}">${text(name)}</option>`;
  const symbols={github:'Files',gitlab:'Files',aws:'Server',azure:'Cloud',gcp:'Layers3'};
  const scopes={github:'Repositories and Actions',gitlab:'Projects and pipelines',aws:'Five regional services',azure:'Subscription resources',gcp:'Project assets'};
  let links=[],sources=[],quick={},legacyCosts=[],kind='',selected,stopped=false,ticket=0,request=0;
  let rows=[],pages=[],next=null,firstPage,query='',at='',mode='home',errors={};
  root.innerHTML=`<div id="inv-body"></div><dialog id="inv-dialog" aria-labelledby="inv-title"></dialog>`;
  const body=$('#inv-body'),dialog=$('#inv-dialog');
  const active=seq=>!stopped&&ticket===seq&&root.isConnected;
  const current=()=>[...sources,...links].filter(l=>l.kind===kind);
  const label=l=>code(l.kind)?'@'+l.account:l.account||l.subscriptionId||l.projectId;
  const loading=message=>`<p role="status" class="ws-blank">${message}</p>`;
  const action=(act,title,primary=false)=>`<button class="btn small ${primary?'purple':'light'}" data-inv="${act}">${title}</button>`;
  const homeButton=()=>`<button class="ws-link" data-inv="home">${icon('ArrowLeft',15)} All connections</button>`;
  function focusTitle(){body.querySelector('h2')?.focus({preventScroll:true});}
  function prompt(title,content){
    dialog.innerHTML=`<h2 id="inv-title" tabindex="-1">${text(title)}</h2>${content}`;
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    $('#inv-title').focus({preventScroll:true});
  }
  function close(){
    ++request;
    dialog.close();
    dialog.replaceChildren();
  }
  dialog.oncancel=e=>{e.preventDefault();if(!dialog.querySelector('button:disabled'))close();};
  function editSource(link,remove=false){
    const git=kind==='github',provider=names[kind];
    const target=git?'https://github.com/settings/personal-access-tokens/new':'https://gitlab.com/-/user_settings/personal_access_tokens';
    const how=git?'Choose a resource owner and select the repositories to include. Set Contents and Actions to Read-only. Keep Metadata read access. Organisation approval may be required.':
      'Create a personal access token with read_api only. This grants read access across projects available to your account. The list shows projects you are a member of.';
    prompt(remove?'Disconnect '+provider+'?':(link?'Replace ':'Connect ')+provider+(link?' token':''),
      `<form autocomplete="off">
      ${remove?`<p>Remove <strong>${text(link.name)}</strong> and its saved token from Office &amp; Cloud. Your repositories stay on ${provider}. Revoke the token in ${provider} as well.</p>`:
      `<p>${how}</p>
      <a href="${target}" target="_blank" rel="noopener noreferrer" class="ws-link">Create a ${git?'fine-grained':'GitLab'} token ${icon('ArrowUpRight',15)}</a>
      <label>Connection name <span>(optional)</span><input name="label" maxlength="80" value="${text(link?.name)}" placeholder="e.g. Engineering"></label>
      <label>${git?'Fine-grained personal access token':'Personal access token'}
        <input required type="password" autocomplete="new-password" name="credential" spellcheck="false" maxlength="512" placeholder="${git?'github_pat_':'glpat-'}…"></label>
      <p>Office &amp; Cloud encrypts the token and uses it for read-only checks. ${link?'Use the same account. Revoke the old token once this replacement is verified.':'Never share a token by chat or email.'}</p>`}
      <p role="alert" class="ws-error"></p><div class="inv-actions">${action('close','Cancel')}
      <button class="btn small ${remove?'light ws-remove':'purple'}" type="submit">${remove?'Disconnect':link?'Verify and replace':'Verify and connect'}</button></div>
      </form>`);
    const form=dialog.querySelector('form');
    form.querySelector('[data-inv]').type='button';
    form.onsubmit=async e=>{
      e.preventDefault();
      const confirm=form.querySelector('[type=submit]');
      if(confirm.disabled)return;
      const msg=form.querySelector('[role=alert]'),btn=confirm.textContent;
      msg.textContent='';
      const fields=remove?{id:link.id}:{id:link?.id,kind,name:form.elements.label.value.trim(),token:form.elements.credential.value.trim()};
      if(!remove)form.elements.credential.value='';
      confirm.textContent=remove?'Disconnecting…':'Verifying…';
      for(const el of form.elements)el.disabled=true;
      try{
        const data=await call(remove?'sourceRemove':'sourceSave',fields);
        if(stopped)return;
        close();
        await load(kind,data.source?.id);
      }catch(e){
        if(!form.isConnected)return;
        for(const el of form.elements)el.disabled=false;
        confirm.textContent=btn;
        msg.textContent=e.message;
        form.elements.credential?.focus();
      }
    };
  }
  function setup(link){
    if(code(kind))return editSource(link);
    const legacyGroups=[...new Set(legacyCosts.filter(c=>c.linkId===link?.id).map(c=>c.resourceGroup))];
    const opts={root,api,kind,link,links,quick,legacyGroups,forInventory:true,onDone:l=>load(kind,l.id),onCancel:s=>{if(s)load(kind);}};
    if(kind==='aws')window.setupAwsAccount(opts);
    else window.setupProviderAccount(opts);
  }
  async function load(provider='',openId){
    if(stopped)return;
    const seq=++ticket;
    mode='loading';kind=provider;selected=null;rows=[];pages=[];errors={};
    body.innerHTML=loading('Checking connections…');
    const [git,cloud]=await Promise.allSettled([call('sources'),call('list')]);
    if(!active(seq))return;
    sources=git.value?.sources||[];links=(cloud.value?.links||[]).filter(scoped);quick=cloud.value?.quick||{};
    legacyCosts=(cloud.value?.sites||[]).flatMap(s=>s.costs||[]).filter(c=>c.kind==='azure');
    if(git.status==='rejected')errors.git=git.reason.message;
    if(cloud.status==='rejected')errors.cloud=cloud.reason.message;
    if(!kind||errors[code(kind)?'git':'cloud'])return home();
    const target=current().find(l=>l.id===openId&&ready(l));
    if(target)return browse(target);
    connections();
  }
  function home(){
    ++ticket;
    mode='home';kind='';selected=null;rows=[];pages=[];
    const group=(title,types,error)=>`<section class="ws-panel">
      <div class="ws-tools"><h2 tabindex="-1">${title}</h2></div>
      ${error?`<p class="ws-error" role="alert">${text(error)}</p>`:types.map(k=>{
        const available=[...links,...sources].filter(l=>l.kind===k);
        const n=available.filter(ready).length;
        return `<div class="inv-row">
        <span class="inv-glyph">${icon(symbols[k],21)}</span>
        <div class="inv-name"><strong>${names[k]}</strong><small>${scopes[k]}</small></div>
        <div class="inv-count">${n?n+' connected':available.length?'Enable inventory':'No connection'}</div>
        ${action('provider-'+k,available.length?'Open '+names[k]:'Connect '+names[k],!available.length)}
        </div>`;
      }).join('')}
    </section>`;
    body.innerHTML=`<div class="inv-top"><p>Browse cloud resources and check the latest code and pipeline activity. Readings are fetched when you open a connection.</p>
      <button class="ws-link" data-inv="reload">${icon('RefreshCw',15)} Refresh</button></div>
      ${group('Source control',['github','gitlab'],errors.git)}
      ${group('Cloud resources',['aws','azure','gcp'],errors.cloud)}
      <p class="inv-note">Inventory has its own permissions. Your VM monitors, costs and customer directories keep their current access.</p>`;
  }
  function connections(){
    ++ticket;
    mode='connections';selected=null;rows=[];pages=[];
    body.innerHTML=`${homeButton()}<section class="ws-panel">
      <div class="ws-tools"><h2 tabindex="-1">${names[kind]} connections</h2>${action('add',icon('Plus',16)+' Connect '+names[kind],true)}</div>
      ${current().map((l,i)=>`<div class="inv-row">
        <div class="inv-name"><strong dir="auto">${text(l.name)}</strong><small>${text(label(l))} · ${l.pending?'Setup pending':l.replacement?'Permission change pending':ready(l)?'Connected':'Inventory off'}</small></div>
        <div class="inv-actions">
        ${ready(l)?action('browse-'+i,code(kind)?'Repositories':'Resources',true):''}
        ${action('manage-'+i,code(kind)?'Replace token':l.pending||l.replacement?'Finish setup':ready(l)?'Manage access':'Enable inventory')}
        ${code(kind)?`<button class="ws-link ws-remove" data-inv="remove-${i}">Disconnect</button>`:''}</div></div>`).join('')||'<p class="ws-blank">Connect an account to get started.</p>'}
      </section>${code(kind)?'':'<p class="inv-note">Cloud connections are shared with Websites and Cloud accounts. Remove unused connections from Cloud accounts.</p>'}`;
    focusTitle();
  }
  function browse(link){
    mode='browse';selected=link;query='';
    const git=code(kind);
    body.innerHTML=`<button class="ws-link" data-inv="connections">${icon('ArrowLeft',15)} ${names[kind]} connections</button>
    <section class="ws-panel">
    <div class="ws-tools"><div class="inv-name"><h2 tabindex="-1" dir="auto">${text(link.name)}</h2><small>${names[kind]} · ${text(label(link))}</small></div>
    <button class="ws-link" data-inv="refresh">${icon('RefreshCw',15)} Refresh</button></div>
    <div class="inv-controls">
    ${kind==='aws'?`<label>Region<select id="inv-region">${link.inventoryRegions.map(r=>opt(r,r)).join('')}</select></label>
      <label>Service<select id="inv-service">${Object.entries(services).map(([k,s])=>opt(k,s)).join('')}</select></label>`:''}
    <label>Filter this page<input type="search" id="inv-query" placeholder="${git?'Repository or branch':'Name, ID, type or location'}" maxlength="180"></label>
    </div><div id="inv-result" aria-live="polite"></div></section>
    <p class="inv-note">${git?(kind==='github'?'Only repositories available to this token are listed.':'Only projects where this account is a member are listed.')+' Inspect a repository for file indicators and the latest default-branch run.':
      'Results cover the selected scope, supported resource types and current permissions. Missing resources may be out of scope.'}</p>`;
    focusTitle();
    $('#inv-query').oninput=e=>{query=e.target.value.trim().toLowerCase();showRows();};
    for(const el of root.querySelectorAll('select'))el.onchange=()=>{query='';$('#inv-query').value='';readPage();};
    readPage();
  }
  function showRows(){
    const git=code(kind);
    const filtered=rows.map((r,i)=>({r,i})).filter(({r})=>!query||Object.values(r).join(' ').toLowerCase().includes(query));
    $('#inv-result').innerHTML=`<div class="inv-summary">${filtered.length} of ${rows.length} on this page · Checked ${text(at)}</div>
      ${filtered.map(({r,i})=>git?`<div class="inv-row">
        <div class="inv-name"><strong dir="auto">${text(r.path)}</strong><small>${r.private?'Restricted':'Public'} · ${text(r.branch||'No default branch')} · Updated ${text(when(r.updatedAt))}</small></div>
        <button data-inv="detail-${i}" class="ws-link">Inspect ${icon('ChevronRight',16)}</button></div>`:
        `<div class="inv-row"><div class="inv-name"><strong dir="auto">${text(r.name)}</strong>
        <small>${text(r.type)} · ${text(r.location||'Location unavailable')}</small>
        <details><summary>Resource ID</summary><code dir="ltr">${text(r.id)}</code></details></div>
        ${r.status?`<span class="inv-badge">${text(r.status)}</span>`:''}</div>`).join('')||
        '<p class="ws-blank">'+(query?'No matches on this page.':next?'No active results on this page.':'No visible results in this scope.')+'</p>'}
      <div class="inv-pages">${pages.length?action('prev','Previous'):''}<span>Page ${pages.length+1}</span>${next?action('next','Next'):''}</div>`;
  }
  async function readPage(dir='first'){
    const seq=++ticket,git=code(kind),input=$('#inv-query');
    const position=dir==='next'?next:dir==='prev'?pages.at(-1):undefined;
    const params=git?{page:position??1}:{cursor:position,...(kind==='aws'?{region:$('#inv-region').value,service:$('#inv-service').value}:{})};
    input.disabled=true;
    $('#inv-result').innerHTML=loading('Reading '+names[kind]+'…');
    try{
      const result=await call(git?'repositories':'inventory',{id:selected.id,...params});
      if(!active(seq))return;
      if(dir==='next')pages.push(firstPage);
      else if(dir==='prev')pages.pop();
      else pages=[];
      firstPage=position;
      rows=git?result.repos:result.items;
      next=git?result.nextPage:result.next;
      at=when(result.at||Date.now());
      input.disabled=false;
      showRows();
      if(dir!=='first')input.scrollIntoView({block:'nearest'});
    }catch(e){
      if(!active(seq))return;
      $('#inv-result').innerHTML=`<div class="inv-failure"><p class="ws-error" role="alert">${text(e.message)}</p>${action('refresh','Retry from first page')}</div>`;
    }
  }
  async function detail(repo){
    const seq=++request;
    const done=`<div class="inv-actions">${action('close','Close')}</div>`;
    prompt(repo.path,loading('Reading repository metadata…')+done);
    try{
      const result=await call('repository',{id:selected.id,repoId:repo.id});
      if(stopped||request!==seq)return;
      const {repo:r,commit,run,signals,warnings}=result;
      const origin=kind==='github'?'https://github.com/':'https://gitlab.com/';
      const path=r.path.split('/').map(encodeURIComponent).join('/');
      const detail=(label,value)=>`<div><dt>${label}</dt><dd>${text(value)}</dd></div>`;
      prompt(r.path,`<a class="ws-link" href="${origin+text(path)}" rel="noopener noreferrer" target="_blank">Open in ${names[kind]} ${icon('ArrowUpRight',15)}</a>
      <dl>${detail('Default branch',r.branch||'Unavailable')}
      ${detail('Latest commit',commit?commit.sha.slice(0,12)+' · '+when(commit.at):'Unavailable')}
      ${detail(kind==='github'?'Latest Actions run':'Latest pipeline',run?[run.status,run.sha?.slice(0,12),when(run.at)].filter(Boolean).join(' · '):'Unavailable')}</dl>
      <h3>File indicators</h3><div class="inv-signals">${signals.map(s=>`<span class="inv-badge">${text(s)}</span>`).join('')||'No confirmed indicators'}</div>
      <p>File names suggest tools. They do not prove that a resource was deployed or is managed by a particular tool.</p>
      ${warnings.map(s=>`<p class="inv-warning">${text(s)}</p>`).join('')}${done}`);
    }catch(e){if(!stopped&&request===seq)prompt(repo.path,`<p role="alert" class="ws-error">${text(e.message)}</p>${done}`);}
  }
  function click(event){
    const b=event.target.closest('[data-inv]');
    if(!b||stopped)return;
    const [act,n]=b.dataset.inv.split('-');
    if(act==='close')return close();
    if(act==='reload')return load();
    if(act==='home')return home();
    if(act==='provider'){
      kind=n;
      connections();
      if(!current().length)setup();
      return;
    }
    if(act==='connections')return connections();
    if(act==='add')return setup();
    if(act==='browse')return browse(current()[n]);
    if(act==='manage')return setup(current()[n]);
    if(act==='remove')return editSource(current()[n],true);
    if(mode!=='browse')return;
    if(act==='detail')return detail(rows[n]);
    if(act==='refresh')return readPage();
    if(act==='prev'||act==='next')return readPage(act);
  }
  root.addEventListener('click',click);
  load();
  return {dispose(){stopped=true;++ticket;++request;root.removeEventListener('click',click);root.replaceChildren();}};
};
