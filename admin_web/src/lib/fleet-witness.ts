/**
 * A driver's witness (docs/FLEET.md section 19): the person who comes with a
 * new driver and vouches for them. Mirrors
 * my_flutter_app/functions/fleet_witness.js; both read
 * functions/test/fixtures/fleet-witness-cases.json.
 */

export const WITNESS_RELATIONS = ["family", "friend", "coworker", "other"] as const;
export const WITNESS_ID_TYPES = ["driver_license", "state_id", "passport", "tlc_license", "other"] as const;

export type WitnessRelation = (typeof WITNESS_RELATIONS)[number];
export type WitnessIdType = (typeof WITNESS_ID_TYPES)[number];
export type WitnessPart = "name" | "phone" | "relation" | "address" | "idType" | "idNumber";

export type Witness = {
  name: string;
  phone: string;
  relation: WitnessRelation | "";
  address: { line1: string; city: string; state: string; zip: string };
  idType: WitnessIdType | "";
  idNumber: string;
};

/** English labels; the French ones are in french-dom.ts. */
export const WITNESS_RELATION_LABELS: Record<WitnessRelation, string> = {
  family: "Family member",
  friend: "Friend",
  coworker: "Co-worker",
  other: "Other",
};

export const WITNESS_ID_TYPE_LABELS: Record<WitnessIdType, string> = {
  driver_license: "Driver's license",
  state_id: "State ID",
  passport: "Passport",
  tlc_license: "TLC licence",
  other: "Other ID",
};

/** What the form says for each missing part, in form order. */
export const WITNESS_PART_MESSAGES: Record<WitnessPart, string> = {
  name: "Enter the witness's full name.",
  phone: "Enter the witness's phone number with its area code.",
  relation: "Choose how the witness knows the driver.",
  address: "Enter the witness's street, city and state.",
  idType: "Choose the kind of ID the witness showed.",
  idNumber: "Enter the number on the witness's ID.",
};

export const WITNESS_SAME_MESSAGE = "The witness cannot be the driver. Enter another person's phone number.";

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** A phone as the Fleet stores it (E.164, US by default). */
export function witnessPhone(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

/** The witness as typed, trimmed and cut to size; unknown pick-list values become "". */
export function normalizeWitness(raw: unknown): Witness {
  const w = record(raw);
  const a = record(w.address);
  const relation = text(w.relation, 20);
  const idType = text(w.idType, 20);
  return {
    name: text(w.name, 120),
    phone: witnessPhone(w.phone),
    relation: (WITNESS_RELATIONS as readonly string[]).includes(relation) ? (relation as WitnessRelation) : "",
    address: { line1: text(a.line1, 160), city: text(a.city, 80), state: text(a.state, 40), zip: text(a.zip, 12) },
    idType: (WITNESS_ID_TYPES as readonly string[]).includes(idType) ? (idType as WitnessIdType) : "",
    idNumber: text(w.idNumber, 40),
  };
}

export function witnessIsBlank(w: Witness): boolean {
  return !w.name && !w.phone && !w.relation && !w.idType && !w.idNumber &&
    !w.address.line1 && !w.address.city && !w.address.state && !w.address.zip;
}

/** The required parts still missing, in form order. The ZIP is optional. */
export function witnessMissing(w: Witness): WitnessPart[] {
  const missing: WitnessPart[] = [];
  if (!w.name) missing.push("name");
  if (w.phone.replace(/\D/g, "").length < 8) missing.push("phone");
  if (!w.relation) missing.push("relation");
  if (!w.address.line1 || !w.address.city || !w.address.state) missing.push("address");
  if (!w.idType) missing.push("idType");
  if (!w.idNumber) missing.push("idNumber");
  return missing;
}

export type WitnessDecision =
  | { action: "keep" }
  | { action: "save"; witness: Witness }
  | { action: "refuse"; reason: "fleet_witness_required"; missing: WitnessPart[] }
  | { action: "refuse"; reason: "fleet_witness_same" };

/**
 * What saving a driver does with the witness (the server decides the same
 * way): required and complete for a new driver; an old driver may stay
 * without one; a witness on file is never emptied; never the driver.
 */
export function witnessDecision(
  raw: unknown,
  ctx: { adding: boolean; driverPhone: string; hasWitness: boolean },
): WitnessDecision {
  if (raw === undefined || raw === null) return { action: "keep" };
  const witness = normalizeWitness(raw);
  if (witnessIsBlank(witness)) {
    if (!ctx.adding && !ctx.hasWitness) return { action: "keep" };
    return { action: "refuse", reason: "fleet_witness_required", missing: witnessMissing(witness) };
  }
  const missing = witnessMissing(witness);
  if (missing.length) return { action: "refuse", reason: "fleet_witness_required", missing };
  if (ctx.driverPhone && witness.phone === ctx.driverPhone) return { action: "refuse", reason: "fleet_witness_same" };
  return { action: "save", witness };
}

/** The sentence the form shows for a refused witness: the first missing part. */
export function witnessRefusalMessage(decision: WitnessDecision): string {
  if (decision.action !== "refuse") return "";
  if (decision.reason === "fleet_witness_same") return WITNESS_SAME_MESSAGE;
  return WITNESS_PART_MESSAGES[decision.missing[0] ?? "name"];
}

/** The driver page's witness facts; null when the driver has none on file. */
export function witnessSummary(raw: unknown): {
  name: string;
  relation: string;
  phone: string;
  address: string;
  idLabel: string;
  idNumber: string;
} | null {
  const w = normalizeWitness(raw);
  if (!w.name) return null;
  return {
    name: w.name,
    relation: w.relation ? WITNESS_RELATION_LABELS[w.relation] : "",
    phone: w.phone,
    address: [w.address.line1, w.address.city, w.address.state, w.address.zip].filter(Boolean).join(", "),
    idLabel: w.idType ? WITNESS_ID_TYPE_LABELS[w.idType] : "",
    idNumber: w.idNumber,
  };
}
