/**
 * Package labels as data, for the console to draw and print itself on the
 * 4 x 6 in Phomemo PM-241 label printer (`pm241.ts`, `package-label-canvas.ts`).
 *
 * Two halves, both mirrors of the app's `lib/services/package_labels.dart`
 * (read that file's header for the label rules - they are the same here):
 *
 *   - the CONTRACT of the `getPackageLabels` callable: the request, and the
 *     tolerant reading of its answer (`packageLabelSetFromResponse`);
 *   - the LAYOUT (`layoutPackageLabel`): where the QR and every line of text
 *     sit, in millimetres, for a label of any size. The QR of the public
 *     tracking link (error correction H) on top, the code large in
 *     monospace ("CL-K7M4P2 · 1 of 3" when a line is several pieces), what
 *     the piece is (VIN for a car), TO / POUR the receiver and phone,
 *     FROM / DE the sender and phone, where it goes and its size, and a
 *     footer with the business and the container. NEVER the price.
 *
 * A long name is cut with "…"; the code and the phone numbers are printed
 * whole (a smaller font, never fewer digits): whoever holds the package has
 * to be able to call. Pure - no DOM, no Firebase - so `package-labels.test.ts`
 * runs it directly.
 */

// ---------------------------------------------------------------------------
// Sizes.
// ---------------------------------------------------------------------------

export type LabelSize = { widthMm: number; heightMm: number };

/**
 * What a PM-241 prints on a 4 x 6 in label: 800 x 1180 dots (100 x 147.5 mm
 * at 8 dots per millimetre), placed on the label by the printer. The same
 * size the app calls `4x6pm241`.
 */
export const PM241_LABEL_SIZE: LabelSize = { widthMm: 100, heightMm: 147.5 };

/** One request names at most this many lines (the server's limit). */
export const PACKAGE_LABELS_MAX_LINES = 100;

/** The label printer prints one label per piece (a pickup, a torn label). */
export const PACKAGE_LABEL_COPIES_PRINTER = 1;

// ---------------------------------------------------------------------------
// The callable.
// ---------------------------------------------------------------------------

/**
 * The `getPackageLabels` payload: a whole container, one line on it
 * (`lineId`), or - with no `containerId`, for packages still waiting for one -
 * the lines by id (`lineIds`, else the one `lineId`; at most 100). `copies`
 * is one or two labels per piece.
 */
export function packageLabelsRequest(input: {
  businessId: string;
  containerId?: string;
  lineId?: string;
  lineIds?: readonly string[];
  copies?: number;
}): Record<string, unknown> {
  const container = clean(input.containerId, 200);
  const lineId = clean(input.lineId, 200);
  const ids = [...new Set([...(input.lineIds ?? []), lineId].map((id) => clean(id, 200)).filter(Boolean))].slice(0, PACKAGE_LABELS_MAX_LINES);
  return {
    businessId: clean(input.businessId, 200),
    containerId: container,
    copies: (input.copies ?? PACKAGE_LABEL_COPIES_PRINTER) === 1 ? 1 : 2,
    ...(!container && ids.length ? { lineIds: ids } : {}),
    ...(container && lineId ? { lineId } : {}),
  };
}

function clean(value: unknown, max: number): string {
  const text = value === null || value === undefined ? "" : String(value).trim();
  return text.length > max ? text.slice(0, max) : text;
}

function positive(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.round(value) : fallback;
}

/** The host the public tracking page lives on (what the QR opens). */
export const PACKAGE_LINK_HOST = "customer.laawoldigital.com";

/** The link a label's QR holds when the server sent none: `/t/<code>`. */
export function packageTrackingLink(code: string): string {
  return `https://${PACKAGE_LINK_HOST}/t/${code.trim().toUpperCase()}`;
}

/** One printed label, as the server describes it. */
export type PackageLabel = {
  code: string;
  /** The public tracking link the QR holds. */
  link: string;
  what: string;
  vin: string;
  packageNumber: number;
  packageCount: number;
  receiver: string;
  receiverPhone: string;
  sender: string;
  senderPhone: string;
  destination: string;
  size: string;
  /** Destination and size together ("Guinea · 40 × 30 × 20 in"). */
  place: string;
};

