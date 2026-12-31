
The build packs mapped Guild Wars character portraits into a WebP sprite and emits a unit ID to tile position map. Update the source portrait mapping and rebuild to change the sprite. Player avatars and the Portrait Mapper still use individual images.
# Tacticus Guild Wars Dashboard

A Guild Wars analytics and team composition dashboard for the game *Praetorians of Terra*. Tracks live and historical guild-vs-guild war snapshots, player performance, battle logs, and team compositions.

## Pages

| Page | Description |
|------|-------------|
| `index.html` | Home overview with dataset selection |
| `guild-wars.html` | Guild Wars overview — token usage, battle performance, score projections |
| `guild-wars-battle-log.html` | Viewed Guild's recorded battles, with shareable filters |
| `guild-raid.html` | Guild Raid season — boss encounters by tier, attacks, and per-player damage |
| `guild-teams.html` | Team composition library and builder |
| `player-page.html` | Per-player average attack/defense scores with scatter plots |
| `report-cards.html` | Guild roster with recent raid and war grades and individual reports |

## Skill Ratings

Skill rating is calculated per used, non-abandoned battle token and then summed
for each player. The calculation is:

```text
rating = core score
rating *= each applicable unique skill buff multiplier
rating *= 0.75 if the battle is a cleanup
rating *= 0.10 if the battle is an NPC game (easy round)
rating *= 2 if the attack wins
skill rating = rating / 10
```

The core score is the battle score with any tile-clear bonus removed. Tokens
without a score, abandoned tokens, and scores of zero contribute `0`. A win is
an attack where the defender did not defend successfully; a defended attack
does not receive the win multiplier. Easy games are battles containing the
`templNpc1Initiate` NPC on either side.

The currently recognized skill buffs and their multipliers are:

| Buff | Multiplier |
|------|------------|
| `EnvDefenderHealthBuff2` | 1.25 |
| `EnvFlakFire` | 1.20 |
| `EnvArtillerySupport` | 1.15 |
| `EnvArmourSupplies` | 1.10 |
| `EnvAngelsOfDeath` | 1.10 |
| `EnvFortified` | 1.025 |

Duplicate instances of the same buff are applied only once. Player totals are
the sum of their token ratings; multi-war summaries use the average player
rating across the selected war datasets.

## Data Structure

```
data/
├── dataset-manifest.json     # Offline portrait tooling only; not published
├── war/
│   └── <id>.json              # Historical backups for import; not published
├── raid/
│   ├── current.json           # Active guild raid season
│   └── <season>.json          # Historical guild raid seasons
└── static/
    ├── guild-teams.json      # Team composition library
    ├── players.json          # Player directory (id, name, avatar) built from war data
    ├── portrait-map.json     # Unit ID → portrait image mapping
    └── image-manifest.json   # Available portrait images
```

Switch between datasets via the `?dataset=<key>` URL parameter.

Use the avatar menu's Switch guild action to search recorded Guilds. The selection
is shared in `?guild=<game-id>` and follows links between pages. Without it,
the site opens on the User's Home Guild, or Praetorians of Terra. Other Guilds are labelled as having
partial data. The Battle Log offers only wars involving the viewed Guild and
defaults to its latest recorded season and war, with that Guild selected.
Attacks and defences follow its point of view. Battle Log filters are captured
in the URL for sharing, reload, and browser history; changing the viewed Guild
clears the previous filters. A Guild without recorded battles sees "No data yet".
Pages without records for the viewed Guild show "No data yet".
The shared viewed Guild state is in `src/lib/viewed-guild.js`. War archives use
game IDs; Praetorians raid records use the linked guild tag `XXPQS`.

## Scripts

```bash
# Generate dataset-manifest.json from data/war/
node scripts/generate-dataset-manifest.js

# Auto-map unit portraits from all snapshots
node src/auto-map-portraits.js

# Copy portrait images (Windows)
npm run copy:portraits
```

Or via npm:

```bash
npm run generate:datasets
npm run map:portraits
npm run copy:portraits

# Store the Tacticus API key (Guild Raid scope) in .env.local
npm run raid:key

# Fetch the current guild raid season into data/raid/
# Also backfills seasons 100+ that are not cached yet; add -- --force to refetch all
npm run fetch:raid

# Fetch a selected inclusive season range; add --force to refetch cached seasons
npm run fetch:raid:range -- --start 90 --end 99
```

The range fetcher accepts `--start <season>` and `--end <season>`. It writes the
season JSON files and merges the fetched summaries into `data/raid/manifest.json`.
Requests are paced with a random 1-3 second delay, with no more than 10 season
requests running at once.

