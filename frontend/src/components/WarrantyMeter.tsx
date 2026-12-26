import { warrantyUsed } from "../format";

export default function WarrantyMeter({ purchase, end }: { purchase: string | null; end: string | null }) {
  const used = warrantyUsed(purchase, end);
  if (used == null) return null;
  const percent = Math.round(used * 100);
  return (
    <div className="meter" role="progressbar" aria-label="חלק מתקופת האחריות שחלפה" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="meter-fill" style={{ width: `${percent}%` }} />
    </div>
  );
}
