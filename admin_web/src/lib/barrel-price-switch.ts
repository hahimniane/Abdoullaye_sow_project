// "Barrel prices" and "Company names": two switches for every business, in
// Settings > Platform (docs/HIDE_BARREL_PRICES.md, docs/HIDE_BUSINESS_NAMES.md). Super admins write it (firestore.rules); the
// server reads it and decides what a customer is told. Missing = shown.

export const BARREL_PRICE_SWITCH_DOC = ["platformConfig", "packagePricing"] as const;

/** Whether the stored document hides barrel prices. */
export function barrelPricesHiddenIn(data: unknown): boolean {
  return (data as { barrelPricesHidden?: unknown } | null | undefined)?.barrelPricesHidden === true;
}

/** Whether the stored document hides company names until they answer. */
export function businessNamesHiddenIn(data: unknown): boolean {
  return (data as { businessNamesHidden?: unknown } | null | undefined)?.businessNamesHidden === true;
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

/** The same for company names. */
export function businessNameSwitchWords(hidden: boolean): BarrelPriceSwitchWords {
  return hidden
    ? {
        state: "Customers see a company's name with its price",
        button: "Show company names",
        done: "Company names are shown",
        confirm: "Show company names? Customers will see the companies and choose who to ask before they send a request. It can take one minute.",
        confirmFr: "Montrer les noms des entreprises ? Les clients verront les entreprises et choisiront à qui demander avant d’envoyer une demande. Cela peut prendre une minute.",
      }
    : {
        state: "Customers see company names before they send",
        button: "Hide company names",
        done: "Company names are hidden",
        confirm: "Hide company names? Each request goes to every company that can take it. Customers will see only the companies that answer with a price. A company's own link keeps its name. It can take one minute. Phones with an older app still see the names.",
        confirmFr: "Cacher les noms des entreprises ? Chaque demande part à toutes les entreprises qui peuvent la prendre. Les clients verront seulement les entreprises qui répondent avec un prix. Le lien d’une entreprise garde son nom. Cela peut prendre une minute. Les téléphones avec une ancienne application voient encore les noms.",
      };
}
