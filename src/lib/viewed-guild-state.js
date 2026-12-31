(function (root) {
  function resolveViewedGuild(id, guilds, defaultGuild) {
    if (!id || id === defaultGuild.id) return { guild: defaultGuild, unavailable: false };
    const guild = guilds.find(entry => entry.id === id);
    return { guild: guild || null, unavailable: !guild };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { resolveViewedGuild };
  else root.viewedGuildState = { resolveViewedGuild };
})(typeof window !== 'undefined' ? window : globalThis);
