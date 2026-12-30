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

    const home = document.createElement('div');
    home.className = 'home-guild';
    home.innerHTML = '<p class="home-guild-indicator" role="status" hidden></p><button type="button" hidden></button>';
    const indicator = home.querySelector('p');
    const save = home.querySelector('button');
    // undefined until a saved session is confirmed, null when signed out.
    let userId = document.documentElement.hasAttribute('data-home-guild-pending') ? undefined : null;
    let homeGuild = null;
    let homeStatus = 'loading';
    let viewedId = null;

    function renderHome() {
      const picker = document.querySelector('.guild-picker');
      if (!picker) return;
      if (!home.isConnected) picker.append(home);
      const failed = Boolean(userId) && homeStatus === 'failed';
      const known = userId === null || (Boolean(userId) && homeStatus === 'ready');
      indicator.hidden = !failed && !(userId && homeGuild);
      indicator.textContent = failed ? 'Home Guild could not be loaded.'
        : userId && homeGuild ? `Home Guild: ${homeGuild.name}` : '';
      save.hidden = !known || !viewedId || Boolean(userId && homeGuild?.id === viewedId);
      save.textContent = userId && homeGuild ? 'Change Home Guild' : 'Set as Home Guild';
    }

    async function loadHomeGuild(id) {
      if (id && id === userId) return;
      userId = id;
      homeGuild = null;
      homeStatus = 'loading';
      renderHome();
      if (id) {
        try {
          const { data, error } = await client.from('home_guild').select('guild_id,guilds(name)').maybeSingle();
          if (error) throw error;
          if (userId !== id) return;
          if (data) {
            const isDefault = data.guild_id === ViewedGuild.defaultGuild.id;
            homeGuild = { id: data.guild_id, name: isDefault ? ViewedGuild.defaultGuild.displayName : data.guilds.name };
          }
          homeStatus = 'ready';
        } catch {
          if (userId !== id) return;
          homeStatus = 'failed';
        }
      }
      window.settleHomeGuild(homeGuild?.id);
      renderHome();
    }

    save.addEventListener('click', async () => {
      if (!userId) {
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        showMessage('Sign in to set your Home Guild.');
        panel.querySelector('button')?.focus();
        return;
      }
      const id = userId;
      const guild = ViewedGuild.getViewedGuild();
      save.disabled = true;
      showMessage('');
      try {
        const { error } = await client.from('home_guild')
          .upsert({ user_id: id, guild_id: guild.id }, { onConflict: 'user_id' });
        if (error) throw error;
        if (userId === id) homeGuild = { id: guild.id, name: guild.displayName };
      } catch {
        showMessage('Could not save your Home Guild. Please try again.');
      } finally {
        save.disabled = false;
        renderHome();
      }
    });

    window.viewedGuildReady.then(available => {
      if (available) viewedId = ViewedGuild.getViewedGuild().id;
      renderHome();
    });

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
              // Keeps the viewed Guild from giving way to the Home Guild on return.
              if (!redirect.searchParams.has('guild')) redirect.searchParams.set('guild', ViewedGuild.getViewedGuild().id);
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
    if (!client) {
      loadHomeGuild(null);
      return;
    }
    client.auth.onAuthStateChange((_event, session) => {
      render(session);
      // Supabase calls made inside this callback can deadlock, so defer them.
      setTimeout(() => loadHomeGuild(session?.user?.id || null));
    });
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
    }).catch(() => {
      showMessage('Sign-in is unavailable. Please try again.');
      loadHomeGuild(null);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
