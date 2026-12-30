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
    const nav = document.querySelector('#primary-nav') || header;
    const wrapper = document.createElement('div');
    wrapper.className = 'guild-picker';
    wrapper.innerHTML = '<button type="button" class="guild-picker-toggle" aria-expanded="false">Viewed Guild: Praetorians of Terra</button><div class="guild-picker-panel" hidden><label>Search Guilds<input type="search" aria-label="Search Guilds" autocomplete="off"></label><p class="guild-picker-message" role="status">Loading Guilds...</p><div class="guild-picker-results"></div></div>';
    nav.append(wrapper);
    const toggle = wrapper.querySelector('button');
    const panel = wrapper.querySelector('.guild-picker-panel');
    const search = wrapper.querySelector('input');
    const message = wrapper.querySelector('.guild-picker-message');
    const results = wrapper.querySelector('.guild-picker-results');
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

    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) search.focus();
    });
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });

    function showGuild(guild, unavailable) {
      if (!unavailable) ViewedGuild.setViewedGuild(guild);
      const name = unavailable ? 'Guild unavailable' : guild.name;
      toggle.textContent = `Viewed Guild: ${name}`;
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

    function renderResults(guilds) {
      const query = search.value.trim().toLocaleLowerCase();
      const matches = guilds.filter(guild => guild.name.toLocaleLowerCase().includes(query));
      results.replaceChildren();
      message.textContent = matches.length ? '' : 'No Guilds match your search.';
      matches.forEach(guild => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = guild.id === DEFAULT_GUILD.id ? guild.name : `${guild.name} — partial data`;
        button.addEventListener('click', () => {
          if (requested === guild.id) {
            panel.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
            return;
          }
          const url = new URL(location.href);
          for (const key of ['battleGuild', 'battleSeason', 'battleWar', 'battleZone',
            'battleAttacker', 'battleDefender', 'battleAttackerUnits', 'battleDefenderUnits']) {
            url.searchParams.delete(key);
          }
          url.searchParams.set('guild', guild.id);
          location.assign(url.href);
        });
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
    listGuilds().then(guilds => {
      if (!guilds.some(guild => guild.id === DEFAULT_GUILD.id)) guilds.unshift(DEFAULT_GUILD);
      if (requested && requested !== DEFAULT_GUILD.id) {
        const { guild, unavailable } = window.viewedGuildState.resolveViewedGuild(requested, guilds, DEFAULT_GUILD);
        showGuild(guild, unavailable);
      }
      search.addEventListener('input', () => renderResults(guilds));
      renderResults(guilds);
    }).catch(() => {
      message.textContent = 'Guilds are unavailable. Reload to try again.';
      if (requested && requested !== DEFAULT_GUILD.id) {
        notice.hidden = false;
        notice.textContent = 'Guilds are unavailable. Reload to try again.';
        document.documentElement.setAttribute('data-guild-empty', '');
        delete document.documentElement.dataset.guildPending;
        toggle.textContent = 'Viewed Guild: unavailable';
        document.title = originalTitle.replace(DEFAULT_GUILD.name, 'Guild unavailable');
        heading.textContent = 'Guild unavailable';
        resolveGuildReady(false);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
  else initialize();
})();
