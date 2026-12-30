(function () {
  const requested = new URLSearchParams(location.search).get('guild');
  let activeGuildId = requested;
  const isHomePage = /(?:^|\/)(?:index\.html)?$/.test(location.pathname);
  const isWarSeasonsPage = /(?:^|\/)guild-wars\.html$/.test(location.pathname);
  const supportsWarData = /(?:^|\/)(?:guild-wars-battle-log|guild-teams|player-page|report-cards)\.html$/.test(location.pathname);
  let resolveGuildReady;
  window.viewedGuildReady = new Promise(resolve => { resolveGuildReady = resolve; });
  if (requested && !isHomePage) document.documentElement.dataset.guildPending = '';

  // Without ?guild= a signed-in User's Home Guild applies, so hold back the default until auth.js reports it.
  let mayOpenHomeGuild = !requested;
  const arrivalSearch = location.search;
  let fallbackGuildId = null;
  let homeGuildTimeout;
  window.settleHomeGuild = (homeGuildId, { timedOut = false } = {}) => {
    clearTimeout(homeGuildTimeout);
    const currentGuild = new URLSearchParams(location.search).get('guild');
    const open = mayOpenHomeGuild && (!currentGuild || currentGuild === fallbackGuildId)
      && homeGuildId && homeGuildId !== ViewedGuild.defaultGuild.id;
    if (!open) {
      delete document.documentElement.dataset.homeGuildPending;
      if (mayOpenHomeGuild && !currentGuild) {
        const url = new URL(location.href);
        url.searchParams.set('guild', homeGuildId || ViewedGuild.defaultGuild.id);
        history.replaceState(history.state, '', url.href);
        if (timedOut) fallbackGuildId = ViewedGuild.defaultGuild.id;
        localLinks(document);
      }
      return;
    }
    mayOpenHomeGuild = false;
    const url = new URL(location.href);
    // The default view may have added its own filters since arrival.
    url.search = arrivalSearch;
    url.searchParams.set('guild', homeGuildId);
    location.replace(url.href);
  };
  if (mayOpenHomeGuild) {
    try {
      if (Object.keys(localStorage).some(key => /^sb-.+-auth-token$/.test(key))) {
        document.documentElement.dataset.homeGuildPending = '';
      }
    } catch {
      // Without storage there is no saved session to wait for.
    }
    homeGuildTimeout = setTimeout(() => window.settleHomeGuild(null, { timedOut: true }), 3000);
  }

  async function listGuilds() {
    const guilds = [];
    for (let from = 0; ; from += 1000) {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/guilds?select=id,name&order=name.asc,id.asc`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, Range: `${from}-${from + 999}` }
      });
      if (!response.ok) throw new Error('Guild catalog unavailable');
      const rows = await response.json();
      guilds.push(...rows);
      if (rows.length < 1000) return guilds;
    }
  }

  function localLinks(root) {
    const links = root.matches?.('a[href]') ? [root] : root.querySelectorAll?.('a[href]') || [];
    for (const link of links) {
      const raw = link.getAttribute('href');
      if (!raw || raw.startsWith('#')) continue;
      const url = new URL(raw, location.href);
      if (url.origin !== location.origin || !url.pathname.endsWith('.html')) continue;
      const guild = new URLSearchParams(location.search).get('guild');
      if (guild) url.searchParams.set('guild', guild);
      else url.searchParams.delete('guild');
      const updated = `${url.pathname}${url.search}${url.hash}`;
      if (link.getAttribute('href') !== updated) link.setAttribute('href', updated);
    }
  }

  function initialize() {
    const DEFAULT_GUILD = { id: ViewedGuild.defaultGuild.id, name: ViewedGuild.defaultGuild.displayName };
    if (!activeGuildId) activeGuildId = DEFAULT_GUILD.id;
    const header = document.querySelector('.site-header');
    const dialog = document.createElement('dialog');
    dialog.className = 'guild-picker app-dialog';
    dialog.setAttribute('aria-labelledby', 'guild-picker-title');
    dialog.innerHTML = '<div class="dialog-heading"><div><h2 id="guild-picker-title">Switch guild</h2><p>Choose a guild to view its data.</p></div><button type="button" class="dialog-close" aria-label="Close guild picker">&times;</button></div><label class="guild-search">Search guilds<input type="search" aria-label="Search Guilds" autocomplete="off" placeholder="Search by guild name"></label><p class="guild-picker-message" role="status">Loading guilds...</p><button type="button" class="guild-retry" hidden>Retry</button><div class="guild-picker-results"></div>';
    document.body.append(dialog);
    const search = dialog.querySelector('input');
    const message = dialog.querySelector('.guild-picker-message');
    const results = dialog.querySelector('.guild-picker-results');
    const retry = dialog.querySelector('.guild-retry');
    let guilds = [];
    let homeGuildId = null;
    let catalogReady = false;
    const heading = header.querySelector('h1');
    const originalTitle = document.title;
    const originalHeading = heading.textContent;
    const notice = document.createElement('p');
    notice.className = 'guild-view-notice';
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    const loading = document.createElement('p');
    loading.className = 'guild-loading';
    loading.setAttribute('role', 'status');
    loading.textContent = 'Loading Guild...';
    header.after(loading, notice);

    dialog.querySelector('.dialog-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => document.querySelector('.auth-toggle')?.focus());
    window.guildPicker = {
      open() {
        dialog.showModal();
        search.focus();
      },
      setHomeGuild(id) {
        homeGuildId = id;
        renderResults();
      },
      switchGuild
    };

    function showGuild(guild, unavailable) {
      if (!unavailable) ViewedGuild.setViewedGuild(guild);
      const name = unavailable ? 'Guild unavailable' : guild.name;
      if (originalHeading === DEFAULT_GUILD.name) heading.textContent = name;
      else {
        heading.textContent = !unavailable && guild.id === DEFAULT_GUILD.id ? originalHeading : `${originalHeading} — ${name}`;
        const label = header.querySelector('p');
        if (label) label.textContent = name;
      }
      document.title = originalTitle.replace(DEFAULT_GUILD.name, name);
      const awaitingWars = isWarSeasonsPage && !unavailable && guild.id !== DEFAULT_GUILD.id;
      const noData = unavailable || (guild.id !== DEFAULT_GUILD.id && !isHomePage && !awaitingWars && !supportsWarData);
      notice.hidden = !noData;
      notice.textContent = unavailable ? 'The requested Guild is unavailable.' : (noData ? 'No data yet' : '');
      document.documentElement.toggleAttribute('data-guild-empty', noData && !isHomePage);
      if (!awaitingWars) delete document.documentElement.dataset.guildPending;
      resolveGuildReady(!unavailable);
    }

    window.setWarSeasonDataAvailable = (available, failed = false) => {
      if (!isWarSeasonsPage) return;
      notice.hidden = available;
      notice.textContent = available ? '' : failed ? 'Could not load war archives. Reload to try again.' : 'No data yet';
      document.documentElement.toggleAttribute('data-guild-empty', !available);
      delete document.documentElement.dataset.guildPending;
    };

    function switchGuild(id) {
      if (activeGuildId === id) {
        if (dialog.open) dialog.close();
        return;
      }
      const url = new URL(location.href);
      for (const key of ['battleGuild', 'battleSeason', 'battleWar', 'battleZone',
        'battleAttacker', 'battleDefender', 'battleAttackerUnits', 'battleDefenderUnits']) {
        url.searchParams.delete(key);
      }
      url.searchParams.set('guild', id);
      location.assign(url.href);
    }

    function renderResults() {
      if (!catalogReady) return;
      const query = search.value.trim().toLocaleLowerCase();
      const matches = guilds.filter(guild => guild.name.toLocaleLowerCase().includes(query));
      results.replaceChildren();
      message.textContent = matches.length ? '' : 'No Guilds match your search.';
      matches.forEach(guild => {
        const button = document.createElement('button');
        button.type = 'button';
        const name = document.createElement('span');
        name.textContent = guild.id === DEFAULT_GUILD.id ? DEFAULT_GUILD.name : guild.name;
        const detail = document.createElement('small');
        detail.textContent = [
          guild.id === activeGuildId ? 'Current guild' : '',
          guild.id === homeGuildId ? 'Home Guild' : '',
          guild.id !== DEFAULT_GUILD.id ? 'Partial data' : ''
        ].filter(Boolean).join(' · ');
        button.append(name, detail);
        button.addEventListener('click', () => switchGuild(guild.id));
        results.append(button);
      });
    }

    localLinks(document);
    new MutationObserver(records => records.forEach(record => {
      if (record.type === 'attributes') localLinks(record.target);
      else record.addedNodes.forEach(node => { if (node.nodeType === 1) localLinks(node); });
    })).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
    window.addEventListener('popstate', () => {
      if (new URLSearchParams(location.search).get('guild') !== activeGuildId) location.reload();
    });

    if (!requested || requested === DEFAULT_GUILD.id) showGuild(DEFAULT_GUILD, false);
    function loadGuilds() {
      retry.hidden = true;
      catalogReady = false;
      message.textContent = 'Loading guilds...';
      listGuilds().then(rows => {
        guilds = rows;
        catalogReady = true;
        if (!guilds.some(guild => guild.id === DEFAULT_GUILD.id)) guilds.unshift(DEFAULT_GUILD);
        if (requested && requested !== DEFAULT_GUILD.id) {
          const { guild, unavailable } = window.viewedGuildState.resolveViewedGuild(requested, guilds, DEFAULT_GUILD);
          showGuild(guild, unavailable);
        }
        renderResults();
      }).catch(() => {
        message.textContent = 'Guilds are unavailable. Please try again.';
        retry.hidden = false;
        if (requested && requested !== DEFAULT_GUILD.id) {
          notice.hidden = false;
          notice.textContent = 'Guilds are unavailable. Reload to try again.';
          document.documentElement.setAttribute('data-guild-empty', '');
          delete document.documentElement.dataset.guildPending;
          document.title = originalTitle.replace(DEFAULT_GUILD.name, 'Guild unavailable');
          heading.textContent = 'Guild unavailable';
          resolveGuildReady(false);
        }
      });
    }
    search.addEventListener('input', renderResults);
    retry.addEventListener('click', () => {
      if (requested && requested !== DEFAULT_GUILD.id) location.reload();
      else loadGuilds();
    });
    loadGuilds();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
