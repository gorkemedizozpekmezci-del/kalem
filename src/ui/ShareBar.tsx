interface Share {
  key: string;
  /** Any unit; only the proportions count. */
  amount: number;
  /** A background class, the same as on the `Swatch` of the label. */
  color: string;
}

/**
 * Shares of a whole in one line. Decoration for numbers that are on the page as text anyway, so it
 * is hidden from screen readers. The gaps keep neighbours apart for people who cannot tell the
 * colours apart.
 */
export function ShareBar({ shares, className = '' }: { shares: Share[]; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-3 gap-0.5 overflow-hidden rounded-full ${className}`}
    >
      {shares
        .filter(({ amount }) => amount > 0)
        .map(({ key, amount, color }) => (
          <div key={key} className={`min-w-1.5 ${color}`} style={{ flex: `${amount} 1 0` }} />
        ))}
    </div>
  );
}

/** Ties a label to its part of the bar. */
export function Swatch({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className={`mr-1.5 inline-block size-2.5 rounded-[3px] ${color}`} />
  );
}
