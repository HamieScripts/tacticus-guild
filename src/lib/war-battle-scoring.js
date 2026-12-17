(function registerWarBattleScoring(globalScope) {
  const scoreSplitter = typeof module !== 'undefined' && module.exports
    ? require('../consts/score-splitter')
    : globalScope.TacticusScoreSplitter;
  const SKILL_BUFF_MULTIPLIERS = {
    EnvDefenderHealthBuff2: 1.25,
    EnvArmourSupplies: 1.1,
    EnvFlakFire: 1.2,
    EnvArtillerySupport: 1.15,
    EnvAngelsOfDeath: 1.1,
    EnvFortified: 1.025
  };
  const UNIT_ID_KEYS = ['unitId', 'avatarUnitId', 'unitTypeId', 'baseCharacterId', 'characterId', 'id'];
  const EASY_GAME_UNIT_ID = 'templNpc1Initiate';

  function hasScoreValue(battle) {
    if (!Object.prototype.hasOwnProperty.call(battle, 'score')) return false;
    if (battle.score === null || battle.score === undefined || battle.score === '') return false;
    return Number.isFinite(Number(battle.score));
  }

  function getUnitId(unit) {
    if (!unit || typeof unit !== 'object') return '';
    for (const key of UNIT_ID_KEYS) {
      const value = String(unit[key] ?? '').trim();
      if (value) return value;
    }
    return '';
  }

  function hasEasyGameUnit(battle) {
    const units = [
      ...(Array.isArray(battle.attacker?.units) ? battle.attacker.units : []),
      ...(battle.attacker?.machineOfWar ? [battle.attacker.machineOfWar] : []),
      ...(Array.isArray(battle.defender?.units) ? battle.defender.units : []),
      ...(battle.defender?.machineOfWar ? [battle.defender.machineOfWar] : [])
    ];
    return units.some((unit) => getUnitId(unit) === EASY_GAME_UNIT_ID);
  }

  function getDefenderUnits(battle) {
    return Array.isArray(battle.defender?.units) ? battle.defender.units : [];
  }

  function isDefended(defenderUnits) {
    return defenderUnits.some((unit) => Object.prototype.hasOwnProperty.call(unit || {}, 'remainingHPAfter'));
  }

  function isCleanup(defenderUnits) {
    return defenderUnits.some((unit) => {
      if (!Object.prototype.hasOwnProperty.call(unit || {}, 'remainingHPBefore')) return true;
      return Number(unit.remainingHPBefore ?? 0) < Number(unit.startHPBefore ?? 0);
    });
  }

  function getBuffs(battle) {
    if (Array.isArray(battle.buffs)) return battle.buffs;
    return Array.isArray(battle.attacker?.buffs) ? battle.attacker.buffs : [];
  }

  function calculateSkillRating(battle, coreScore, outcome, cleanup, easyGame) {
    if (coreScore <= 0 || outcome === 'abandoned' || outcome === 'unavailable') return 0;

    let rating = coreScore;
    const uniqueBuffs = new Set(getBuffs(battle).map((buff) => (
      buff?.abilityId || buff?.name || buff?.id || ''
    )));

    uniqueBuffs.forEach((buff) => {
      rating *= SKILL_BUFF_MULTIPLIERS[buff] || 1;
    });
    if (cleanup) rating *= 0.75;
    if (easyGame) rating *= 0.1;
    if (outcome === 'win') rating *= 2;
    return rating / 10;
  }

  function assessWarBattle(battle) {
    if (!battle || typeof battle !== 'object' || Array.isArray(battle)) {
      throw new TypeError('War Battle must be an object');
    }
    if (!scoreSplitter || typeof scoreSplitter.getCoreScore !== 'function') {
      throw new Error('War Battle score splitter is unavailable');
    }

    const abandoned = Boolean(battle.abandoned);
    const hasScore = hasScoreValue(battle);
    const rawScore = hasScore ? Number(battle.score) : null;
    const split = hasScore ? scoreSplitter.getCoreScore(rawScore, battle.zone?.type) : { core: 0, bonus: 0 };
    const defenderUnits = getDefenderUnits(battle);
    const defended = isDefended(defenderUnits);
    const cleanup = isCleanup(defenderUnits);
    const easyGame = hasEasyGameUnit(battle);
    const outcome = abandoned
      ? 'abandoned'
      : !hasScore
        ? 'unavailable'
        : rawScore <= 0 || defended
          ? 'loss'
          : 'win';
    const contributes = outcome !== 'abandoned' && outcome !== 'unavailable';
    const score = contributes ? split.core : 0;
    const tileScore = contributes ? split.bonus : 0;

    return {
      hasScore,
      rawScore,
      score,
      tileScore,
      abandoned,
      defended,
      cleanup,
      easyGame,
      outcome,
      skillRating: calculateSkillRating(battle, score, outcome, cleanup, easyGame)
    };
  }

  const api = { assessWarBattle };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (globalScope && typeof globalScope === 'object') globalScope.WarBattleScoring = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