/** Tolerant: a missing link is the one the code would have; a missing place is built from destination and size. */
export function packageLabelFromRow(row: Record<string, unknown>): PackageLabel {
  const code = clean(row.code, 40).toUpperCase();
  const link = clean(row.link, 300);
  const destination = clean(row.destination, 120);
  const size = clean(row.size, 80);
  const place = clean(row.place, 200);
  const count = positive(row.packageCount, 1);
  const number = positive(row.packageNumber, 1);
  return {
    code,
    link: link || packageTrackingLink(code),
    what: clean(row.what, 120),
    vin: clean(row.vin, 17),
    packageNumber: number > count ? count : number,
    packageCount: count,
    receiver: clean(row.receiver, 120),
    receiverPhone: clean(row.receiverPhone, 40),
    sender: clean(row.sender, 120),
    senderPhone: clean(row.senderPhone, 40),
    destination,
    size,
    place: place || [destination, size].filter(Boolean).join(" · "),
  };
}

/** What `getPackageLabels` answers: every label in print order, and what the footer says. */
export type PackageLabelSet = {
  labels: PackageLabel[];
  /** The container's number (or name); empty for waiting packages. */
  reference: string;
  hasContainer: boolean;
  businessName: string;
  businessPhone: string;
  /**
   * The business's black-and-white logo for labels, a PNG data URI; "" when
   * it has none (docs/LABEL_LOGO.md). With one, the label is laid out with
   * the logo across the top (`layoutPackageLabel` `logoAspect`).
   */
  labelLogo: string;
};

/** A label logo the drawers accept: a PNG data URI, else "". */
export function cleanLabelLogo(value: unknown): string {
  return typeof value === "string" && value.startsWith("data:image/png;base64,") && value.length < 400_000 ? value : "";
}

/** Reads the callable's answer. A label without a code is left out. */
export function packageLabelSetFromResponse(data: unknown): PackageLabelSet {
  const map = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const raw = Array.isArray(map.labels) ? map.labels : [];
  const labels: PackageLabel[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const label = packageLabelFromRow(row as Record<string, unknown>);
    if (label.code) labels.push(label);
  }
  return {
    labels,
    reference: clean(map.reference, 120),
    hasContainer: map.hasContainer === true,
    businessName: clean(map.businessName, 160),
    businessPhone: clean(map.businessPhone, 40),
    labelLogo: cleanLabelLogo(map.labelLogo),
  };
}

// ---------------------------------------------------------------------------
// The layout.
// ---------------------------------------------------------------------------

/** The parts of a label, top to bottom. */
export type PackageLabelPart =
  | "code"
  | "what"
  | "vin"
  | "toCaption"
  | "receiver"
  | "receiverPhone"
  | "fromCaption"
  | "sender"
  | "senderPhone"
  | "place"
  | "footer"
  | "reference";

export type PackageLabelAlign = "left" | "center" | "right";

/** The two captions are printed in both languages at once: the readers may read either. */
export const PACKAGE_LABEL_TO_CAPTION = "TO / POUR";
export const PACKAGE_LABEL_FROM_CAPTION = "FROM / DE";

/** The footer's name when the business has none on file. */
export const PACKAGE_LABEL_DEFAULT_BUSINESS = "Laawol Digital";

/** The parts that are never cut: shrunk to fit instead. */
export const PACKAGE_LABEL_WHOLE_PARTS: ReadonlySet<PackageLabelPart> = new Set<PackageLabelPart>([
  "code",
  "vin",
  "receiverPhone",
  "senderPhone",
  "reference",
]);

/** One line of text on the label: its box (mm from the top-left) and its font size (mm, the em size). */
export type PackageLabelText = {
  part: PackageLabelPart;
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fontMm: number;
  bold: boolean;
  mono: boolean;
  align: PackageLabelAlign;
  /** Printed whole, never cut. */
  whole: boolean;
};

