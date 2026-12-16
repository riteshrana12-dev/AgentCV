export function ScoreRing({ value, label }: { value: number | null; label: string }) {
  const radius = 37;
  const circumference = 2 * Math.PI * radius;
  const normalized = value === null ? 0 : Math.min(100, Math.max(0, value));
  const offset = circumference * (1 - normalized / 100);
  return (
    <div className="dashboard-score-ring" role="img" aria-label={value === null ? `${label}: score unavailable` : `${label}: ${Math.round(value)} out of 100`}>
      <svg viewBox="0 0 96 96" aria-hidden="true">
        <circle className="dashboard-score-ring-track" cx="48" cy="48" r={radius} />
        {value !== null && <circle className="dashboard-score-ring-value" cx="48" cy="48" r={radius} strokeDasharray={circumference} strokeDashoffset={offset} />}
      </svg>
      <span>{value === null ? "—" : Math.round(value)}</span>
      <small>{label}</small>
    </div>
  );
}
