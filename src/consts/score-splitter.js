(function initScoreSplitter(globalScope) {
  let tileScores = {};

  if (globalScope && typeof globalScope === 'object') {
    if (globalScope.TILE_SCORES && typeof globalScope.TILE_SCORES === 'object') {
      tileScores = globalScope.TILE_SCORES;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    const tileScoreConsts = require('./tile-scores');
    tileScores = tileScoreConsts.TILE_SCORES;
  }

  const MAX_TOKEN_SCORE = 1600;

  function getCoreScore(value, zoneType = null) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return { core: 0, bonus: 0 };
    if (numericValue <= MAX_TOKEN_SCORE) {
      return { core: numericValue, bonus: 0 };
    }

    const mappedBonus = Number(tileScores[String(zoneType || '')] || 0);
    const mappedCore = numericValue - mappedBonus;
    if (mappedBonus > 0 && mappedCore >= 0 && mappedCore <= MAX_TOKEN_SCORE) {
      return { core: mappedCore, bonus: mappedBonus };
    }

    return { core: Math.min(numericValue, MAX_TOKEN_SCORE), bonus: 0 };
  }

  const api = { MAX_TOKEN_SCORE, getCoreScore };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (globalScope && typeof globalScope === 'object') {
    globalScope.TacticusScoreSplitter = api;
    globalScope.MAX_TOKEN_SCORE = MAX_TOKEN_SCORE;
    globalScope.getCoreScore = getCoreScore;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);