/** Exact integer arithmetic. Intermediate products use BigInt, so no precision is lost. */

function toSafeNumber(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError('Amount exceeds the supported range');
  return result;
}

/** `(value * numerator) / denominator` for non-negative integers, rounding halves up. */
export function mulDivRound(value: number, numerator: number, denominator: number): number {
  const divisor = BigInt(denominator);
  return toSafeNumber((BigInt(value) * BigInt(numerator) * 2n + divisor) / (divisor * 2n));
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** Pairs up two arrays. A length mismatch is a bug and must not turn into a silent zero. */
export function zip<A, B>(left: readonly A[], right: readonly B[]): [A, B][] {
  if (left.length !== right.length) throw new RangeError('Cannot pair arrays of different length');
  return left.map((value, index) => [value, right[index] as B]);
}

/**
 * Splits `total` in proportion to `weights` without losing or inventing a minor unit
 * (largest remainder method). Ties go to the earlier entry.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  if (total === 0) return weights.map(() => 0);

  const weightSum = weights.reduce((acc, weight) => acc + BigInt(weight), 0n);
  if (weightSum === 0n) throw new RangeError('Cannot allocate an amount over zero weights');

  const parts = weights.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight);
    return { index, share: product / weightSum, remainder: product % weightSum };
  });
  const leftover = BigInt(total) - parts.reduce((acc, part) => acc + part.share, 0n);

  const luckyIndexes = new Set(
    // Not `toSorted`: this also runs in the browsers of clients, which may be older.
    [...parts]
      .sort((a, b) =>
        a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
      )
      .slice(0, Number(leftover))
      .map((part) => part.index),
  );
  return parts.map((part) => toSafeNumber(part.share + (luckyIndexes.has(part.index) ? 1n : 0n)));
}
