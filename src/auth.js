(function () {
  function initialize() {
    const nav = document.querySelector('#primary-nav') || document.querySelector('.site-header');
    if (!nav) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'auth-menu';
    wrapper.innerHTML = '<button type="button" class="auth-toggle" aria-expanded="false">Sign in</button><div class="auth-panel" hidden></div>';
    nav.append(wrapper);
    const toggle = wrapper.querySelector('.auth-toggle');
    const panel = wrapper.querySelector('.auth-panel');
    const message = document.createElement('p');
    message.className = 'auth-message';
    message.setAttribute('role', 'status');
    message.hidden = true;
    document.querySelector('.site-header').after(message);

    function showMessage(text) {
      message.textContent = text;
      message.hidden = !text;
    }

    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });

    const url = new URL(location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    const failure = hash.has('error') || url.searchParams.has('error');
    if (failure) {
      const source = hash.has('error') ? hash : url.searchParams;
      for (const key of ['error', 'error_code', 'error_description']) source.delete(key);
      if (source === hash) url.hash = hash.toString();
      history.replaceState(history.state, '', url.href);
      showMessage('Sign-in was cancelled or failed. Please try again.');
    }

    let client;
    try {
      client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } catch {
      showMessage('Sign-in is unavailable. Please try again later.');
    }

    function closePanel() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }

    function render(session) {
      toggle.textContent = session ? 'Account' : 'Sign in';
      panel.replaceChildren();
      if (session) {
        const identity = document.createElement('p');
        identity.textContent = session.user?.user_metadata?.full_name || session.user?.user_metadata?.name || session.user?.email || 'Signed in';
        panel.append(identity);
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Sign out';
        button.addEventListener('click', async () => {
          try {
            const { error } = await client.auth.signOut();
            if (error) throw error;
            closePanel();
            showMessage('');
          } catch {
            showMessage('Could not sign out. Please try again.');
          }
        });
        panel.append(button);
        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.textContent = 'Delete account';
        deleteButton.addEventListener('click', async () => {
          if (!window.confirm('Delete your account and Home Guild? This cannot be undone.')) return;
          deleteButton.disabled = true;
          showMessage('');
          try {
            const { error } = await client.rpc('delete_my_account');
            if (error) throw error;
            await client.auth.signOut({ scope: 'local' });
            closePanel();
            showMessage('Your account has been deleted.');
          } catch {
            deleteButton.disabled = false;
            showMessage('Could not delete your account. Please try again.');
          }
        });
        panel.append(deleteButton);
      } else {
        for (const provider of ['google', 'discord']) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = `Continue with ${provider === 'google' ? 'Google' : 'Discord'}`;
          button.addEventListener('click', async () => {
            showMessage('');
            try {
              if (!client) throw new Error('Auth unavailable');
              const redirect = new URL(location.href);
              redirect.hash = '';
              const { error } = await client.auth.signInWithOAuth({
                provider,
                options: { redirectTo: redirect.href }
              });
              if (error) throw error;
            } catch {
              showMessage('Sign-in is unavailable. Please try again.');
            }
          });
          panel.append(button);
        }
      }
    }

    render(null);
    if (!client) return;
    client.auth.onAuthStateChange((_event, session) => render(session));
    client.auth.initialize().then(({ error }) => {
      if (error) {
        const callback = new URL(location.href);
        const fragment = new URLSearchParams(callback.hash.slice(1));
        if (fragment.has('access_token')) {
          for (const key of ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'provider_token', 'provider_refresh_token', 'type']) {
            fragment.delete(key);
          }
          callback.hash = fragment.toString();
          history.replaceState(history.state, '', callback.href);
        }
        showMessage('Sign-in was cancelled or failed. Please try again.');
      }
    }).catch(() => showMessage('Sign-in is unavailable. Please try again.'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