/** Where everything sits on one label. */
export type PackageLabelLayout = {
  size: LabelSize;
  margin: number;
  /** The QR's square, quiet zone included (mm). */
  qrLeft: number;
  qrTop: number;
  qrSide: number;
  link: string;
  texts: PackageLabelText[];
  /** The thin line above the footer; null when there is none. */
  ruleTop: number | null;
  /** The business's logo box across the top (mm); null on a label without one. */
  logo: { left: number; top: number; width: number; height: number } | null;
  /** The thick line under the logo; null when there is no logo. */
  headRuleTop: number | null;
};

/** The footer rule's thickness and the white modules kept around the QR. */
export const PACKAGE_LABEL_RULE_MM = 0.25;
/** The line under a logo, and the logo's largest height (mm). */
export const PACKAGE_LABEL_HEAD_RULE_MM = 0.75;
export const PACKAGE_LABEL_LOGO_MAX_MM = 24;
export const PACKAGE_LABEL_QUIET_MODULES = 2;

// Glyph advance as a share of the font size: a fixed-width face is about 0.6;
// the sans estimate sits a little above Helvetica Bold's average so a line
// judged to fit does. The renderer still shrinks anything wider.
const MONO_ADVANCE = 0.6;
const SANS_ADVANCE = 0.64;
const LINE_HEIGHT = 1.18;

/** The width `text` takes at `fontMm`, estimated (mm). */
export function estimatePackageTextWidth(text: string, fontMm: number, mono = false): number {
  return Array.from(text).length * fontMm * (mono ? MONO_ADVANCE : SANS_ADVANCE);
}

/** `text` cut to `maxChars` characters with "…" when longer. */
export function ellipsizePackageText(text: string, maxChars: number): string {
  const runes = Array.from(text);
  if (runes.length <= maxChars) return text;
  if (maxChars <= 1) return "…";
  return `${runes.slice(0, maxChars - 1).join("").trimEnd()}…`;
}

/** The code line: the code, and which piece of the line this is - "CL-K7M4P2 · 1 of 3". */
export function packageLabelCodeLine(label: Pick<PackageLabel, "code" | "packageNumber" | "packageCount">): string {
  return label.packageCount > 1 ? `${label.code} · ${label.packageNumber} of ${label.packageCount}` : label.code;
}

/** The footer's left half: the business and its phone. */
export function packageLabelFooter(businessName: string, businessPhone: string): string {
  const name = businessName.trim() || PACKAGE_LABEL_DEFAULT_BUSINESS;
  const phone = businessPhone.trim();
  return phone ? `${name} · ${phone}` : name;
}

type Line = { part: PackageLabelPart; text: string; scale: number; mono: boolean; bold: boolean; gapBefore: boolean };

function line(part: PackageLabelPart, text: string, scale: number, extra: Partial<Pick<Line, "mono" | "bold" | "gapBefore">> = {}): Line {
  return { part, text, scale, mono: extra.mono ?? false, bold: extra.bold ?? true, gapBefore: extra.gapBefore ?? false };
}

/**
 * Lays out one label on `size`. The QR goes on top, as large as the label
 * allows while the text keeps a readable size; the text block follows, every
 * line sized from one unit so the parts keep their proportions; the footer
 * sits on the bottom edge.
 */
export type PackageLabelOptions = {
  size?: LabelSize;
  businessName?: string;
  businessPhone?: string;
  reference?: string;
  /**
   * The label logo's width / height. Given (and on a 4 x 6), the label is
   * laid out with the logo: `layoutPackageLabelWithLogo`.
   */
  logoAspect?: number;
};