## Supabase

Committed JSON files under `data/` are the inputs for GitHub Actions imports.
The web app reads its runtime data from Supabase (Postgres), not from local JSON.
Images and fixed application rules remain part of the static site.
The schema (players, raid_seasons, raid_entries) lives in
`supabase/migrations/` and is public read-only via the anon key + row level
security; writes go through the service-role key.

- `players` — player directory (id, name, avatar)
- `guild_rosters` and `guild_roster_members` — latest synced roster; departed
  players remain in the player directory and historical results
- `raid_seasons` — one row per season, including summary columns (entries,
  players, damage, start, end) that mirror `data/raid/manifest.json`
- `raid_entries` — one row per boss attack, with the full lineup flattened
  onto the row: `unit_id_1`..`unit_id_5` / `unit_1_power`..`unit_5_power`
  plus `mow_unit_id` / `mow_power`. `guild_id` (the guild tag) scopes each
  row so other guilds can be added later.

Apply the [guild roster migration](supabase/migrations/20261231000000_guild_rosters.sql)
before running the hourly **Refresh guild data** workflow. It uses the existing
guild API key and Supabase service-role secrets. Run it manually to initialize
the roster; a failed refresh preserves the previous snapshot. Reports show the
sync time or an unavailable message when no roster has been synced.

The data-driven pages read from Supabase in the browser via
`src/lib/supabase-config.js` (public anon key) and `src/lib/supabase-data.js`,
which returns the same shapes the JSON files provided. Team and portrait metadata
also comes from Supabase. Portrait sprite lookups are keyed by the sprite image
version so a site never uses coordinates for a different sprite.

The avatar menu offers optional Google and Discord sign-in. Sessions
persist in the browser, and signing out does not affect public guild data.
OAuth returns to the current page and query string, adding `?guild=` for the
viewed Guild. Provider configuration and the live redirect checks are tracked
in #17.

A User can set or change one Home Guild from the avatar menu; guests are asked
to sign in first, and the requested Home Guild is saved after sign-in succeeds.
The viewed Guild comes from `?guild=`, then the Home Guild, then Praetorians of
Terra, and viewing never changes the Home Guild. A document opened without
`?guild=` reloads with the Home Guild in its URL; if the lookup fails or takes
more than three seconds, Praetorians of Terra is shown.

Apply the [Home Guild migration](supabase/migrations/20261230000000_home_guild.sql)
to the Supabase project, then run `node scripts/db-verify.js` (it needs the
service-role key, and creates and deletes two temporary Users) to check that
Home Guilds are private and guild data is still public.

A signed-in User can delete their User record and Home Guild from account
settings after confirmation. Before deploying, the project owner must apply the Home Guild
migration and `20261230000001_delete_my_account.sql` in order to the Supabase
project. The deletion RPC runs in the database with elevated privileges, accepts
no user ID, and is executable only by authenticated callers. No service-role
key is sent to the browser. Run `node scripts/db-verify.js` with the project URL,
anon key and service-role key configured to verify isolation on the real project;
it creates and removes two temporary test Users.

Apply the [raid player summaries migration](supabase/migrations/20261119000003_raid_player_summaries.sql)
before deploying the Player Stats and Report Cards changes. Raid exports remain
under `data/` for imports.

```bash
# Store Supabase credentials in .env.local (from Project Settings -> API)
npm run supabase:keys

# Apply all migrations in supabase/migrations/ in order.

# Exceptional maintenance: import committed data manually
npm run db:import
npm run db:import:site

# Useful flags
npm run db:import -- --dry-run        # count rows, write nothing
npm run db:import -- --season 108     # a single season
npm run db:import -- --players-only   # refresh the players directory
```

The hourly raid refresh fetches with `--no-db`, commits changes, and dispatches
the raid and site-data import workflow. Direct pushes to `master` also trigger
the relevant imports; manual runs provide a retry. The workflow retains a daily
reconciliation run. Local `npm run fetch:raid` only writes JSON by default;
`-- --write-db` permits direct database writes for exceptional maintenance.
Regenerate the
player directory with `npm run generate:players` and commit it to publish it.

Before deploying this version, apply all migrations, including
`20261221000000_atomic_raid_import.sql`, `20261221000001_site_data.sql`, and
`20261221000002_archive_checksums.sql`. The Pages workflow imports site metadata
before deploying. Run both sync workflows after publishing the updated code.
Existing war archives receive their initial checksum from the committed files on
the first sync; review those files before establishing this baseline.

