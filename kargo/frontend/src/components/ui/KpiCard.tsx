export default function KpiCard({
  label,
  value,
  tone = "text-ink",
  spark = false,
}: {
  label: string;
  value: React.ReactNode;
  tone?: string;
  spark?: boolean;
}) {
  return (
    <div className="panel flex items-end justify-between gap-2 p-2.5 sm:p-4">
      <div className="min-w-0">
        <p className="label truncate">{label}</p>
        <p className={`num text-lg sm:text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
      </div>
      {spark && (
        <svg viewBox="0 0 64 24" className="h-6 w-14 shrink-0 text-ok opacity-85" fill="none">
          <path
            d="M2 20 L16 14 L28 17 L42 8 L52 11 L62 3"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="62" cy="3" r="2.5" fill="currentColor" />
        </svg>
      )}
    </div>
  );
}
