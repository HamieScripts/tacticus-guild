const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { readEnvValue } = require('./supabase-admin');

async function verifyAccountDeletion(admin) {
  const url = readEnvValue('SUPABASE_URL');
  const key = readEnvValue('SUPABASE_ANON_KEY');
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required for deletion verification');
  const newClient = () => createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const anon = newClient();
  const denied = await anon.rpc('delete_my_account');
  if (!denied.error || denied.error.code !== '42501' || ![401, 403].includes(denied.status)) {
    throw new Error(`Anonymous deletion was not denied as expected: ${denied.error?.message || 'succeeded'}`);
  }

  const guildResult = await admin.from('guilds').select('id').limit(1).single();
  if (guildResult.error) throw guildResult.error;
  const ids = [];
  try {
    const clients = [];
    for (let i = 0; i < 2; i++) {
      const email = `db-verify-${randomUUID()}@example.com`;
      const created = await admin.auth.admin.createUser({ email, email_confirm: true });
      if (created.error) throw created.error;
      ids.push(created.data.user.id);

      const home = await admin.from('home_guild').insert({ user_id: created.data.user.id, guild_id: guildResult.data.id });
      if (home.error) throw home.error;
      const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
      if (link.error) throw link.error;
      const client = newClient();
      const login = await client.auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token });
      if (login.error) throw login.error;
      clients.push(client);
    }

    const targeted = await clients[0].rpc('delete_my_account', { user_id: ids[1] });
    if (!targeted.error) throw new Error('Deletion unexpectedly accepted a target user ID');
    const before = await admin.from('home_guild').select('user_id').in('user_id', ids);
    if (before.error) throw before.error;
    if (before.data.length !== 2) throw new Error('Targeted deletion changed a Home Guild');

    const deletion = await clients[0].rpc('delete_my_account');
    if (deletion.error) throw deletion.error;

    const deleted = await admin.auth.admin.getUserById(ids[0]);
    if (!deleted.error || deleted.error.status !== 404) throw new Error('Caller account still exists or could not be verified');
    const survivor = await admin.auth.admin.getUserById(ids[1]);
    if (survivor.error || !survivor.data.user) throw new Error('Other account did not survive deletion');
    const homes = await admin.from('home_guild').select('user_id, guild_id').in('user_id', ids);
    if (homes.error) throw homes.error;
    if (homes.data.length !== 1 || homes.data[0].user_id !== ids[1] || homes.data[0].guild_id !== guildResult.data.id) {
      throw new Error('Deletion did not remove only the caller Home Guild');
    }
    console.log('account deletion: anonymous denied; only caller and caller Home Guild removed');
  } finally {
    for (const id of ids) {
      const result = await admin.auth.admin.deleteUser(id);
      if (result.error && result.error.status !== 404) {
        console.error(`Failed to clean up verification account ${id}: ${result.error.message}`);
        process.exitCode = 1;
      }
    }
  }
}

module.exports = { verifyAccountDeletion };
