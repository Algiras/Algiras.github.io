/** What each choice holds for one share: `shares` owned, and one option bought (1) or sold (-1). */
export const CHOICES = {
  call: { shares: 0, side: 1, put: false },
  put: { shares: 0, side: 1, put: true },
  protect: { shares: 1, side: 1, put: true },
  covered: { shares: 1, side: -1, put: false },
  cashPut: { shares: 0, side: -1, put: true },
};

/** Profit and loss of an option position. `price` gives an option's fair price from the finance module. */
export function openOptions(price) {
  const worth = (v, at, years) => {
    const { put } = CHOICES[v.choice];
    if (years <= 0 || at <= 0) return Math.max(0, put ? v.strike - at : at - v.strike);
    return price({ spot: at, strike: v.strike, years, swing: v.swing, rate: v.rate, put }).price;
  };
  const units = v => v.contracts * v.size;

  /** Profit if the share costs `at` with `years` left. On the last day `years` is 0. */
  const profit = (v, at, years = 0) => {
    const { shares, side } = CHOICES[v.choice];
    return (shares * (at - v.spot) + side * (worth(v, at, years) - v.premium)) * units(v) - v.fees;
  };

  return {
    profit,
    /** On the last day profit is a straight line on each side of the strike, so its ends and its zero can be read off. */
    outcome(v) {
      const { shares, side, put } = CHOICES[v.choice], slope = shares + (put ? 0 : side);
      const atZero = profit(v, 0), atStrike = profit(v, v.strike), low = Math.min(atZero, atStrike), high = Math.max(atZero, atStrike);
      const even = atZero * atStrike < 0 ? v.strike * atZero / (atZero - atStrike) : slope !== 0 && atStrike * slope < 0 ? v.strike - atStrike / (slope * units(v)) : null;
      const rises = atZero < atStrike || slope > 0;
      const above = even && price({ spot: v.spot, strike: even, years: v.days / 365, swing: v.swing, rate: v.rate, put: false })?.chance;
      return {
        most: slope > 0 ? Infinity : high, worst: slope < 0 ? -Infinity : low, even, rises,
        chance: even ? (rises ? above : 1 - above) : atStrike > 0 ? 1 : 0,
        // The money that leaves your account, or has to stay in it.
        needed: (shares * v.spot + (side > 0 ? v.premium : put ? v.strike - v.premium : -v.premium)) * units(v) + v.fees,
      };
    },
  };
}
