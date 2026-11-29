/**
 * Wine-bottle marks for comparing scores. Only the body stretches: the neck,
 * shoulders and width stay fixed, so a bottle's height reads like a bar's
 * length. Scaling the whole bottle would grow its area with the square of the
 * score and overstate the gaps.
 */

/** Scores in practice run from 50 to 100; as on the meter bars, height starts at 50. */
export const SCORE_FLOOR = 50;

export const BOTTLE_WIDTH = 26;
/** Neck plus shoulders: the part that never stretches. */
const NECK = 20;
const SHOULDER = 10;
const NECK_WIDTH = 8;
/** The shortest a bottle gets, so even a low score still looks like one. */
const MIN_HEIGHT = NECK + SHOULDER + 6;

/** The bottle's height for a score, from MIN_HEIGHT at the floor to `max` at 100. */
export function bottleHeight(score: number, max: number): number {
  const t = Math.max(0, Math.min(1, (score - SCORE_FLOOR) / (100 - SCORE_FLOOR)));
  return MIN_HEIGHT + t * (max - MIN_HEIGHT);
}

/**
 * The outline of a bottle `height` tall standing on y = `base`, centred on x = BOTTLE_WIDTH / 2.
 * A straight neck, curved shoulders, a straight body and slightly rounded heel.
 */
export function bottlePath(height: number, base: number): string {
  const w = BOTTLE_WIDTH;
  const left = (w - NECK_WIDTH) / 2;
  const right = left + NECK_WIDTH;
  const top = base - height;
  const shoulderTop = top + NECK;
  const bodyTop = shoulderTop + SHOULDER;
  const heel = 3;
  const n = (v: number) => Number(v.toFixed(2));

  return [
    `M ${n(left)} ${n(top)}`,
    `H ${n(right)}`,
    `V ${n(shoulderTop)}`,
    `C ${n(right)} ${n(shoulderTop + SHOULDER * 0.6)} ${w} ${n(shoulderTop + SHOULDER * 0.4)} ${w} ${n(bodyTop)}`,
    `V ${n(base - heel)}`,
    `Q ${w} ${n(base)} ${w - heel} ${n(base)}`,
    `H ${heel}`,
    `Q 0 ${n(base)} 0 ${n(base - heel)}`,
    `V ${n(bodyTop)}`,
    `C 0 ${n(shoulderTop + SHOULDER * 0.4)} ${n(left)} ${n(shoulderTop + SHOULDER * 0.6)} ${n(left)} ${n(shoulderTop)}`,
    'Z',
  ].join(' ');
}

/** The foil capsule over the top of the neck. */
export const CAPSULE = { width: NECK_WIDTH, height: 9, x: (BOTTLE_WIDTH - NECK_WIDTH) / 2 };
