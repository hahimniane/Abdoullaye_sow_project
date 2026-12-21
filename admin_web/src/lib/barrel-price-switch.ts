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
        state: "Guests do not see company names",
        button: "Show company names",
        done: "Company names are shown",
        confirm: "Show company names? Guests too will see the companies and choose who to ask before they send a request. It can take one minute.",
        confirmFr: "Montrer les noms des entreprises ? Les visiteurs sans compte aussi verront les entreprises et choisiront à qui demander avant d’envoyer une demande. Cela peut prendre une minute.",
      }
    : {
        state: "Everyone sees company names",
        button: "Hide company names",
        done: "Company names are hidden",
        confirm: "Hide company names from guests? Their request goes to every company that can take it. They will see only the companies that answer with a price. Customers signed in to an account still see the companies and choose. A company's own link keeps its name. It can take one minute. Phones with an older app still see the names.",
        confirmFr: "Cacher les noms des entreprises aux visiteurs sans compte ? Leur demande part à toutes les entreprises qui peuvent la prendre. Ils verront seulement les entreprises qui répondent avec un prix. Les clients connectés à un compte voient toujours les entreprises et choisissent. Le lien d’une entreprise garde son nom. Cela peut prendre une minute. Les téléphones avec une ancienne application voient encore les noms.",
      };
}
