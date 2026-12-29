(function registerWarResponseSelection(globalScope) {
  function selectPrimaryEventResponseData(data) {
    const eventResults = Array.isArray(data?.eventResults) ? data.eventResults : [];
    if (eventResults.length === 0) return null;

    let selected = null;
    let selectedScore = -1;

    eventResults.forEach((eventResult) => {
      const eventResponseData = eventResult?.eventResponseData;
      if (!eventResponseData || typeof eventResponseData !== 'object') return;

      const activityLogsLength = Array.isArray(eventResponseData.activityLogs) ? eventResponseData.activityLogs.length : 0;
      const playerDataLength = Array.isArray(eventResponseData.playerData) ? eventResponseData.playerData.length : 0;
      const guildDataLength = Array.isArray(eventResponseData.guildData) ? eventResponseData.guildData.length : 0;
      const score = activityLogsLength * 1000000 + playerDataLength * 1000 + guildDataLength;

      if (score > selectedScore) {
        selected = eventResponseData;
        selectedScore = score;
      }
    });

    return selected || eventResults[0]?.eventResponseData || null;
  }

  function selectSuccessfulEventResponseData(data) {
    const eventResults = Array.isArray(data?.eventResults) ? data.eventResults : [];
    return eventResults
      .filter((result) => result?.eventResultType === 'SUCCESS')
      .map((result) => result.eventResponseData)
      .filter(Boolean)
      .sort((left, right) => (
        (right.activityLogs?.length || 0) - (left.activityLogs?.length || 0)
      ))[0] || null;
  }

  const api = {
    selectPrimaryEventResponseData,
    selectSuccessfulEventResponseData
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (globalScope && typeof globalScope === 'object') globalScope.WarResponseSelection = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
