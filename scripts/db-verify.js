// One-off verification of the imported data against the new schema.
const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { readEnvValue, createAdminClient } = require('./lib/supabase-admin');
const { verifyAccountDeletion } = require('./lib/verify-account-deletion');

function anonClient() {
  return createClient(readEnvValue('SUPABASE_URL'), readEnvValue('SUPABASE_ANON_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

function check(label, passed) {
  console.log(`${label}: ${passed ? 'ok' : 'PROBLEM'}`);
  if (!passed) process.exitCode = 1;
}

async function createTestUser(admin) {
  const email = `db-verify-${randomUUID()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(`create test user: ${error.message}`);
  return { id: data.user.id, email, client: anonClient() };
}

// A magic link token works even with email sign-in disabled for the public.
async function signInTestUser(admin, user) {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email });
  if (error) throw new Error(`generate test link: ${error.message}`);
  const { error: verifyError } = await user.client.auth.verifyOtp({
    token_hash: data.properties.hashed_token, type: 'email'
  });
  if (verifyError) throw new Error(`sign in test user: ${verifyError.message}`);
}

async function verifyPublicGuildData() {
  const anon = anonClient();
  for (const table of ['guilds', 'wars', 'war_guilds', 'war_archives', 'raid_seasons', 'raid_entries', 'players', 'site_data']) {
    const { data, error } = await anon.from(table).select('*').limit(1);
    check(`anon can read ${table}`, !error && data.length === 1);
  }
}

// Creates two throwaway Users, and deletes them (and their rows) afterwards.
async function verifyHomeGuild(admin) {
  const { data: guilds, error: guildsError } = await admin.from('guilds').select('id').limit(2);
  if (guildsError || guilds.length < 2) throw new Error('Home Guild check needs two recorded guilds');
  const [first, second] = guilds.map(guild => guild.id);
  const users = [];
  try {
    for (let index = 0; index < 2; index += 1) {
      users.push(await createTestUser(admin));
      await signInTestUser(admin, users[index]);
    }
    const [owner, intruder] = users;
    const ownRow = client => client.from('home_guild').select('guild_id').eq('user_id', owner.id);
    const storedGuild = async () => {
      const { data, error } = await ownRow(admin);
      if (error) throw new Error(`read home_guild: ${error.message}`);
      return data[0]?.guild_id;
    };

    const { error: insertError } = await owner.client.from('home_guild')
      .insert({ user_id: owner.id, guild_id: first });
    check('User can set their Home Guild', !insertError && await storedGuild() === first);
    const { error: changeError } = await owner.client.from('home_guild')
      .upsert({ user_id: owner.id, guild_id: second }, { onConflict: 'user_id' });
    check('User can change their Home Guild', !changeError && await storedGuild() === second);
    const { data: own } = await ownRow(owner.client);
    check('User can read their Home Guild', own?.[0]?.guild_id === second);

    const anon = anonClient();
    const { data: anonRows, error: anonReadError } = await anon.from('home_guild').select('*');
    check('anon cannot read any Home Guild', anonReadError?.code === '42501' || anonRows?.length === 0);
    const { error: anonInsertError } = await anon.from('home_guild')
      .insert({ user_id: intruder.id, guild_id: first });
    check('anon cannot set a Home Guild', anonInsertError?.code === '42501');
    await anon.from('home_guild').update({ guild_id: first }).eq('user_id', owner.id);
    await anon.from('home_guild').delete().eq('user_id', owner.id);
    check('anon cannot change or delete a Home Guild', await storedGuild() === second);

    const { data: otherRows, error: otherReadError } = await ownRow(intruder.client);
    check('User cannot read another Home Guild', !otherReadError && otherRows.length === 0);
    await intruder.client.from('home_guild').update({ guild_id: first }).eq('user_id', owner.id);
    check('User cannot change another Home Guild', await storedGuild() === second);
    await intruder.client.from('home_guild').delete().eq('user_id', owner.id);
    check('User cannot delete another Home Guild', await storedGuild() === second);
    const { error: takeOverError } = await intruder.client.from('home_guild')
      .upsert({ user_id: owner.id, guild_id: first }, { onConflict: 'user_id' });
    check('User cannot write as another User', Boolean(takeOverError) && await storedGuild() === second);

    await owner.client.from('home_guild').delete().eq('user_id', owner.id);
    check('User can remove their Home Guild', await storedGuild() === undefined);
  } finally {
    for (const user of users) {
      const { error } = await admin.auth.admin.deleteUser(user.id);
      check('test user removed', !error);
    }
  }
}

async function main() {
  const admin = createAdminClient();
  if (!admin) { process.exitCode = 1; return; }

  // 1. Row counts
  for (const table of ['players', 'raid_seasons', 'raid_entries']) {
    const { count, error } = await admin.from(table).select('*', { head: true, count: 'exact' });
    console.log(`${table}: ${error ? 'ERROR ' + error.message : count + ' rows'}`);
  }

  // 2. Season 108 summary columns vs manifest expectations (1063 entries / 35 players / 184.6M damage)
  const { data: s108, error: s108Error } = await admin
    .from('raid_seasons')
    .select('season, guild_id, entries, players, damage')
    .eq('season', 108)
    .single();
  console.log('season 108 summary:', s108Error ? 'ERROR ' + s108Error.message : JSON.stringify(s108));

  // 3. Lineup flattening spot check on one entry
  const { data: entry, error: entryError } = await admin
    .from('raid_entries')
    .select('season, boss_type, unit_id_1, unit_1_power, unit_id_5, unit_5_power, mow_unit_id, guild_id, user_id, user_id_text')
    .eq('season', 108)
    .limit(1)
    .single();
  console.log('sample entry:', entryError ? 'ERROR ' + entryError.message : JSON.stringify(entry));

  // 4. FK linkage: how many entries have user_id set vs only user_id_text
  const { count: linked } = await admin
    .from('raid_entries')
    .select('*', { head: true, count: 'exact' })
    .not('user_id', 'is', null);
  console.log(`entries with linked player FK: ${linked}`);

  // 5. Anon key read access (RLS check)
  const anon = createClient(readEnvValue('SUPABASE_URL'), readEnvValue('SUPABASE_ANON_KEY'));
  const { count: anonCount, error: anonError } = await anon
    .from('raid_entries')
    .select('*', { head: true, count: 'exact' });
  console.log('anon read:', anonError ? 'DENIED ' + anonError.message : `ok, sees ${anonCount} entries`);

  const { error: anonWriteError } = await anon
    .from('raid_entries')
    .insert({ season: 999, guild_id: 'TEST' });
  console.log('anon write:', anonWriteError ? 'correctly denied (' + anonWriteError.code + ')' : 'NOT DENIED — PROBLEM');

  // 6. Guild data stays public; Home Guilds are private to their owner
  await verifyPublicGuildData();
  await verifyHomeGuild(admin);
  await verifyAccountDeletion(admin);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