export function layoutPackageLabel(label: PackageLabel, options: PackageLabelOptions = {}): PackageLabelLayout {
  const size = options.size ?? PM241_LABEL_SIZE;
  const w = size.widthMm;
  const h = size.heightMm;
  const big = w >= 90;
  const aspect = options.logoAspect ?? 0;
  if (big && Number.isFinite(aspect) && aspect > 0) return layoutPackageLabelWithLogo(label, { ...options, size, logoAspect: aspect });
  const margin = big ? 6.35 : Math.min(3, Math.max(1.2, Math.min(w, h) * 0.04));
  const innerW = w - 2 * margin;
  const innerH = h - 2 * margin;
  const gap = Math.max(0.5, innerH * 0.012);

  const code = packageLabelCodeLine(label);
  const hasTo = label.receiver !== "" || label.receiverPhone !== "";
  const hasFrom = label.sender !== "" || label.senderPhone !== "";
  const lines: Line[] = [line("code", code, 2.0, { mono: true })];
  if (label.what) lines.push(line("what", label.what, 1.1));
  if (label.vin) lines.push(line("vin", `VIN ${label.vin}`, 0.8, { mono: true, bold: false }));
  if (hasTo) lines.push(line("toCaption", PACKAGE_LABEL_TO_CAPTION, 0.55, { gapBefore: true }));
  if (label.receiver) lines.push(line("receiver", label.receiver, 1.3));
  if (label.receiverPhone) lines.push(line("receiverPhone", label.receiverPhone, 1.0));
  if (hasFrom) lines.push(line("fromCaption", PACKAGE_LABEL_FROM_CAPTION, 0.55, { gapBefore: true }));
  if (label.sender) lines.push(line("sender", label.sender, 1.0));
  if (label.senderPhone) lines.push(line("senderPhone", label.senderPhone, 0.95));
  if (label.place) lines.push(line("place", label.place, 0.85, { bold: false, gapBefore: true }));
  const footerScale = 0.6;

  // Height in "units" (one unit = the font size of a 1.0 line) and in mm.
  const units = lines.reduce((sum, l) => sum + l.scale * LINE_HEIGHT, 0) + footerScale * LINE_HEIGHT;
  const gaps = gap * (lines.filter((l) => l.gapBefore).length + 2) + PACKAGE_LABEL_RULE_MM;
  const uMax = big ? 4.6 : 4.2;
  const uMin = big ? 2.2 : 1.5;

  // The QR: 2.6 in on a 4 x 6, else 45 % of the height. It gives way to keep
  // the text readable, but not below a floor, and never past 60 % of what is
  // left after the gaps.
  const qrFloor = Math.min(innerW, big ? 50 : 30);
  let qr = big ? Math.min(innerW, 66.04) : Math.min(innerW, innerH * 0.45);
  const roomForText = innerH - uMin * units - gaps;
  if (qr > roomForText) qr = Math.max(Math.min(qrFloor, qr), roomForText);
  qr = Math.min(qr, (innerH - gaps) * 0.6);
  if (qr < 0) qr = 0;
  let u = (innerH - qr - gaps) / units;
  if (u > uMax) u = uMax;
  if (u < 0) u = 0;

  const texts: PackageLabelText[] = [];
  let y = margin + qr + gap;
  for (const l of lines) {
    if (l.gapBefore) y += gap;
    const nominal = l.scale * u;
    const whole = PACKAGE_LABEL_WHOLE_PARTS.has(l.part);
    const advance = l.mono ? MONO_ADVANCE : SANS_ADVANCE;
    let font = nominal;
    let text = l.text;
    if (whole) {
      const fit = innerW / (Math.max(1, Array.from(text).length) * advance);
      if (font > fit) font = fit;
    } else if (font > 0) {
      text = ellipsizePackageText(text, Math.floor(innerW / (font * advance)));
    }
    const height = nominal * LINE_HEIGHT;
    texts.push({ part: l.part, text, left: margin, top: y, width: innerW, height, fontMm: font, bold: l.bold, mono: l.mono, align: "center", whole });
    y += height;
  }

  const footTop = placeFooter(texts, { margin, innerW, innerH, font: footerScale * u }, options);

  return {
    size,
    margin,
    qrLeft: (w - qr) / 2,
    qrTop: margin,
    qrSide: qr,
    link: label.link,
    texts,
    ruleTop: footTop - gap / 2 - PACKAGE_LABEL_RULE_MM,
    logo: null,
    headRuleTop: null,
  };
}

