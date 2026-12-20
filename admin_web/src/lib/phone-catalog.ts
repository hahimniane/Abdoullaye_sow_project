/**
 * Phones to pick from under "Phone" (owner 2026-12-19: "a drop down for all
 * phones"). Two short lists: the brand, then its models, newest first. What is
 * sent is still the words of "Which one?" ("iPhone 13"), so the server, the
 * business and older apps read it as before. A phone that is not here is typed.
 *
 * To add a phone: put it at the top of its group. The app's twin is
 * my_flutter_app/lib/services/phone_catalog.dart.
 */

export type PhoneGroup = { name: string; models: readonly string[] };
export type PhoneBrand = {
  id: string;
  /** As the list shows it. */
  name: string;
  /** Put before the model in what is sent ("Samsung Galaxy S24"); "" when the model already says it. */
  prefix: string;
  groups: readonly PhoneGroup[];
};

export const PHONE_BRANDS: readonly PhoneBrand[] = [
  {
    id: "apple",
    name: "iPhone",
    prefix: "",
    groups: [
      {
        name: "",
        models: [
          "iPhone Duo", "iPhone 18 Pro Max", "iPhone 18 Pro",
          "iPhone 17 Pro Max", "iPhone 17 Pro", "iPhone Air", "iPhone 17", "iPhone 17e",
          "iPhone 16 Pro Max", "iPhone 16 Pro", "iPhone 16 Plus", "iPhone 16", "iPhone 16e",
          "iPhone 15 Pro Max", "iPhone 15 Pro", "iPhone 15 Plus", "iPhone 15",
          "iPhone 14 Pro Max", "iPhone 14 Pro", "iPhone 14 Plus", "iPhone 14",
          "iPhone 13 Pro Max", "iPhone 13 Pro", "iPhone 13", "iPhone 13 mini",
          "iPhone 12 Pro Max", "iPhone 12 Pro", "iPhone 12", "iPhone 12 mini",
          "iPhone 11 Pro Max", "iPhone 11 Pro", "iPhone 11",
          "iPhone XS Max", "iPhone XS", "iPhone XR", "iPhone X",
          "iPhone SE (2022)", "iPhone SE (2020)", "iPhone 8 Plus", "iPhone 8", "iPhone 7 Plus", "iPhone 7",
          "iPhone 6s Plus", "iPhone 6s", "iPhone 6 Plus", "iPhone 6",
        ],
      },
    ],
  },
  {
    id: "samsung",
    name: "Samsung",
    prefix: "Samsung",
    groups: [
      {
        name: "Galaxy S",
        models: [
          "Galaxy S26 Ultra", "Galaxy S26+", "Galaxy S26",
          "Galaxy S25 Ultra", "Galaxy S25 Edge", "Galaxy S25+", "Galaxy S25", "Galaxy S25 FE",
          "Galaxy S24 Ultra", "Galaxy S24+", "Galaxy S24", "Galaxy S24 FE",
          "Galaxy S23 Ultra", "Galaxy S23+", "Galaxy S23", "Galaxy S23 FE",
          "Galaxy S22 Ultra", "Galaxy S22+", "Galaxy S22",
          "Galaxy S21 Ultra", "Galaxy S21+", "Galaxy S21", "Galaxy S21 FE",
          "Galaxy S20 Ultra", "Galaxy S20+", "Galaxy S20", "Galaxy S20 FE",
          "Galaxy S10+", "Galaxy S10", "Galaxy S10e", "Galaxy S9+", "Galaxy S9", "Galaxy S8+", "Galaxy S8",
        ],
      },
      {
        name: "Galaxy A",
        models: [
          "Galaxy A57", "Galaxy A56", "Galaxy A55", "Galaxy A54", "Galaxy A53", "Galaxy A52", "Galaxy A51", "Galaxy A50",
          "Galaxy A37", "Galaxy A36", "Galaxy A35", "Galaxy A34", "Galaxy A33", "Galaxy A32",
          "Galaxy A26", "Galaxy A25", "Galaxy A24", "Galaxy A23", "Galaxy A22", "Galaxy A21s", "Galaxy A20",
          "Galaxy A17", "Galaxy A16", "Galaxy A15", "Galaxy A14", "Galaxy A13", "Galaxy A12", "Galaxy A11", "Galaxy A10",
          "Galaxy A07", "Galaxy A06", "Galaxy A05s", "Galaxy A05", "Galaxy A04s", "Galaxy A04", "Galaxy A03s", "Galaxy A03", "Galaxy A02s",
        ],
      },
      {
        name: "Galaxy Z",
        models: [
          "Galaxy Z Fold8 Ultra", "Galaxy Z Fold8", "Galaxy Z Flip8", "Galaxy Z Fold7", "Galaxy Z Flip7", "Galaxy Z Flip7 FE",
          "Galaxy Z Fold6", "Galaxy Z Flip6", "Galaxy Z Fold5", "Galaxy Z Flip5", "Galaxy Z Fold4", "Galaxy Z Flip4", "Galaxy Z Fold3", "Galaxy Z Flip3",
        ],
      },
      { name: "Galaxy Note", models: ["Galaxy Note20 Ultra", "Galaxy Note20", "Galaxy Note10+", "Galaxy Note10", "Galaxy Note9", "Galaxy Note8"] },
    ],
  },
  {
    id: "google",
    name: "Google Pixel",
    prefix: "Google",
    groups: [
      {
        name: "",
        models: [
          "Pixel 11 Pro Fold", "Pixel 11 Pro XL", "Pixel 11 Pro", "Pixel 11",
          "Pixel 10 Pro Fold", "Pixel 10 Pro XL", "Pixel 10 Pro", "Pixel 10", "Pixel 10a",
          "Pixel 9 Pro Fold", "Pixel 9 Pro XL", "Pixel 9 Pro", "Pixel 9", "Pixel 9a",
          "Pixel 8 Pro", "Pixel 8", "Pixel 8a", "Pixel Fold", "Pixel 7 Pro", "Pixel 7", "Pixel 7a",
          "Pixel 6 Pro", "Pixel 6", "Pixel 6a", "Pixel 5", "Pixel 5a", "Pixel 4a",
        ],
      },
    ],
  },
  {
    id: "motorola",
    name: "Motorola",
    prefix: "Motorola",
    groups: [
      {
        name: "",
        models: [
          "Razr Ultra", "Razr+", "Razr", "Edge (2026)", "Edge (2025)", "Edge (2024)", "Edge (2023)", "Edge+",
          "Moto G Stylus", "Moto G Power", "Moto G Play", "Moto G 5G", "Moto G", "Moto E",
        ],
      },
    ],
  },
  {
    id: "tecno",
    name: "Tecno",
    prefix: "Tecno",
    groups: [
      { name: "Spark", models: ["Spark 50", "Spark 40 Pro+", "Spark 40 Pro", "Spark 40", "Spark 30 Pro", "Spark 30", "Spark 20 Pro+", "Spark 20 Pro", "Spark 20", "Spark 10 Pro", "Spark 10", "Spark 8"] },
      { name: "Camon", models: ["Camon 50 Pro", "Camon 50", "Camon 40 Premier", "Camon 40 Pro", "Camon 40", "Camon 30 Premier", "Camon 30 Pro", "Camon 30", "Camon 20 Pro", "Camon 20", "Camon 19"] },
      { name: "Pova", models: ["Pova 7", "Pova 6 Pro", "Pova 6", "Pova 5 Pro", "Pova 5"] },
      { name: "Pop", models: ["Pop 10", "Pop 9", "Pop 8", "Pop 7"] },
      { name: "Phantom", models: ["Phantom V Fold2", "Phantom V Flip2", "Phantom V Fold", "Phantom V Flip", "Phantom X2"] },
    ],
  },
  {
    id: "infinix",
    name: "Infinix",
    prefix: "Infinix",
    groups: [
      { name: "Hot", models: ["Hot 70", "Hot 60 Pro+", "Hot 60 Pro", "Hot 60", "Hot 60i", "Hot 50 Pro+", "Hot 50 Pro", "Hot 50", "Hot 50i", "Hot 40 Pro", "Hot 40", "Hot 40i", "Hot 30", "Hot 30i", "Hot 20"] },
      { name: "Note", models: ["Note 60 Ultra", "Note 60 Pro", "Note 60", "Note 50 Pro+", "Note 50 Pro", "Note 50", "Note 40 Pro+", "Note 40 Pro", "Note 40", "Note 30 Pro", "Note 30"] },
      { name: "Smart", models: ["Smart 10", "Smart 9", "Smart 8", "Smart 7"] },
      { name: "Zero", models: ["Zero Flip", "Zero 40", "Zero 30"] },
    ],
  },
  { id: "itel", name: "itel", prefix: "itel", groups: [{ name: "", models: ["City 200", "City 100", "Power 80", "Power 70", "S25 Ultra", "S25", "S24", "S23+", "S23", "P65", "P55", "A90", "A80", "A70", "A60s"] }] },
  {
    id: "xiaomi",
    name: "Xiaomi / Redmi",
    prefix: "",
    groups: [
      { name: "Redmi", models: ["Redmi Note 15 Pro", "Redmi Note 15", "Redmi Note 14 Pro", "Redmi Note 14", "Redmi Note 13 Pro", "Redmi Note 13", "Redmi Note 12", "Redmi Note 11", "Redmi 15", "Redmi 15C", "Redmi 14C", "Redmi 13", "Redmi 13C", "Redmi 12", "Redmi 12C", "Redmi 10", "Redmi A5", "Redmi A3"] },
      { name: "Xiaomi", models: ["Xiaomi 15 Ultra", "Xiaomi 15", "Xiaomi 15T Pro", "Xiaomi 15T", "Xiaomi 14 Ultra", "Xiaomi 14", "Xiaomi 14T", "Xiaomi 13", "Xiaomi 13T"] },
      { name: "Poco", models: ["Poco F7", "Poco X7 Pro", "Poco X7", "Poco X6 Pro", "Poco M7 Pro", "Poco C75"] },
    ],
  },
  { id: "huawei", name: "Huawei", prefix: "Huawei", groups: [{ name: "", models: ["Pura 80", "Pura 70", "Mate 60 Pro", "P60 Pro", "P50 Pro", "P40 Pro", "P40 Lite", "P30 Pro", "P30", "P30 Lite", "P20 Pro", "P20 Lite", "Nova 13", "Nova 12", "Nova 11", "Nova 9", "Y9", "Y7"] }] },
  { id: "oneplus", name: "OnePlus", prefix: "OnePlus", groups: [{ name: "", models: ["15", "13", "13R", "12", "12R", "11", "10 Pro", "9 Pro", "9", "Open", "Nord N30", "Nord N20", "Nord N200"] }] },
  { id: "oppo", name: "Oppo", prefix: "Oppo", groups: [{ name: "", models: ["Find X9", "Find X8", "Reno 14", "Reno 13", "Reno 12", "Reno 11", "A5", "A3", "A78", "A58", "A38", "A18"] }] },
  { id: "nokia", name: "Nokia", prefix: "Nokia", groups: [{ name: "", models: ["G60", "G42", "G22", "C32", "C22", "C12", "235", "225", "150", "110", "105"] }] },
];

