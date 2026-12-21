import { deviceLines, roundMoney } from "@/lib/package-per-kg";

/** Each device and its price. */
export function DeviceLines({ price, lang }: { price: Parameters<typeof deviceLines>[0]; lang: "en" | "fr" }) {
  return deviceLines(price, lang).map((line, index) => (
    <p data-no-translate key={`${line.label}-${index}`}><span>{line.label}</span> <strong>{line.normalCents !== null && <><s>{roundMoney(line.normalCents, lang)}</s> </>}{roundMoney(line.cents, lang)}</strong></p>
  ));
}
