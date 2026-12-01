export const highScoreKey = 'space_pinball_highscores_v1';
const limit = 10;

// Bank 10% of the unmultiplied playfield awards for end-of-ball settlement.
export function bonusContribution(basePoints) { return Math.floor(basePoints / 10); }

export function readScores(storage) {
  try {
    const rows = JSON.parse(storage.getItem(highScoreKey) || '[]');
    if (!Array.isArray(rows)) return [];
    return rows.filter(row => row && Number.isSafeInteger(row.score) && row.score >= 0 &&
      typeof row.name === 'string' && typeof row.rank === 'string')
      .sort((a,b) => b.score - a.score).slice(0,limit);
  } catch { return []; }
}

export function qualifies(score, rows) {
  return score > 0 && (rows.length < limit || score > rows[limit-1].score);
}

export function saveScore(storage, name, score, rank) {
  const rows = readScores(storage);
  if (!qualifies(score, rows)) return rows;
  rows.push({ name:name.trim().slice(0,20) || '飞行员', score, rank });
  rows.sort((a,b) => b.score - a.score);
  const best = rows.slice(0,limit);
  storage.setItem(highScoreKey,JSON.stringify(best));
  return best;
}
