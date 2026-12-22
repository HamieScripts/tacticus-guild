const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createAdminClient } = require('./lib/supabase-admin');
const { createPortraitSprite } = require('./lib/portrait-sprite');

const root = join(__dirname, '..');
const names = ['guild-teams', 'portrait-map', 'image-manifest', 'unitid-missing-portrait-map'];

async function main() {
  const rows = names.map(key => ({
    key,
    value: JSON.parse(readFileSync(join(root, 'data', 'static', `${key}.json`), 'utf8'))
  }));
  const { atlas } = await createPortraitSprite(root);
  rows.push({ key: `portrait-sprite:${atlas.imagePath}`, value: atlas });
  const client = createAdminClient();
  if (!client) throw new Error('Supabase admin credentials are required');
  const { error } = await client.from('site_data').upsert(rows, { onConflict: 'key' });
  if (error) throw new Error(`Site data import failed: ${error.message}`);
  console.log(`Imported ${rows.length} site datasets`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
