/**
 * "What is inside?" on an air package (docs/PACKAGE_INSIDE.md).
 *
 * Air prices two ways (owner, 2026-12-18): phones and other electronics on
 * the price the customer paid for them, everything else by weight at
 * drop-off. So an air "something else" says what is inside as picks:
 * electronics with how many and the price paid for one, the rest as plain
 * picks (weighed), "Other" with a few words, and an optional weight the
 * customer may know so the business can price before drop-off.
 *
 * Facts only, never a price of ours. Not freight_contents.js: that is the
 * freight booking's declaration (categories + payback table, no price paid).
 *
 * Mirrored by admin_web/src/lib/package-inside.ts and
 * my_flutter_app/lib/services/package_inside.dart.
 */

const ELECTRONICS = Object.freeze(["phone", "laptop", "tablet", "electronics"]);
const GOODS = Object.freeze(
    ["clothes", "shoes", "food", "beauty", "medicine", "other"]);

// The money a price paid is in: dollars unless the row says GNF (a phone
// bought in Conakry). USD is never stored (absent = USD, as before).
const PAID_CURRENCIES = Object.freeze(["USD", "GNF"]);

const LABELS = Object.freeze({
  phone: {en: "Phone", fr: "Téléphone"},
  laptop: {en: "Laptop", fr: "Ordinateur portable"},
  tablet: {en: "Tablet", fr: "Tablette"},
  electronics: {en: "Other electronics", fr: "Autre électronique"},
  clothes: {en: "Clothes", fr: "Vêtements"},
  shoes: {en: "Shoes", fr: "Chaussures"},
  food: {en: "Food", fr: "Nourriture"},
  beauty: {en: "Beauty products", fr: "Produits de beauté"},
  medicine: {en: "Medicine", fr: "Médicaments"},
  other: {en: "Other", fr: "Autre"},
});

const INSIDE_LIMIT = Object.freeze({
  QUANTITY: 50,
  // $100,000 for one item: far above any phone, below a typo of extra zeros.
  PAID_CENTS: 10000000,
  // The same idea in Guinean francs (Guinea -> USA, docs/GUINEA_TO_USA.md
  // §9.2): 1,000,000,000 GNF, kept as hundredths like every paidCents.
  PAID_CENTS_GNF: 100000000000,
  OTHER_TEXT: 60,
  // "Which one?" under a phone, laptop or tablet (owner 2026-12-18): optional.
  MODEL_TEXT: 40,
  WEIGHT_LB: 2000,
  WEIGHT_KG: 900,
});

// New or second hand (owner 2026-12-19). The website and the app require it;
// an app from before it does not send it, so a missing one is not an error.
const CONDITIONS = Object.freeze({
  new: {en: "new", fr: "état neuf"},
  used: {en: "second hand", fr: "d’occasion"},
});

/**
 * @param {*} value Any value.
 * @param {number} max Longest kept.
 * @return {string} Trimmed text, cut to max.
 */
function words(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Whether what was typed as the model is only the price again ("1300" under a
 * phone bought for $1,300). App 1.0.45 and older ask "Which one?" in a free
 * box and customers put the price there (R-7GHKT, 2026-12-21). A short number
 * that is not the price stays: "13" is how people say iPhone 13.
 *
 * @param {string} model The cleaned model.
 * @param {number} paidCents The price paid for one, in hundredths.
 * @return {boolean}
 */
function modelIsPrice(model, paidCents) {
  const bare = model.replace(/USD|GNF|dollars?|[$\s]/gi, "")
      .replace(/[.,](\d{1,2})$/, ".$1").replace(/[.,](?=\d{3})/g, "");
  return /^\d+(\.\d{1,2})?$/.test(bare) &&
    Math.round(Number(bare) * 100) === paidCents;
}

/**
 * A weight the customer typed (a number or "10,5"), to a tenth.
 *
 * @param {*} raw The typed weight: {value, unit}.
 * @return {object} {weight: {value, unit} or null, error}.
 */
function cleanWeight(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return {weight: null, error: ""};
  }
  const unit = raw && raw.unit === "kg" ? "kg" : "lb";
  const typed = raw && typeof raw === "object" ? raw.value : raw;
  if (typed === undefined || typed === null || String(typed).trim() === "") {
    return {weight: null, error: ""};
  }
  const text = String(typed).trim().replace(",", ".");
  const value = /^\d+(\.\d+)?$/.test(text) ?
    Math.round(Number(text) * 10) / 10 : NaN;
  const max = unit === "kg" ? INSIDE_LIMIT.WEIGHT_KG : INSIDE_LIMIT.WEIGHT_LB;
  if (!(value >= 0.1 && value <= max)) {
    return {weight: null,
      error: unit === "kg" ? "weight_kg_invalid" : "weight_invalid"};
  }
  return {weight: {value, unit}, error: ""};
}

