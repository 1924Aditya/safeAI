// A regression must clear a window threshold and persist across most observed calendar days.
export const insightRule = Object.freeze({ errorRatio: 1.5, errorIncrease: 0.003, latencyRatio: 1.5, minimumDays: 7, sustainedFraction: 0.6 });
export const defaultDays = 7;