/** "Another brand" in the first list. */
export const OTHER_BRAND = "other";

/** What is sent for a model of a brand: "iPhone 13", "Samsung Galaxy S24". */
export function phoneWords(brand: PhoneBrand, model: string): string {
  return brand.prefix ? `${brand.prefix} ${model}` : model;
}

/**
 * What the two lists show for the words kept in the form:
 *  - brand "" : nothing chosen yet;
 *  - model "" : only the brand is known ("I don't know the model");
 *  - typed: the phone is not in the list, the words are the customer's.
 */
export type PhoneChoice = { brand: string; model: string; typed: boolean };

const same = (text: string) => text.toLowerCase().replace(/[^a-z0-9+]/g, "");

/** Reads kept or typed words back: "iphone 13" finds the iPhone 13; unknown words stay as typed. */
export function readPhone(words: string): PhoneChoice {
  const key = same(words);
  if (!key) return { brand: "", model: "", typed: false };
  for (const brand of PHONE_BRANDS) {
    if (key === same(brand.name)) return { brand: brand.id, model: "", typed: false };
    for (const group of brand.groups) {
      for (const model of group.models) {
        if (key === same(phoneWords(brand, model)) || (brand.id !== "oneplus" && brand.id !== "nokia" && key.length >= 5 && key === same(model))) {
          return { brand: brand.id, model, typed: false };
        }
      }
    }
  }
  const brand = PHONE_BRANDS.find((b) => key.startsWith(same(b.prefix || b.groups[0].models[0].split(" ")[0])));
  return { brand: brand?.id ?? OTHER_BRAND, model: "", typed: true };
}
