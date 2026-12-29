export default function KpiCard({ label, value, tone = "text-ink" }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="panel p-2.5 sm:p-4">
      <p className="label truncate">{label}</p>
      <p className={`num text-lg sm:text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
    </div>
  );
}
