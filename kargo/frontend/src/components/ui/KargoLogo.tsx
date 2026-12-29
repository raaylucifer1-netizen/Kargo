export default function KargoLogo({ size = 24 }: { size?: number }) {
  return (
    <img
      src="/icon.svg"
      alt="KARGO"
      width={size}
      height={size}
      className="shrink-0 rounded-md"
      style={{ width: size, height: size }}
    />
  );
}
