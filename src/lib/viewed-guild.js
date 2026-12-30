(function registerViewedGuild(globalScope) {
  const guild = Object.freeze({
    id: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5',
    name: '[TW] Praetorians of Terra',
    displayName: 'Praetorians of Terra',
    raidTag: 'XXPQS'
  });

  function getViewedGuild() {
    return guild;
  }

  function guildIdForRaidTag(tag) {
    return String(tag || '').toUpperCase() === guild.raidTag ? guild.id : null;
  }

  const api = { getViewedGuild, guildIdForRaidTag };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.ViewedGuild = api;
})(globalThis);
