const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { readEnvValue } = require('./supabase-admin');

function anonClient() {
  return createClient(readEnvValue('SUPABASE_URL'), readEnvValue('SUPABASE_ANON_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

async function createTestUser(admin) {
  const client = anonClient();
  const email = `db-verify-${randomUUID()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw new Error(`create test user: ${error.message}`);
  return { id: data.user.id, email, client };
}

async function signInTestUser(admin, user, type = 'email') {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email });
  if (error) throw new Error(`generate test link: ${error.message}`);
  const { error: verifyError } = await user.client.auth.verifyOtp({
    token_hash: data.properties.hashed_token, type
  });
  if (verifyError) throw new Error(`sign in test user: ${verifyError.message}`);
}

module.exports = { anonClient, createTestUser, signInTestUser };
