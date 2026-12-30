(function registerViewedGuild(globalScope) {
  const guild = Object.freeze({
    id: '16551a8e-b3b6-4093-a046-fc1e2c7cdfd5',
    name: '[TW] Praetorians of Terra',
    displayName: 'Praetorians of Terra',
    raidTag: 'XXPQS'
  });

  const requestedId = typeof globalScope.location !== 'undefined'
    ? new URLSearchParams(globalScope.location.search).get('guild') : null;
  let viewed = !requestedId || requestedId === guild.id
    ? guild : { id: requestedId, name: 'Guild unavailable', displayName: 'Guild unavailable' };

  function getViewedGuild() {
    return viewed;
  }

  function isDefaultGuild(id = getViewedGuild().id) {
    return id === guild.id;
  }

  function setViewedGuild(selected) {
    if (selected && selected.id === requestedId && selected.id !== guild.id) {
      viewed = { ...selected, displayName: selected.name };
    }
  }

  function guildIdForRaidTag(tag) {
    return String(tag || '').toUpperCase() === guild.raidTag ? guild.id : null;
  }

  function guildIdForWarGuild(entry) {
    return entry?.guildId || guildIdForRaidTag(entry?.guildTag || entry?.raidTag);
  }

  function filterGuildWars(wars, guildId = getViewedGuild().id) {
    return wars.filter(war => war.guilds?.some(entry => guildIdForWarGuild(entry) === guildId));
  }

  const api = {
    getViewedGuild,
    isDefaultGuild,
    setViewedGuild,
    defaultGuild: guild,
    guildIdForRaidTag,
    guildIdForWarGuild,
    filterGuildWars
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.ViewedGuild = api;
})(globalThis);
