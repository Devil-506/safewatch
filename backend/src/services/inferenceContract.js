'use strict';
// Invalid inference must never be interpreted as normal activity.
function validateInference(result) {
  const unit = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;
  const fail = () => { const e = new Error('Invalid ML inference response'); e.code = 'ML_INVALID_RESULT'; throw e; };
  if (!result || typeof result !== 'object' || ![0,1].includes(result.label) ||
      !unit(result.probability) || !unit(result.threshold) ||
      typeof result.confidence_pct !== 'number' || !Number.isFinite(result.confidence_pct) ||
      result.confidence_pct < 0 || result.confidence_pct > 100) fail();
  // The Python service rounds probabilities to four decimals.
  if (Math.abs(result.probability-result.threshold) > 0.000051 &&
      result.label !== Number(result.probability >= result.threshold)) fail();
  if (Math.abs(result.confidence_pct-100*(result.label ? result.probability : 1-result.probability)) > 0.06) fail();
  return result;
}
module.exports = {validateInference};