/**
 * What a client sent as `inside`, cleaned. Absent is not an error here: a
 * client from before this existed (app 1.0.43) sends a description only.
 *
 * @param {*} raw What the client sent: electronics [{id, quantity,
 *   paidCents, model?, condition?}], goods [id], otherText,
 *   weight {value, unit}.
 * @return {object} {inside: the cleaned inside or null, errors}.
 */
function cleanInside(raw) {
  const errors = [];
  const add = (code) => {
    if (!errors.includes(code)) errors.push(code);
  };
  if (raw === undefined || raw === null) return {inside: null, errors};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return {inside: null, errors: ["inside_invalid"]};
  }
  const electronics = [];
  const elecRaw = Array.isArray(raw.electronics) ? raw.electronics : [];
  if (elecRaw.length > ELECTRONICS.length) add("inside_invalid");
  for (const row of elecRaw.slice(0, ELECTRONICS.length)) {
    const id = words(row?.id, 20);
    if (!ELECTRONICS.includes(id) || electronics.some((e) => e.id === id)) {
      add("inside_invalid");
      continue;
    }
    const quantity = Number(row?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 ||
        quantity > INSIDE_LIMIT.QUANTITY) {
      add("inside_quantity_invalid");
      continue;
    }
    const currencyTyped = words(row?.currency, 10).toUpperCase() || "USD";
    if (!PAID_CURRENCIES.includes(currencyTyped)) {
      add("inside_invalid");
      continue;
    }
    const paid = row?.paidCents;
    if (paid === undefined || paid === null || paid === "") {
      add("inside_paid_required");
      continue;
    }
    const most = currencyTyped === "GNF" ? INSIDE_LIMIT.PAID_CENTS_GNF :
      INSIDE_LIMIT.PAID_CENTS;
    if (!Number.isInteger(paid) || paid < 1 || paid > most) {
      add("inside_paid_invalid");
      continue;
    }
    const modelTyped = String(row?.model ?? "").trim();
    if (modelTyped.length > INSIDE_LIMIT.MODEL_TEXT) {
      add("text_too_long");
      continue;
    }
    const modelRead = words(modelTyped, INSIDE_LIMIT.MODEL_TEXT);
    const model = modelIsPrice(modelRead, paid) ? "" : modelRead;
    // A phone, tablet or laptop is priced on its model: without it the
    // business cannot answer (R-XNVZF, owner 2026-12-21). A brand alone
    // ("Samsung") is enough; the price typed again ("1300") is not.
    if (!model && NEEDS_MODEL.includes(id)) {
      add("inside_model_required");
      continue;
    }
    const condition = words(row?.condition, 10);
    if (condition && !Object.hasOwn(CONDITIONS, condition)) {
      add("inside_condition_invalid");
      continue;
    }
    electronics.push({id, quantity, paidCents: paid,
      ...(currencyTyped === "GNF" ? {currency: "GNF"} : {}),
      ...(model ? {model} : {}), ...(condition ? {condition} : {})});
  }
  const goods = [];
  const goodsRaw = Array.isArray(raw.goods) ? raw.goods : [];
  if (goodsRaw.length > GOODS.length) add("inside_invalid");
  for (const value of goodsRaw.slice(0, GOODS.length)) {
    const id = words(value, 20);
    if (!GOODS.includes(id) || goods.includes(id)) {
      add("inside_invalid");
      continue;
    }
    goods.push(id);
  }
  const otherTyped = String(raw.otherText ?? "").trim();
  if (otherTyped.length > INSIDE_LIMIT.OTHER_TEXT) add("text_too_long");
  const otherText = goods.includes("other") ?
    words(otherTyped, INSIDE_LIMIT.OTHER_TEXT) : "";
  if (goods.includes("other") && !otherText) add("inside_other_required");
  const {weight, error} = cleanWeight(raw.weight);
  if (error) add(error);
  if (electronics.length === 0 && goods.length === 0 &&
      !errors.some((code) => code.startsWith("inside_"))) {
    add("inside_empty");
  }
  if (errors.length > 0) return {inside: null, errors};
  return {
    inside: {
      electronics,
      goods,
      ...(otherText ? {otherText} : {}),
      ...(weight ? {weight} : {}),
    },
    errors,
  };
}

