'use strict';
(() => {
  const app = 'https://app.officeandcloud.com/';
  if (location.origin !== new URL(app).origin) {
    location.replace(app);
    return;
  }
  const provider = 'https://officeandcloud-2d03d6c0.auth.ca-central-1.amazoncognito.com';
  const clientId = '1khjb3rabi8h6p69bgpp6jsa71';
  const endpoint = 'https://7ecsda3z7i.execute-api.ca-central-1.amazonaws.com';
  const connectors = 'https://2a50382bb4.execute-api.ca-central-1.amazonaws.com';
  const infrastructure = 'https://pp374z3ln2.execute-api.ca-central-1.amazonaws.com';
  const sites = 'https://nj2463vlh4.execute-api.ca-central-1.amazonaws.com';
  const page = new URL(location.href);
  history.replaceState(null, '', '/');
  const access = document.getElementById('access');
  const actions = document.getElementById('account-actions');
  const status = document.getElementById('account-status');
  const root = document.getElementById('workspace');
  // The provider popup returns to this same origin. It never joins the
  // workspace session or stores a provider credential in browser storage.
  const isQuickState = state => /^oacq_[A-Za-z0-9_-]{43}$/.test(state || '');
  const callbackState = page.searchParams.get('state');
  if (isQuickState(callbackState)) {
    actions.hidden = true;
    status.textContent = 'Returning to your cloud connection…';
    const reply = new BroadcastChannel(callbackState);
    const close = () => {
      reply.close();
      status.textContent = 'Return to the original tab. You can close this window.';
      window.close();
    };
    reply.onmessage = event => { if (event.data === 'received') close(); };
    reply.postMessage({state:callbackState, code:page.searchParams.has('error') ? null : page.searchParams.get('code')});
    setTimeout(close, 5000);
    return;
  }
  window.quickCloudSignIn = async (requestApi, request, signal) => {
    if (typeof BroadcastChannel !== 'function') throw new Error('Use a browser that supports sign-in popups or choose Advanced.');
    const popup = window.open('about:blank','_blank','popup,width=610,height=760');
    if (!popup) throw new Error('Allow popups for Office & Cloud and try again.');
    let reply, timer, cancel;
    try {
      popup.opener = null;
      popup.document.title = 'Connecting — Office & Cloud';
      popup.document.body.textContent = 'Opening secure sign-in…';
      const {url,state,sessionId} = await requestApi('/v1/sites',{...request,action:'quickStart'});
      signal?.throwIfAborted();
      const destination = new URL(url);
      const origin = request.kind === 'azure' ? 'https://login.microsoftonline.com' : 'https://accounts.google.com';
      if (destination.origin !== origin || !isQuickState(state) || destination.searchParams.get('state') !== state ||
          destination.searchParams.get('redirect_uri') !== app) throw new Error('Invalid provider sign-in link.');
      reply = new BroadcastChannel(state);
      const code = await new Promise((resolve,reject) => {
        cancel = () => reject(new Error('Sign-in cancelled.'));
        signal?.addEventListener('abort',cancel,{once:true});
        timer = setTimeout(() => reject(new Error('Sign-in expired. Please try again.')),600000);
        reply.onmessage = event => {
          if (event.data?.state !== state) return;
          reply.postMessage('received');
          if (event.data.code) resolve(event.data.code);
          else reject(new Error('Sign-in was cancelled or permission was denied. Try again or choose Advanced.'));
        };
        popup.location.replace(destination.href);
      });
      return await requestApi('/v1/sites',{action:'quickFinish',sessionId,state,code});
    } finally {
      if (cancel) signal?.removeEventListener('abort',cancel);
      clearTimeout(timer);
      reply?.close();
      try { popup.close(); } catch {}
    }
  };
  const signInKey = 'officecloud.pending';
  const activeKey = 'officecloud.active';
  let session, refreshing, cleanup, navigating = false;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('officecloud.sessions') : null;

  // Only PKCE state and a boolean marker are kept across navigation.
  // OAuth tokens live in memory. Reloads return through the provider's session.
  function showAccess(message = '', error = false) {
    if (cleanup) cleanup();
    cleanup = null;
    session = null;
    root.hidden = true;
    access.hidden = false;
    actions.hidden = false;
    status.textContent = message;
    status.classList.toggle('error', error);
    document.title = 'Log in — Office & Cloud';
    navigating = false;
  }
  function base64url(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes)))
      .replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
  }
  const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
  async function begin(register = false) {
    if (navigating) return;
    navigating = true;
    actions.hidden = true;
    status.classList.remove('error');
    status.textContent = register ? 'Opening registration…' : 'Opening secure login…';
    try {
      const verifier = random();
      const state = random();
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      sessionStorage.removeItem(activeKey);
      sessionStorage.setItem(signInKey, JSON.stringify({state, verifier, created: Date.now()}));
      const params = new URLSearchParams({
        client_id:clientId, response_type:'code', scope:'openid email', redirect_uri:app,
        code_challenge:base64url(hash), code_challenge_method:'S256', state
      });
      location.assign(provider + (register ? '/signup?' : '/oauth2/authorize?') + params);
    } catch {
      showAccess('Allow site storage in your browser, then try again.', true);
    }
  }
  async function requestTokens(params) {
    const response = await fetch(provider + '/oauth2/token', {
      method:'POST', body:new URLSearchParams({client_id:clientId,...params}), credentials:'omit',
      redirect:'error', cache:'no-store', signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('Sign-in failed');
    const data = await response.json();
    if (!data.access_token || !data.expires_in) throw new Error('Invalid response');
    return {access:data.access_token, refresh:data.refresh_token || params.refresh_token,
      expires:Date.now() + data.expires_in * 1000};
  }
  function expire() {
    sessionStorage.removeItem(activeKey);
    showAccess('Your session ended. Log in to continue.');
  }
  async function refresh() {
    if (!session?.refresh) throw new Error('Session ended.');
    if (!refreshing) {
      const previous = session;
      refreshing = requestTokens({grant_type:'refresh_token',refresh_token:previous.refresh})
        .then(next => {
          if (session !== previous) throw new Error('Session ended.');
          session = next;
        }).catch(error => {
          if (session === previous) expire();
          throw error;
        }).finally(() => { refreshing = null; });
    }
    return refreshing;
  }
  async function api(path, body) {
    if (!session || !/^\/v1\/[a-z]+$/.test(path)) throw new Error('Please log in again.');
    if (session.expires < Date.now()+60000) await refresh();
    const isConnector = path === '/v1/microsoft' || path === '/v1/google';
    const target = path === '/v1/sites' ? sites :
      path === '/v1/cloud' ? infrastructure : isConnector ? connectors : endpoint;
    const response = await fetch(target + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers:{Authorization:'Bearer '+session.access,...(body === undefined ? {} : {'Content-Type':'application/json'})},
      body:JSON.stringify(body), credentials:'omit', cache:'no-store', redirect:'error',
      signal:AbortSignal.timeout(target === endpoint ? 20000 : 30000)
    });
    if (response.status === 401 || response.status === 403) {
      expire();
      throw new Error('Session ended.');
    }
    if (response.status === 429) throw new Error('Too many requests. Wait a moment and try again.');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The request failed. Please try again.');
    return data;
  }
  function clearSession() {
    const old = session;
    sessionStorage.removeItem(activeKey);
    sessionStorage.removeItem(signInKey);
    showAccess('You’re logged out.');
    if (old?.refresh) {
      fetch(provider+'/oauth2/revoke', {
        method:'POST', body:new URLSearchParams({client_id:clientId, token:old.refresh}),
        credentials:'omit', redirect:'error', keepalive:true
      }).catch(() => {});
    }
  }
  function signOut() {
    clearSession();
    channel?.postMessage('logout');
    location.replace(provider+'/logout?'+new URLSearchParams({client_id:clientId,logout_uri:app}));
  }
  if (channel) channel.onmessage = event => { if (event.data === 'logout') clearSession(); };
  async function start() {
    const code = page.searchParams.get('code');
    if (code || page.searchParams.has('error')) {
      const pending = JSON.parse(sessionStorage.getItem(signInKey) || 'null');
      sessionStorage.removeItem(signInKey);
      sessionStorage.removeItem(activeKey);
      if (!code || !pending || pending.state !== page.searchParams.get('state') ||
          Date.now() - pending.created > 30*60000) {
        showAccess('This sign-in link is invalid or expired. Please start again.', true);
        return;
      }
      status.textContent = 'Opening your workspace…';
      const next = await requestTokens({grant_type:'authorization_code', code,
        redirect_uri:app, code_verifier:pending.verifier});
      const profile = await fetch(provider+'/oauth2/userInfo', {
        headers:{Authorization:'Bearer '+next.access},credentials:'omit',
        cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)
      });
      if (!profile.ok) throw new Error('Profile unavailable');
      const user = await profile.json();
      if (!user.sub || !user.email || String(user.email_verified) !== 'true') throw new Error('Verify email');
      session = next;
      sessionStorage.setItem(activeKey,'1');
      document.title = 'Monitoring — Office & Cloud';
      access.hidden = true;
      root.hidden = false;
      cleanup = window.startWorkspace({root, email:user.email, api, signOut, heartbeatUrl:endpoint+'/v1/heartbeat'});
    } else if (page.hash === '#signup') await begin(true);
    else if (sessionStorage.getItem(activeKey)) await begin();
    else showAccess();
  }
  document.getElementById('login').onclick = () => begin();
  document.getElementById('signup').onclick = () => begin(true);
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  window.addEventListener('pagehide', () => {
    if (session) { cleanup?.(); root.hidden = true; session = null; }
  });
  start().catch(() => showAccess('Couldn’t open your workspace. Check your connection and log in again.', true));
})();