/**
 * The label of a business with a logo (owner's pick B, 12/08/2026): the logo
 * centred across the top, a thick line, then the QR on the left with the code,
 * what it is and where it goes beside it, then TO / POUR and FROM / DE
 * centred, and the usual footer. The QR is smaller than on a plain label
 * (46 mm against 66 mm) but stays far above what a phone needs at error
 * correction H. 4 x 6 only.
 */
export function layoutPackageLabelWithLogo(label: PackageLabel, options: PackageLabelOptions & { size: LabelSize; logoAspect: number }): PackageLabelLayout {
  const size = options.size;
  const w = size.widthMm;
  const h = size.heightMm;
  const margin = 6.35;
  const innerW = w - 2 * margin;
  const innerH = h - 2 * margin;
  const gap = Math.max(0.5, innerH * 0.012);
  const texts: PackageLabelText[] = [];

  // The logo: as tall as it may be, never wider than 80 % of the label.
  const logoH = Math.min(PACKAGE_LABEL_LOGO_MAX_MM, (innerW * 0.8) / options.logoAspect);
  const logoW = logoH * options.logoAspect;
  const headRuleTop = margin + logoH + gap;

  // The QR on the left, the code and its words in a column beside it.
  const rowTop = headRuleTop + PACKAGE_LABEL_HEAD_RULE_MM + gap * 1.5;
  const qr = Math.min(46, innerW * 0.53);
  const colLeft = margin + qr + 2.5;
  const colW = innerW - qr - 2.5;
  // The code alone, so it prints big; which piece goes with what it is
  // ("Suitcase · 1 of 2").
  const piece = label.packageCount > 1 ? `${label.packageNumber} of ${label.packageCount}` : "";
  const what = [label.what, piece].filter(Boolean).join(" · ");
  const column: { part: PackageLabelPart; text: string; font: number; mono: boolean; bold: boolean }[] = [
    { part: "code", text: label.code, font: 6.2, mono: true, bold: true },
  ];
  if (what) column.push({ part: "what", text: what, font: 4.4, mono: false, bold: true });
  if (label.vin) column.push({ part: "vin", text: `VIN ${label.vin}`, font: 3.0, mono: true, bold: false });
  if (label.place) column.push({ part: "place", text: label.place, font: 3.4, mono: false, bold: false });
  const colH = column.reduce((sum, l) => sum + l.font * LINE_HEIGHT, 0) + gap * (column.length - 1);
  let y = rowTop + Math.max(0, (qr - colH) / 2);
  for (const l of column) {
    const whole = PACKAGE_LABEL_WHOLE_PARTS.has(l.part);
    const advance = l.mono ? MONO_ADVANCE : SANS_ADVANCE;
    let font = l.font;
    let text = l.text;
    if (whole) font = Math.min(font, colW / (Math.max(1, Array.from(text).length) * advance));
    else if (l.part === "what" && piece) {
      // Shrink first (not below 3 mm); then shorten the name, never "2 of 3".
      font = Math.max(3.0, Math.min(font, colW / (Math.max(1, Array.from(text).length) * advance)));
      const room = Math.floor(colW / (font * advance));
      if (Array.from(text).length > room) {
        text = label.what ? `${ellipsizePackageText(label.what, Math.max(1, room - piece.length - 3))} · ${piece}` : piece;
      }
    } else text = ellipsizePackageText(text, Math.floor(colW / (font * advance)));
    const height = l.font * LINE_HEIGHT;
    texts.push({ part: l.part, text, left: colLeft, top: y, width: colW, height, fontMm: font, bold: l.bold, mono: l.mono, align: "left", whole });
    y += height + gap;
  }

  // The people, centred under the row, sized from what is left.
  const hasTo = label.receiver !== "" || label.receiverPhone !== "";
  const hasFrom = label.sender !== "" || label.senderPhone !== "";
  const lines: Line[] = [];
  if (hasTo) lines.push(line("toCaption", PACKAGE_LABEL_TO_CAPTION, 0.55));
  if (label.receiver) lines.push(line("receiver", label.receiver, 1.3));
  if (label.receiverPhone) lines.push(line("receiverPhone", label.receiverPhone, 1.0));
  if (hasFrom) lines.push(line("fromCaption", PACKAGE_LABEL_FROM_CAPTION, 0.55, { gapBefore: hasTo }));
  if (label.sender) lines.push(line("sender", label.sender, 1.0));
  if (label.senderPhone) lines.push(line("senderPhone", label.senderPhone, 0.95));
  const footerScale = 0.6;
  const top = rowTop + qr + gap * 2;
  const units = lines.reduce((sum, l) => sum + l.scale * LINE_HEIGHT, 0) + footerScale * LINE_HEIGHT;
  const gaps = gap * (lines.filter((l) => l.gapBefore).length + 2) + PACKAGE_LABEL_RULE_MM;
  // A little larger than a plain label allows: the QR row leaves more room.
  const u = Math.max(0, Math.min(5.4, (margin + innerH - top - gaps) / units));
  y = top;
  for (const l of lines) {
    if (l.gapBefore) y += gap;
    const nominal = l.scale * u;
    const whole = PACKAGE_LABEL_WHOLE_PARTS.has(l.part);
    let font = nominal;
    let text = l.text;
    if (whole) font = Math.min(font, innerW / (Math.max(1, Array.from(text).length) * SANS_ADVANCE));
    else if (font > 0) text = ellipsizePackageText(text, Math.floor(innerW / (font * SANS_ADVANCE)));
    const height = nominal * LINE_HEIGHT;
    texts.push({ part: l.part, text, left: margin, top: y, width: innerW, height, fontMm: font, bold: l.bold, mono: false, align: "center", whole });
    y += height;
  }

  // The footer keeps a plain label's size, so the business's phone fits whole.
  const footTop = placeFooter(texts, { margin, innerW, innerH, font: footerScale * Math.min(u, 4.6) }, options);
  return {
    size,
    margin,
    qrLeft: margin,
    qrTop: rowTop,
    qrSide: qr,
    link: label.link,
    texts,
    ruleTop: footTop - gap / 2 - PACKAGE_LABEL_RULE_MM,
    logo: { left: (w - logoW) / 2, top: margin, width: logoW, height: logoH },
    headRuleTop,
  };
}

