'use strict';
(() => {
  const params=new URLSearchParams(location.search);
  history.replaceState(null,'',location.pathname);
  const state=params.get('state');
  if(location.origin!=='https://app.officeandcloud.com' || !/^[a-zA-Z0-9_-]{43}$/.test(state||''))return;
  const channel=new BroadcastChannel('oac-google-'+state);
  channel.onmessage=event=>{
    if(event.data==='received') {
      channel.close();
      window.close();
    }
  };
  channel.postMessage({state,code:params.get('code'),denied:params.has('error')});
})();