/**
 * @param {number} cents Whole cents.
 * @return {string} "$900" or "$12.50".
 */
function dollars(cents) {
  const whole = cents % 100 === 0;
  const value = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  return `$${value}`;
}

/**
 * A price paid in its own money: "$900" or "8,000,000 GNF" ("8 000 000 GNF"
 * in French; francs have no hundredths).
 *
 * @param {object} row An electronics row {paidCents, currency?}.
 * @param {string} lang "en" | "fr".
 * @return {string}
 */
function paidText(row, lang) {
  if (row.currency !== "GNF") return dollars(row.paidCents);
  const francs = Math.round(row.paidCents / 100);
  const grouped = String(francs).replace(/\B(?=(\d{3})+(?!\d))/g,
      lang === "fr" ? " " : ",");
  return `${grouped} GNF`;
}

// The longest description a piece keeps (LIMIT.DESCRIPTION in
// package_requests.js); the summary fits itself so nothing cuts it later.
const SUMMARY_MAX = 120;

// Priced on the model, so the business is told when it is missing.
const NEEDS_MODEL = Object.freeze(["phone", "laptop", "tablet"]);
const NO_MODEL = Object.freeze({
  en: "model not given", fr: "modèle non précisé"});

/**
 * The words a business reads where it reads a description: "Phone (iPhone
 * 13), bought for $900 · Clothes, Shoes · about 40 lb". In the customer's
 * language, like any description the customer types. Too long, it drops the
 * last items ("…") and never the weight or its unit: "about 2.2" without lb
 * or kg is a different price (R-7GHKT, 2026-12-21). The request itself still
 * lists every item from `inside`.
 *
 * @param {object|null} inside A cleaned inside.
 * @param {string} lang "en" | "fr".
 * @return {string} At most SUMMARY_MAX characters.
 */
function insideSummary(inside, lang) {
  if (!inside) return "";
  const fr = lang === "fr";
  const label = (id) => (LABELS[id] || LABELS.other)[fr ? "fr" : "en"];
  const items = [];
  for (const row of inside.electronics || []) {
    const model = row.model ||
      (NEEDS_MODEL.includes(row.id) ? NO_MODEL[fr ? "fr" : "en"] : "");
    const kind = model ? `${label(row.id)} (${model})` : label(row.id);
    const state = CONDITIONS[row.condition];
    const name = `${row.quantity > 1 ? `${row.quantity} × ${kind}` : kind}${
      state ? `, ${state[fr ? "fr" : "en"]}` : ""}`;
    const paid = paidText(row, lang);
    items.push({sep: " · ", words: fr ?
      `${name}, acheté${row.quantity > 1 ? "s" : ""} ${paid}${
        row.quantity > 1 ? " chacun" : ""}` :
      `${name}, bought for ${paid}${row.quantity > 1 ? " each" : ""}`});
  }
  (inside.goods || []).forEach((id, index) => items.push({
    sep: index === 0 ? " · " : ", ",
    words: id === "other" && inside.otherText ? inside.otherText : label(id)}));
  let weight = "";
  if (inside.weight) {
    const value = fr ? String(inside.weight.value).replace(".", ",") :
      String(inside.weight.value);
    weight = `${fr ? "environ" : "about"} ${value} ${inside.weight.unit}`;
  }
  const line = (kept) => {
    const said = kept.map((item, index) =>
      `${index === 0 ? "" : item.sep}${item.words}`).join("") +
      (kept.length < items.length ? "…" : "");
    return [said, weight].filter(Boolean).join(" · ");
  };
  let count = items.length;
  while (count > 1 && line(items.slice(0, count)).length > SUMMARY_MAX) {
    count -= 1;
  }
  const said = line(items.slice(0, count));
  if (said.length <= SUMMARY_MAX) return said;
  // One very long item (a 40-letter model, francs): it is cut, not the weight.
  const tail = weight ? ` · ${weight}` : "";
  return `${items[0].words.slice(0, SUMMARY_MAX - tail.length - 1)}…${tail}`;
}

module.exports = {
  ELECTRONICS,
  GOODS,
  LABELS,
  INSIDE_LIMIT,
  PAID_CURRENCIES,
  CONDITIONS,
  SUMMARY_MAX,
  modelIsPrice,
  cleanInside,
  paidText,
  insideSummary,
};