/**
 * The footer on the bottom edge: the business on the left, the container on
 * the right, whole. Adds both to `texts`; returns the footer's top (mm).
 */
function placeFooter(
  texts: PackageLabelText[],
  box: { margin: number; innerW: number; innerH: number; font: number },
  options: Pick<PackageLabelOptions, "businessName" | "businessPhone" | "reference">,
): number {
  const { margin, innerW, innerH } = box;
  const footFont = box.font;

  const footH = footFont * LINE_HEIGHT;
  const footTop = margin + innerH - footH;
  const ref = (options.reference ?? "").trim();
  let refW = 0;
  if (ref) {
    refW = Math.min(estimatePackageTextWidth(ref, footFont), innerW * 0.45);
    let refFont = footFont;
    const fit = refW / (Math.max(1, Array.from(ref).length) * SANS_ADVANCE);
    if (refFont > fit) refFont = fit;
    texts.push({
      part: "reference",
      text: ref,
      left: margin + innerW - refW,
      top: footTop,
      width: refW,
      height: footH,
      fontMm: refFont,
      bold: true,
      mono: false,
      align: "right",
      whole: true,
    });
  }
  const footW = innerW - (ref ? refW + 1.5 : 0);
  const footer = packageLabelFooter(options.businessName ?? "", options.businessPhone ?? "");
  texts.push({
    part: "footer",
    text: footFont > 0 ? ellipsizePackageText(footer, Math.floor(footW / (footFont * SANS_ADVANCE))) : footer,
    left: margin,
    top: footTop,
    width: footW,
    height: footH,
    fontMm: footFont,
    bold: true,
    mono: false,
    align: "left",
    whole: false,
  });

  return footTop;
}

/** The layout's text for one part, if the label has it. */
export function layoutPart(layout: PackageLabelLayout, part: PackageLabelPart): PackageLabelText | undefined {
  return layout.texts.find((t) => t.part === part);
}
