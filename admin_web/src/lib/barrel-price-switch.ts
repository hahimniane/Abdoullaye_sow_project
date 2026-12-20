// "Barrel prices": one switch for every business, in Settings > Platform
// (docs/HIDE_BARREL_PRICES.md). Super admins write it (firestore.rules); the
// server reads it and decides what a customer is told. Missing = shown.

export const BARREL_PRICE_SWITCH_DOC = ["platformConfig", "packagePricing"] as const;

/** Whether the stored document hides barrel prices. */
export function barrelPricesHiddenIn(data: unknown): boolean {
  return (data as { barrelPricesHidden?: unknown } | null | undefined)?.barrelPricesHidden === true;
}

export type BarrelPriceSwitchWords = { state: string; button: string; done: string; confirm: string; confirmFr: string };

/** What the setting says now, and what its one button does, asks and reports. */
export function barrelPriceSwitchWords(hidden: boolean): BarrelPriceSwitchWords {
  return hidden
    ? {
        state: "Customers do not see barrel prices",
        button: "Show barrel prices",
        done: "Barrel prices are shown",
        confirm: "Show barrel prices? Customers will see each business's barrel price before they send a request. It can take one minute.",
        confirmFr: "Montrer les prix des barils ? Les clients verront le prix du baril de chaque entreprise avant d’envoyer une demande. Cela peut prendre une minute.",
      }
    : {
        state: "Customers see barrel prices",
        button: "Hide barrel prices",
        done: "Barrel prices are hidden",
        confirm: "Hide barrel prices for all businesses? Customers will see the price after they send the request. It can take one minute. Phones with an older app still see the prices.",
        confirmFr: "Cacher les prix des barils pour toutes les entreprises ? Les clients verront le prix après l’envoi de la demande. Cela peut prendre une minute. Les téléphones avec une ancienne application voient encore les prix.",
      };
}
