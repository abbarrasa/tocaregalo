import type { RandomIndex } from '../../../domain/draw.ts';

export const secureRandomIndex: RandomIndex = exclusiveUpperBound => {
  const range = 2 ** 32;
  if (!Number.isInteger(exclusiveUpperBound) || exclusiveUpperBound < 1 || exclusiveUpperBound > range) {
    throw new RangeError('Invalid random index bound.');
  }

  const limit = range - range % exclusiveUpperBound;
  const word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= limit);
  return word[0] % exclusiveUpperBound;
};
