(function () {
  function initialize() {
    const header = document.querySelector('.site-header');
    const bar = header?.querySelector('.site-header-bar');
    if (!bar) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'auth-menu';
    wrapper.innerHTML = '<button type="button" class="auth-toggle" aria-label="Open user menu" aria-expanded="false" aria-controls="user-menu"></button><div id="user-menu" class="auth-panel" hidden></div>';
    bar.append(wrapper);
    const toggle = wrapper.querySelector('.auth-toggle');
    const panel = wrapper.querySelector('.auth-panel');
    const message = document.createElement('p');
    message.className = 'auth-message';
    message.setAttribute('role', 'status');
    message.hidden = true;
    header.after(message);

    const dialog = document.createElement('dialog');
    dialog.className = 'app-dialog auth-dialog';
    dialog.setAttribute('aria-labelledby', 'auth-dialog-title');
    document.body.append(dialog);
    dialog.addEventListener('close', () => toggle.focus());
    const pendingKey = 'tacticus-pending-home-guild';
    const url = new URL(location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    const failure = hash.has('error') || url.searchParams.has('error');
    const callback = hash.has('access_token') || url.searchParams.has('code');
    let pendingCallback = callback && !failure;
    let pendingGuild = null;
    let session = null;
    let userId = document.documentElement.hasAttribute('data-home-guild-pending') ? undefined : null;
    let homeGuild = null;
    let homeStatus = 'loading';
    let viewedId = null;
    let saving = false;
    let messageTimeout;
    let client;

    function showMessage(text, { temporary = false } = {}) {
      clearTimeout(messageTimeout);
      message.textContent = text;
      message.hidden = !text;
      if (text && temporary) messageTimeout = setTimeout(() => { message.hidden = true; }, 5000);
    }

    function clearPending() {
      try {
        sessionStorage.removeItem(pendingKey);
      } catch {
        showMessage('Could not clear the pending Home Guild request.');
      }
    }

    if (failure) {
      clearPending();
      const source = hash.has('error') ? hash : url.searchParams;
      for (const key of ['error', 'error_code', 'error_description']) source.delete(key);
      if (source === hash) url.hash = hash.toString();
      history.replaceState(history.state, '', url.href);
      showMessage('Sign-in was cancelled or failed. Please try again.');
    } else if (pendingCallback) {
      try {
        pendingGuild = sessionStorage.getItem(pendingKey);
        sessionStorage.removeItem(pendingKey);
      } catch {
        pendingCallback = false;
        showMessage('Could not restore the pending Home Guild request. Please try again.');
      }
    } else {
      clearPending();
    }

    try {
      client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } catch {
      showMessage('Sign-in is unavailable. Please try again later.');
    }

    function closeMenu() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }

    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    document.addEventListener('click', event => {
      if (!wrapper.contains(event.target)) closeMenu();
    });
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) {
        closeMenu();
        toggle.focus();
      }
    });

    function button(label, action, className) {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = label;
      if (className) element.className = className;
      element.addEventListener('click', action);
      return element;
    }

    function openDialog(title, description) {
      closeMenu();
      dialog.replaceChildren();
      const heading = document.createElement('div');
      heading.className = 'dialog-heading';
      const text = document.createElement('div');
      const h2 = document.createElement('h2');
      h2.id = 'auth-dialog-title';
      h2.textContent = title;
      const p = document.createElement('p');
      p.textContent = description;
      text.append(h2, p);
      const close = button('×', () => dialog.close(), 'dialog-close');
      close.setAttribute('aria-label', 'Close dialog');
      heading.append(text, close);
      dialog.append(heading);
      if (!dialog.open) dialog.showModal();
      else close.focus();
    }

    function dialogError(text) {
      let error = dialog.querySelector('.dialog-error');
      if (!error) {
        error = document.createElement('p');
        error.className = 'dialog-error';
        error.setAttribute('role', 'alert');
        dialog.append(error);
      }
      error.textContent = text;
    }

    function openSignIn(saveGuild = false) {
      openDialog('Sign in', saveGuild
        ? 'Sign in to save this guild as your Home Guild.'
        : 'Sign in to save a Home Guild across visits.');
      for (const provider of ['google', 'discord']) {
        const label = provider === 'google' ? 'Google' : 'Discord';
        const providerButton = button(`Continue with ${label}`, async () => {
          try {
            if (!client) throw new Error('Auth unavailable');
            if (saveGuild) {
              const guild = ViewedGuild.getViewedGuild();
              if (!guild?.id) throw new Error('Guild unavailable');
              sessionStorage.setItem(pendingKey, guild.id);
            } else {
              sessionStorage.removeItem(pendingKey);
            }
            const redirect = new URL(location.href);
            redirect.hash = '';
            if (!redirect.searchParams.has('guild')) redirect.searchParams.set('guild', ViewedGuild.getViewedGuild().id);
            const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: redirect.href } });
            if (error) throw error;
          } catch {
            clearPending();
            dialogError('Sign-in is unavailable. Please try again.');
          }
        }, `provider-button provider-${provider}`);
        const icon = document.createElement('span');
        icon.className = 'provider-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = provider === 'google'
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285f4" d="M22.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.9a5 5 0 0 1-2.2 3.2v2.5h3.5c2-1.9 3.4-4.5 3.4-7.5Z"/><path fill="#34a853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.5c-1 .6-2.2 1-3.8 1-2.9 0-5.3-2-6.2-4.5H2.2v2.6A11 11 0 0 0 12 23Z"/><path fill="#fbbc05" d="M5.8 14.3a6.6 6.6 0 0 1 0-4.6V7.1H2.2a11 11 0 0 0 0 9.8l3.6-2.6Z"/><path fill="#ea4335" d="M12 5.2c1.7 0 3.1.6 4.3 1.7l3.2-3.2A10.7 10.7 0 0 0 12 1a11 11 0 0 0-9.8 6.1l3.6 2.6c.9-2.6 3.3-4.5 6.2-4.5Z"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.7 5.2a18 18 0 0 0-4.4-1.4l-.6 1.2a16 16 0 0 0-5.4 0l-.6-1.2a18 18 0 0 0-4.4 1.4C1.5 9.3.8 13.3 1.2 17.3a18 18 0 0 0 5.4 2.8l1.2-2a11 11 0 0 1-1.9-.9l.5-.4c3.6 1.7 7.6 1.7 11.2 0l.5.4-1.9 1 1.2 1.9a18 18 0 0 0 5.4-2.8c.5-4.6-.8-8.6-3.1-12.1ZM8.7 14.9c-1 0-1.8-1-1.8-2.1s.8-2.1 1.8-2.1 1.8 1 1.8 2.1-.8 2.1-1.8 2.1Zm6.6 0c-1 0-1.8-1-1.8-2.1s.8-2.1 1.8-2.1 1.8 1 1.8 2.1-.8 2.1-1.8 2.1Z"/></svg>';
        providerButton.prepend(icon);
        dialog.append(providerButton);
      }
    }

    async function saveHomeGuild(guild) {
      if (!guild?.id || !userId || saving) return;
      const id = userId;
      saving = true;
      render();
      showMessage('');
      try {
        const { error } = await client.from('home_guild')
          .upsert({ user_id: id, guild_id: guild.id }, { onConflict: 'user_id' });
        if (error) throw error;
        if (userId === id) {
          homeGuild = { id: guild.id, name: guild.displayName };
          window.guildPicker.setHomeGuild(homeGuild.id);
          showMessage(`Home Guild set to ${homeGuild.name}.`, { temporary: true });
        }
      } catch {
        showMessage('Could not save your Home Guild. Please try again.');
      } finally {
        saving = false;
        render();
      }
    }

    async function loadHomeGuild(id) {
      if (id && id === userId) return;
      userId = id;
      homeGuild = null;
      homeStatus = 'loading';
      render();
      if (id) {
        try {
          const { data, error } = await client.from('home_guild').select('guild_id,guilds(name)').maybeSingle();
          if (error) throw error;
          if (userId !== id) return;
          if (data) {
            const isDefault = ViewedGuild.isDefaultGuild(data.guild_id);
            homeGuild = { id: data.guild_id, name: isDefault ? ViewedGuild.defaultGuild.displayName : data.guilds.name };
          }
          homeStatus = 'ready';
        } catch {
          if (userId !== id) return;
          homeStatus = 'failed';
        }
      }
      window.settleHomeGuild(homeGuild?.id);
      window.guildPicker.setHomeGuild(homeGuild?.id || null);
      render();
      if (id && pendingCallback && pendingGuild) {
        pendingCallback = false;
        const available = await window.viewedGuildReady;
        const guild = ViewedGuild.getViewedGuild();
        if (available && guild.id === pendingGuild && userId === id && homeStatus === 'ready') {
          await saveHomeGuild(guild);
        } else {
          showMessage('Could not save your Home Guild. Please try again.');
        }
      }
    }

    function openSettings() {
      openDialog('Account settings', 'Manage your site user.');
      dialog.append(button('Delete User', () => {
        openDialog('Delete User?', 'Your site user and Home Guild will be deleted. This cannot be undone. Your game account is not affected.');
        const confirm = button('Delete User permanently', async () => {
          confirm.disabled = true;
          let deleted = false;
          try {
            const { error } = await client.rpc('delete_my_account');
            if (error) throw error;
            deleted = true;
            const result = await client.auth.signOut({ scope: 'local' });
            if (result.error) throw result.error;
            dialog.close();
            showMessage('User and Home Guild deleted.');
          } catch {
            if (deleted) {
              dialog.close();
              showMessage('User deleted, but local sign-out failed. Please sign out.');
            } else {
              confirm.disabled = false;
              dialogError('Could not delete the User. Please try again.');
            }
          }
        }, 'danger-button');
        dialog.append(confirm, button('Cancel', () => dialog.close()));
      }, 'danger-button'));
    }

    function render() {
      panel.replaceChildren();
      toggle.replaceChildren();
      const identity = session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name || session?.user?.email;
      const avatar = session?.user?.user_metadata?.avatar_url;
      if (avatar && /^https:\/\//i.test(avatar)) {
        const image = document.createElement('img');
        image.src = avatar;
        image.alt = '';
        image.addEventListener('error', () => { image.replaceWith(document.createTextNode(identity?.charAt(0).toUpperCase() || '●')); });
        toggle.append(image);
      } else {
        if (identity) toggle.textContent = identity.charAt(0).toUpperCase();
        else toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
      }
      if (identity) {
        const name = document.createElement('p');
        name.className = 'user-identity';
        name.textContent = identity;
        panel.append(name);
      }
      panel.append(button('Switch guild', () => {
        closeMenu();
        window.guildPicker.open();
      }));
      const home = document.createElement('p');
      home.className = 'home-guild-indicator';
      home.textContent = userId === undefined || (userId && homeStatus === 'loading') ? 'Loading Home Guild...'
        : homeStatus === 'failed' && userId ? 'Home Guild could not be loaded.'
        : homeGuild ? `Home Guild: ${homeGuild.name}` : 'No Home Guild set';
      panel.append(home);
      if (homeGuild && homeGuild.id !== viewedId) {
        panel.append(button('Go to Home Guild', () => window.guildPicker.switchGuild(homeGuild.id)));
      }
      if (viewedId && (userId === null || (userId && homeStatus === 'ready')) && homeGuild?.id !== viewedId) {
        const save = button('Set current guild as Home Guild', () => {
          if (!userId) openSignIn(true);
          else {
            closeMenu();
            saveHomeGuild(ViewedGuild.getViewedGuild());
          }
        });
        save.disabled = saving;
        panel.append(save);
      }
      if (session) {
        panel.append(button('Account settings', openSettings));
        panel.append(button('Sign out', async () => {
          try {
            const { error } = await client.auth.signOut();
            if (error) throw error;
            closeMenu();
            showMessage('');
          } catch {
            showMessage('Could not sign out. Please try again.');
          }
        }));
      } else {
        panel.append(button('Sign in', () => openSignIn()));
      }
    }

    window.viewedGuildReady.then(available => {
      if (available) viewedId = ViewedGuild.getViewedGuild().id;
      render();
    });

    render();
    if (!client) {
      loadHomeGuild(null);
      return;
    }
    client.auth.onAuthStateChange((_event, currentSession) => {
      session = currentSession;
      render();
      setTimeout(() => loadHomeGuild(currentSession?.user?.id || null));
    });
    client.auth.initialize().then(({ error }) => {
      if (error) {
        pendingCallback = false;
        const callbackUrl = new URL(location.href);
        const fragment = new URLSearchParams(callbackUrl.hash.slice(1));
        if (fragment.has('access_token')) {
          for (const key of ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'provider_token', 'provider_refresh_token', 'type']) fragment.delete(key);
          callbackUrl.hash = fragment.toString();
          history.replaceState(history.state, '', callbackUrl.href);
        }
        showMessage('Sign-in was cancelled or failed. Please try again.');
      }
    }).catch(() => {
      pendingCallback = false;
      showMessage('Sign-in is unavailable. Please try again.');
      loadHomeGuild(null);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
