const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function syncGuildRoster(client, guild) {
  const memberIds = Array.isArray(guild?.members) ? guild.members.map(member => member?.userId) : [];
  if (!UUID.test(guild?.guildId || '') || !guild?.guildTag?.trim() || !guild?.name?.trim()
      || !memberIds.length || memberIds.some(id => !UUID.test(id || ''))
      || new Set(memberIds.map(id => id.toLowerCase())).size !== memberIds.length) {
    throw new Error('Invalid guild roster response; previous roster was preserved');
  }
  const { error } = await client.rpc('replace_guild_roster', {
    p_guild_id: guild.guildId,
    p_guild_tag: guild.guildTag,
    p_guild_name: guild.name,
    p_member_ids: memberIds
  });
  if (error) throw new Error(`Guild roster sync failed: ${error.message}`);
  return memberIds.length;
}

module.exports = { syncGuildRoster };