## Tests

Run `npm run build` to generate the Pages artifact in `dist/site`, then `npm run preview` to serve it locally. Run `npx playwright install chromium` once and `npm run test:browser` to check the generated pages, local links, and Battle Log URL state. The browser suite uses a fixture rather than live Supabase data.

Run the build before opening source HTML directly, too: it compiles the local Tailwind stylesheet used by both the source and published pages. There is no Tailwind CDN fallback.

The build minifies published HTML, CSS, JavaScript, and JSON. JavaScript local names are mangled, but globals and property names stay intact for shared scripts and inline handlers. The build prints before-and-after file sizes, including gzip estimates for optimized files. Images and source files are unchanged.

The Battle Log gate caps a representative app HTML, CSS, JavaScript, and single-archive data load at 170 KiB gzipped, plus a separate 56 KiB cap for the shared Supabase SDK. The build serves the npm-locked SDK locally rather than from jsDelivr. A link with `battleWar` fetches only that war's battles; the unfiltered log still fetches all wars. The budget does not measure images or the unfiltered load. Pages deploys the generated artifact only after the browser checks pass.

Tests use the built-in `node:test` runner — no extra dependencies required.

```bash
node --test tests/
```

## Tech Stack

- Vanilla JavaScript (no frameworks)
- Tailwind CSS 4 (compiled locally)
- Node.js for build scripts and tests

## Updating completed war data

Once the war ends, manually save the **Recent War** response to a new UUID-named
JSON file under `data/war/` before the next war ends. Keep the archive unchanged.
In-progress wars are not published.

### Publishing war archives

After the initial schema, apply any war migrations you have not run yet, in order:

1. [Create war archive tables](supabase/migrations/20261119000000_war_archives.sql)
2. [Convert archive data to typed columns](supabase/migrations/20261119000001_type_war_archives.sql)
3. [Move Machines of War into lineup slots](supabase/migrations/20261119000002_move_war_machines_to_units.sql)

The last two migrations convert existing rows in place; no re-import is needed.
A new project can backfill with:

```bash
npm run db:import:war -- --dry-run
npm run db:import:war
```

The sync workflow publishes new archives pushed to `master` and can also be
run manually. It uses the same Supabase credentials as the raid sync. An
archive's `eventId` identifies that submission, not the matchup. Re-imports
are no-ops; edits to checksummed archives fail for review. An archive with a
different `eventId` that shares battles with an
already imported war is rejected for review rather than counted twice.

Supabase stores one row per finished battle, both guilds, and each player's
guild for that war when it can be determined. Lineup units and buffs use
separate ordered rows. On each side, slot `0` is the Machine of War and hero
slots start at `1`. There are no JSON archive columns; other activity stays in the archive files.
The site reads both the historical war list and battles directly from Supabase.
GitHub Pages does not publish the source data JSON. A new archive appears on the site after its
Supabase import succeeds, without waiting for another Pages deployment.

Snowprint does not offer a public API for war data. Capture the completed
Recent War response from a live instance of Tacticus.

### Inital setup

**1. Install Tacticus:** Download and install [Tacticus desktop add](https://hub.tacticusgame.com/download?source=web).
**2. Install mitmproxy:** Download and install [mitmproxy](https://www.mitmproxy.org/). This also include **mitmweb**.

### Turn on a proxy server

Whenever you want to scrap data you have to turn on a proxy server:

1. Open **Settings → Network & Internet → Proxy**.
2. Under *Manual proxy setup*, toggle **Use a proxy server** on.
3. Set Address to `127.0.0.1` and Port to `8080`, then click **Save**.

### Turn on mitmweb & filter tacticus data

Once mitmweb is running and the proxy is active:

1. Open command propmt with `Window key + R`.
2. Run the `mitmweb` command. If this command works, mitmweb will open a browser tab automatically.
```bash
mitmweb
```
### Find completed war data

You should now be set up to extract the war data.

**1. log into tacticus desktop all**.
**2. navigate to Guilds -> Guild War -> War Status -> Activity**.

![Guild War screen](./img/instructions-open.png)

![War Status – Activity tab](./img/instructions-activity.png)

**3. In mitmweb, locate the completed Recent War response.**

![mitmweb – finding the request](./img/instructions-api.png)

**4. Open the response tab and copy the API response data**

![mitmweb – copy the response](./img/instructions-copy.png)

### Save the archive

Save the response as a UUID-named file under `data/war/`, then commit and push
it to `master`. The war sync workflow imports the archive into Supabase.
