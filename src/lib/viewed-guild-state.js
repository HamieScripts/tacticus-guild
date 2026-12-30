(function (root) {
  function resolveViewedGuild(id, guilds, home) {
    if (!id || id === home.id) return { guild: home, unavailable: false };
    const guild = guilds.find(entry => entry.id === id);
    return { guild: guild || null, unavailable: !guild };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { resolveViewedGuild };
  else root.viewedGuildState = { resolveViewedGuild };
})(typeof window !== 'undefined' ? window : globalThis);
