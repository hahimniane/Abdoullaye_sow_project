import { carDetailLines, readCarDetails } from "@/lib/package-cars";
import type { Lang } from "@/lib/package-requests";

/**
 * What a car piece of a request says besides its name ("2015 Toyota Camry" is
 * the piece's description): Runs yes or no, the VIN and open or enclosed, as
 * the customer gave them. Nothing for a piece that is not a car, or when the
 * server did not send the details.
 */
export function RequestCarDetail({ piece, lang }: { piece: unknown; lang: Lang }) {
  const row = piece && typeof piece === "object" ? (piece as Record<string, unknown>) : null;
  if (!row || row.kind !== "car") return null;
  const details = readCarDetails(row);
  if (!details) return null;
  return <small className="pkr-car-detail" data-no-translate>{carDetailLines(details, lang).join(" · ")}</small>;
}
