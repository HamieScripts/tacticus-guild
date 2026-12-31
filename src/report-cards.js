(function initReportCards() {
  const SEASON_WINDOW_SIZE = 5;
  const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
  let sortKey = 'name';
  let sortDirection = 1;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function loadRaidSeasons() {
    const manifest = await window.supabaseData.getRaidManifest();
    const seasons = (Array.isArray(manifest?.seasons) ? manifest.seasons : [])
      .slice()
      .sort((left, right) => Number(right.season) - Number(left.season))
      .slice(1, SEASON_WINDOW_SIZE + 2);

    const summaries = await window.supabaseData.getRaidPlayerSummaries(seasons.map(season => season.season));
    const bySeason = new Map(seasons.map(({ season, end, start }) => [season, {
      season, fetchedOn: end || start, playerSummaries: []
    }]));
    for (const summary of summaries) bySeason.get(summary.season)?.playerSummaries.push(summary);
    return [...bySeason.values()];
  }

  async function loadWars() {
    const archives = ViewedGuild.filterGuildWars(await window.supabaseData.listArchivedWars());
    const seasonGroups = window.ReportCardMetrics.selectWarSeasons(
      archives,
      SEASON_WINDOW_SIZE
    );

    return Promise.all(seasonGroups.map(async (season, seasonIndex) => {
      const wars = await Promise.all(season.entries.map(async (entry) => {
        if (entry.data) return { label: entry.label, data: entry.data, seasonIndex };
        const { data } = await window.supabaseData.loadWarDataset(entry);
        return {
          label: entry.label || entry.sourceLabel || 'Archived war',
          data,
          seasonIndex
        };
      }));
      return { label: season.label, wars: wars.filter(Boolean) };
    }));
  }

  function formatNumber(value) {
    return numberFormat.format(Number(value) || 0);
  }

  function renderPlayerAvatar(card) {
    const avatarUnitId = String(card.avatarUnitId || '').trim().toLowerCase();
    const initials = card.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
    const image = avatarUnitId
      ? `<img class="absolute inset-0 h-full w-full rounded-full object-cover" src="https://webstore-assets.loki.snowprintstudios.com/live/images/avatar_${encodeURIComponent(avatarUnitId)}.png" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
      : '';

    return `<span class="relative inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-600 bg-slate-800 text-xs font-bold text-slate-200">${image}<span aria-hidden="true">${escapeHtml(initials || '?')}</span></span>`;
  }

  function getGradeClasses(grade) {
    const classes = {
      'A+': 'border-emerald-400/50 bg-emerald-400/10 text-emerald-200',
      A: 'border-lime-400/50 bg-lime-400/10 text-lime-200',
      B: 'border-cyan-400/50 bg-cyan-400/10 text-cyan-200',
      C: 'border-amber-400/50 bg-amber-400/10 text-amber-200',
      D: 'border-orange-400/50 bg-orange-400/10 text-orange-200',
      F: 'border-rose-400/50 bg-rose-400/10 text-rose-200',
      '—': 'border-slate-500/50 bg-slate-700/20 text-slate-300'
    };
    return classes[grade] || classes.F;
  }

  function renderRowGrade(grade) {
    return `<span class="inline-flex min-w-8 justify-center rounded border px-1 text-[10px] font-bold ${getGradeClasses(grade)}">${escapeHtml(grade)}</span>`;
  }

  function renderDamageChange(currentStats, previousStats, previousSeason) {
    if (!previousSeason) return '<span class="ml-1 text-[10px] text-slate-500" title="No older season in this report">—</span>';
    if (!previousStats || previousStats.totalDamage <= 0) {
      return currentStats.totalDamage > 0
        ? '<span class="ml-1 text-[10px] font-semibold text-emerald-300" title="No prior-season damage to compare">NEW</span>'
        : '<span class="ml-1 text-[10px] text-slate-500">—</span>';
    }

    const change = ((currentStats.totalDamage - previousStats.totalDamage) / previousStats.totalDamage) * 100;
    if (Math.abs(change) < 0.05) {
      return `<span class="ml-1 text-[10px] font-semibold text-slate-400" title="Compared with season ${previousSeason.season}">±0.0%</span>`;
    }

    const increased = change > 0;
    const sign = increased ? '+' : '−';
    const color = increased ? 'text-emerald-300' : 'text-rose-300';
    return `<span class="ml-1 text-[10px] font-semibold ${color}" title="Compared with season ${previousSeason.season}">${sign}${Math.abs(change).toFixed(1)}%</span>`;
  }

  function renderTable(headers, rows, emptyMessage, rightAlignedColumns = []) {
    if (rows.length === 0) return `<p class="py-2 text-xs text-slate-500">${emptyMessage}</p>`;

    return `<div class="overflow-x-auto">
      <table class="w-full min-w-max border-collapse text-left text-[11px]">
        <thead><tr class="border-b border-slate-800 text-[10px] uppercase text-slate-500">${headers.map((header, index) => `<th scope="col" class="px-2 py-1.5 font-semibold ${rightAlignedColumns.includes(index) ? 'text-right' : ''}">${header}</th>`).join('')}</tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;
  }

  function renderRaidTable(card, seasons, olderSeason) {
    const rows = seasons.map((season, index) => {
      const stats = season.players.get(card.id);
      if (!stats) {
        return `<tr class="border-b border-slate-800/60 text-slate-600"><td class="px-2 py-1.5">${season.season}</td><td colspan="5" class="px-2 py-1.5">No recorded activity</td></tr>`;
      }
      const previousSeason = seasons[index + 1] || olderSeason;
      const previousStats = previousSeason?.players.get(card.id);
      const damageChange = renderDamageChange(stats, previousStats, previousSeason);
      return `<tr class="border-b border-slate-800/60">
        <th scope="row" class="px-2 py-1.5 font-medium text-slate-300">${season.season}</th>
        <td class="px-2 py-1.5 text-right tabular-nums">${formatNumber(stats.totalDamage)}</td>
        <td class="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">${damageChange}</td>
        <td class="px-2 py-1.5 text-right tabular-nums">${formatNumber(stats.averageDamage)}</td>
        <td class="px-2 py-1.5 text-right tabular-nums">${stats.rank ?? '—'}</td>
        <td class="px-2 py-1.5 text-right">${renderRowGrade(stats.grade)}</td>
      </tr>`;
    });

    return renderTable(['Season', 'Total dmg', '', 'Avg/token', 'Rank', 'Grade'], rows,
      ViewedGuild.isDefaultGuild() ? 'No raid data.' : 'No data yet', [1, 2, 3, 4, 5]);
  }

  function renderWarTable(card, wars) {
    const rows = wars.map((war) => {
      const stats = war.players.get(card.id);
      const label = escapeHtml(war.label);
      if (!stats) {
        return `<tr class="border-b border-slate-800/60 text-slate-600"><th scope="row" title="${label}" class="max-w-36 truncate px-2 py-1.5 font-medium">${label}</th><td colspan="6" class="px-2 py-1.5">No recorded activity</td></tr>`;
      }
      return `<tr class="border-b border-slate-800/60">
        <th scope="row" title="${label}" class="max-w-36 truncate px-2 py-1.5 font-medium text-slate-300">${label}</th>
        <td class="px-2 py-1.5 text-right tabular-nums">${formatNumber(stats.totalScore)}</td>
        <td class="px-2 py-1.5 text-right tabular-nums">${formatNumber(stats.averageScore)}</td>
        <td class="px-2 py-1.5 text-right tabular-nums">${formatNumber(stats.tokens)}</td>
        <td class="px-2 py-1.5 text-right tabular-nums text-violet-200">${formatNumber(stats.skillRating)}</td>
        <td class="px-2 py-1.5 text-right tabular-nums">${stats.rank ?? '—'}</td>
        <td class="px-2 py-1.5 text-right">${renderRowGrade(stats.grade)}</td>
      </tr>`;
    });

    return renderTable(['War', 'Score', 'Avg/token', 'Spent', 'Skill', 'Rank', 'Grade'], rows, 'No war data.', [1, 2, 3, 4, 5, 6]);
  }

  function reportUrl(playerId) {
    const params = new URLSearchParams(window.location.search);
    if (playerId) params.set('player', playerId);
    else params.delete('player');
    return `${window.location.pathname}?${params.toString()}`;
  }

  function gradeFor(card, key, metrics) {
    if (key === 'war-overall') return { grade: card.warGrade, incomplete: card.warDataIncomplete };
    if (key === 'raid-overall') return { grade: card.raidGrade, incomplete: card.raidDataIncomplete };
    const [mode, index] = key.split('-');
    if (mode === 'war') return metrics.warSeasonReports.get(Number(index))?.players.get(card.id);
    return metrics.raidReports[Number(index)]?.players.get(card.id);
  }

  function renderSummary(metrics, warSeasons, query) {
    const container = document.getElementById('report-cards');
    const grades = ['A+', 'A', 'B', 'C', 'D', 'F'];
    const visibleCards = metrics.cards.filter(card => card.name.toLowerCase().includes(query.trim().toLowerCase()))
      .sort((left, right) => {
        const byName = left.name.localeCompare(right.name, 'en', { sensitivity: 'base' });
        if (sortKey === 'name') return sortDirection * byName;
        const a = grades.indexOf(gradeFor(left, sortKey, metrics)?.grade);
        const b = grades.indexOf(gradeFor(right, sortKey, metrics)?.grade);
        if (a < 0 || b < 0) return a < 0 && b < 0 ? byName : (a < 0 ? 1 : -1);
        return sortDirection * (a - b) || byName;
      });
    document.getElementById('report-count').textContent = `${visibleCards.length} of ${metrics.cards.length} players`;
    document.getElementById('report-status').textContent = visibleCards.length ? '' : 'No players match that search.';
    const warColumns = warSeasons.map((season, index) => ({ key: `war-${index}`, label: season.label }));
    const raidColumns = metrics.raidReports.map((season, index) => ({ key: `raid-${index}`, label: `Season ${season.season}` }));
    const columns = [...warColumns, { key: 'war-overall', label: 'War overall' },
      ...raidColumns, { key: 'raid-overall', label: 'Raid overall' }];
    const header = (key, label, sticky = false) => {
      const sorted = sortKey === key;
      const direction = sorted ? (sortDirection === 1 ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" aria-sort="${direction}" class="px-3 py-2 ${sticky ? 'sticky left-0 z-20 bg-slate-900' : ''}"><button type="button" data-sort="${key}" class="text-left hover:text-cyan-300">${escapeHtml(label)}${sorted ? (sortDirection === 1 ? ' ▲' : ' ▼') : ''}</button></th>`;
    };
    container.innerHTML = `<div class="overflow-x-auto rounded-lg border border-slate-700">
      <table class="w-full min-w-max text-left text-sm">
        <thead class="bg-slate-900 text-xs text-slate-300"><tr><th class="sticky left-0 z-20 bg-slate-900"></th><th colspan="${warColumns.length + 1}" scope="colgroup" class="px-3 py-2 text-center">Guild War</th><th colspan="${raidColumns.length + 1}" scope="colgroup" class="px-3 py-2 text-center">Guild Raid</th></tr>
        <tr>${header('name', 'Player', true)}${columns.map(column => header(column.key, column.label)).join('')}</tr></thead>
        <tbody>${visibleCards.map(card => `<tr class="border-t border-slate-800">
          <th scope="row" class="sticky left-0 z-10 bg-slate-900 px-3 py-2"><a class="flex items-center gap-2 text-cyan-200 hover:text-white" href="${escapeHtml(reportUrl(card.id))}">${renderPlayerAvatar(card)}${escapeHtml(card.name)}</a></th>
          ${columns.map(column => {
            const result = gradeFor(card, column.key, metrics);
            const grade = result?.grade || '—';
            return `<td class="px-3 py-2 text-center">${renderRowGrade(grade)}${result?.incomplete && grade !== '—' ? '<span aria-label="incomplete participation">*</span>' : ''}</td>`;
          }).join('')}
        </tr>`).join('')}</tbody></table></div>`;
  }

  function renderDetail(card, metrics, olderRaidSeason, warSeasons) {
    document.getElementById('report-search').closest('div').hidden = true;
    document.getElementById('report-count').textContent = '';
    document.getElementById('report-status').textContent = '';
    document.getElementById('report-cards').innerHTML = `
      <a class="mb-4 inline-block text-sm text-cyan-300 hover:text-white" href="${escapeHtml(reportUrl(null))}">← Back to players</a>
      <article class="max-w-4xl rounded-lg border border-slate-700 bg-slate-900 p-4">
        <header class="flex items-center gap-3">${renderPlayerAvatar(card)}<h3 class="text-xl font-bold">${escapeHtml(card.name)}</h3></header>
        <p class="mt-3 text-sm">War overall: ${renderRowGrade(card.warGrade)}${card.warDataIncomplete && card.warGrade !== '—' ? '*' : ''} · Raid overall: ${renderRowGrade(card.raidGrade)}${card.raidDataIncomplete && card.raidGrade !== '—' ? '*' : ''}</p>
        <section aria-label="Raid performance" class="mt-4"><h4 class="font-bold text-rose-200">Guild Raid</h4>${renderRaidTable(card, metrics.raidReports, olderRaidSeason)}</section>
        <section aria-label="War performance" class="mt-4"><h4 class="font-bold text-cyan-200">Guild War</h4>
          ${warSeasons.map(season => `<div class="mt-3"><h5 class="text-xs font-bold text-slate-400">${escapeHtml(season.label)}</h5>${renderWarTable(card, season.wars)}</div>`).join('') || '<p class="py-2 text-xs text-slate-500">No war data.</p>'}
        </section>
      </article>`;
  }

  async function initialize() {
    const status = document.getElementById('report-status');
    try {
      const [raidData, warSeasons, playerDirectory, roster] = await Promise.all([
        ViewedGuild.isDefaultGuild() ? loadRaidSeasons() : [],
        loadWars(),
        window.supabaseData.getPlayers({ skipPreflight: true }),
        window.supabaseData.getGuildRoster(ViewedGuild.getViewedGuild().id)
      ]);
      if (!roster) {
        status.textContent = 'Guild roster unavailable: no successful sync has been recorded.';
        document.getElementById('report-window').textContent = '';
        return;
      }
      document.getElementById('roster-synced').textContent = `Roster synced ${new Date(roster.syncedAt).toLocaleString()}`;
      const raidSeasons = raidData.slice(0, SEASON_WINDOW_SIZE);
      const olderRaidSeasonData = raidData[SEASON_WINDOW_SIZE];
      const olderRaidSeason = olderRaidSeasonData
        ? window.ReportCardMetrics.buildRaidSeasonStats(olderRaidSeasonData)
        : null;
      const wars = warSeasons.flatMap((season) => season.wars);
      const metrics = window.ReportCardMetrics.buildReportCards(raidSeasons, wars, playerDirectory || [], roster.memberIds);
      const reportWarSeasons = warSeasons.map((season, seasonIndex) => ({
        label: season.label,
        wars: metrics.warReports.filter((war) => war.seasonIndex === seasonIndex)
      }));

      const raidWindow = raidSeasons.map((season) => season.season).filter(Number.isFinite);
      const warWindow = reportWarSeasons.map((season) => season.label);
      document.getElementById('report-window').textContent = `Completed seasons: ${warWindow.length} of 5 war · ${raidWindow.length} of 5 raid`;

      const search = document.getElementById('report-search');
      const playerId = new URLSearchParams(window.location.search).get('player');
      if (playerId) {
        const card = metrics.cards.find(player => player.id === playerId);
        if (!card) {
          status.textContent = 'This player is not in the latest synced guild roster.';
          return;
        }
        renderDetail(card, metrics, olderRaidSeason, reportWarSeasons);
        return;
      }
      const draw = () => renderSummary(metrics, reportWarSeasons, search.value);
      search.addEventListener('input', draw);
      document.getElementById('report-cards').addEventListener('click', event => {
        const button = event.target.closest('button[data-sort]');
        if (!button) return;
        const key = button.dataset.sort;
        sortDirection = sortKey === key ? -sortDirection : 1;
        sortKey = key;
        draw();
        document.querySelector(`[data-sort="${key}"]`)?.focus();
      });
      draw();
    } catch (error) {
      status.textContent = `Could not load report data: ${error.message}`;
    }
  }

  document.addEventListener('DOMContentLoaded', initialize);
})();