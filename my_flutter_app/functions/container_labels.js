"use strict";

/**
 * Package labels: what gets stuck on every barrel, box and car going into a
 * container, so whoever handles it - here, at the port, at the warehouse in
 * Conakry - can tell whose it is by pointing a phone at it.
 *
 * Paper on a barrel gets wet, scraped and torn, so a label is built to
 * survive losing part of itself:
 *   - a QR code at the highest error correction (H), which still reads with
 *     about 30% of it gone, where a barcode dies with one scratched bar;
 *   - the tracking code printed large beside it, so a label too damaged to
 *     scan can still be typed, or copied onto the package in marker;
 *   - two labels per package, for two sides of it.
 *
 * Every piece on a line has its own label, "CL-K7M4P2 · 1 of 3" (a line
 * from before pieces existed prints its quantity the same way), naming what
 * that piece is and its own size.
 *
 * The QR holds the public tracking link, not a private id: a stranger who
 * scans a lost barrel sees where it is going and nothing personal, and the
 * business's app reads the code out of the same link to show the owner. The
 * paper itself carries both people's names and full phone numbers, size and
 * destination, because whoever holds the package in Conakry has to be able to
 * call someone; it never carries the price.
 *
 * A package that is still waiting for a container prints too: no container
 * means no container line in the footer, and the destination is the
 * package's own.
 *
 * Pure: the caller loads the records and renders the QR codes (the `qrcode`
 * package is async); this turns them into a model and the model into a page.
 */

const {trackingLink} = require("./container_updates");
const {
  containerKindWord,
  isAirContainer,
  lineSizeText,
} = require("./container_manifest");
const {
  lineHasPieces,
  linePieces,
  pieceLabelName,
  pieceSizeText,
} = require("./line_pieces");
const {documentLogo} = require("./parking_document");
const {labelLogoOf} = require("./label_logo");
const {pieceNumbersOf} = require("./pieces_stayed");

const LABELS_PER_PACKAGE = 2;
// One container can hold a lot of barrels; a sheet beyond this is a typo in
// a quantity, not a print job.
const MAX_LABELS = 1200;

const LABEL_FORMATS = Object.freeze({
  // US Letter, 2 x 3 labels of 4" x 3 1/3" - Avery 5524 (weatherproof),
  // 5164 and 8164 share the layout.
  sheet: {page: "letter", columns: 2, rows: 3, width: "4in",
    height: "3.333in", marginTop: "0.5in", marginSide: "0.156in",
    gap: "0.1875in"},
  // 4" x 6" thermal roll - one label per page, for Zebra, Rollo and the
  // like, printing on synthetic stock that shrugs off rain.
  thermal: {page: "4in 6in", columns: 1, rows: 1, width: "4in",
    height: "6in", marginTop: "0", marginSide: "0", gap: "0"},
});

const escape = (value) => String(value ?? "").replace(/[&<>"]/g, (char) => (
  {"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;"}[char]
));
const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * @param {*} value A requested format.
 * @return {"sheet"|"thermal"} A known format.
 */
function labelFormat(value) {
  return text(value, 20) === "thermal" ? "thermal" : "sheet";
}

/**
 * Labels per package: two by default (two sides), one when the business is
 * reprinting a single torn label.
 *
 * @param {*} value A requested count.
 * @return {1|2} The count.
 */
function labelCopies(value) {
  return Number(value) === 1 ? 1 : LABELS_PER_PACKAGE;
}

/**
 * What one package is, for the label.
 *
 * @param {object} line A containerLines row.
 * @return {string} e.g. "Barrel", "2015 Toyota Camry".
 */
function packageName(line) {
  const kind = text(line.kind, 20);
  if (kind === "car") {
    return [line.carYear, line.carMake, line.carModel]
        .map((v) => text(v, 80)).filter(Boolean).join(" ") || "Car";
  }
  if (kind === "barrels") return "Barrel";
  return text(line.description, 80) || "Package";
}

/**
 * Every label for a container: one per copy per package per line, in the
 * order the lines were loaded. Lines without a tracking code are left out
 * (the caller assigns codes first).
 *
 * @param {object} input {container (null for waiting packages), lines,
 *   business, consoleUrl}.
 * @return {object} The labels model.
 */
function containerLabelsModel({container, lines, business, consoleUrl,
  onlyCode = "", copies = LABELS_PER_PACKAGE}) {
  const only = text(onlyCode, 40).toUpperCase();
  const perPackage = labelCopies(copies);
  const c = container && typeof container === "object" ? container : {};
  const org = business && typeof business === "object" ? business : {};
  // No container, no reference: the footer leaves it out. A flight is
  // named by its air waybill, and is a "Shipment", never a "Container".
  const reference = !container ? "" :
    (isAirContainer(c) ? text(c.airWaybill, 20) :
      text(c.containerNumber, 20)) || text(c.label, 120) ||
    text(c.bookingReference, 60) || containerKindWord(c);
  const labels = [];
  const codes = [];
  for (const row of Array.isArray(lines) ? lines : []) {
    const line = row && typeof row === "object" ? row : {};
    const code = text(line.trackingCode, 40);
    if (!code || (only && code !== only)) continue;
    codes.push(code);
    // One label per piece: its own name and size on a line with pieces; a
    // legacy line repeats its own (linePieces expands its quantity).
    const pieces = linePieces(line);
    const ownPieces = lineHasPieces(line);
    const packages = pieces.length;
    const stock = text(line.ownerKind, 20) === "stock";
    const sameAsReceiver = line.senderIsReceiver === true;
    // The box numbers already on the boxes: after boxes stayed behind
    // (pieces_stayed.js) box 4 of 7 is still "4 of 7", not "3 of 5".
    const numbering = pieceNumbersOf(line);
    for (let n = 1; n <= packages; n++) {
      const piece = pieces[n - 1];
      for (let copy = 1; copy <= perPackage; copy++) {
        if (labels.length >= MAX_LABELS) break;
        const label = {
          code,
          link: trackingLink(consoleUrl, code),
          what: ownPieces ? pieceLabelName(piece) : packageName(line),
          vin: text(line.kind, 20) === "car" ? text(line.vinNumber, 17) : "",
          packageNumber: numbering.numbers[n - 1] || n,
          packageCount: numbering.kept ? numbering.of : packages,
          // The name painted on the barrel is the receiver's; the sender is
          // printed beside it with the numbers of both, so whoever holds the
          // package can call.
          receiver: text(line.receiverName, 120),
          receiverPhone: text(line.receiverPhone, 40),
          // Nobody twice: a sender who is the receiver is printed once.
          sender: stock || sameAsReceiver ? "" : text(line.customerName, 120),
          senderPhone: stock || sameAsReceiver ? "" :
            text(line.customerPhone, 40),
          // The package's own destination, else its container's.
          destination: text(line.destinationCountryName, 120) ||
            text(c.destinationCountryName, 120),
          size: ownPieces ? pieceSizeText(piece) : lineSizeText(line),
        };
        label.place = [label.destination, label.size].filter(Boolean)
            .join(" · ");
        labels.push(label);
      }
    }
  }
  return {
    reference,
    hasContainer: Boolean(container),
    // "Shipment" for a flight, "Container" for a box, in the page's words.
    kindWord: container ? containerKindWord(c) : "",
    kindWordFr: container ? containerKindWord(c, "fr") : "",
    destination: text(c.destinationCountryName, 120),
    businessName: text(org.name, 160),
    businessPhone: text(org.phone, 40),
    logo: documentLogo(org),
    // The black-and-white logo for printer labels (label_logo.js); "" = none.
    labelLogo: labelLogoOf(org),
    codes: [...new Set(codes)],
    labels,
    onlyCode: only,
    copies: perPackage,
    truncated: labels.length >= MAX_LABELS,
  };
}

/**
 * @param {object} model From containerLabelsModel.
 * @param {object} opts {format, qrSvgByCode: {[code]: svg string}}.
 * @return {string} The printable page.
 */
function renderContainerLabels(model, opts = {}) {
  const m = model || {};
  const format = labelFormat(opts.format);
  const f = LABEL_FORMATS[format];
  const qr = opts.qrSvgByCode || {};
  const perPage = f.columns * f.rows;
  const cells = (m.labels || []).map((label) => `<div class="label">
    <div class="qr">${qr[label.code] || ""}</div>
    <div class="info">
      <div class="code">${escape(label.code)}${label.packageCount > 1 ?
    `<span class="of"><i> &middot; </i>${escape(label.packageNumber)} of ${
      escape(label.packageCount)}</span>` : ""}</div>
      <div class="pkg">${escape(label.what)}</div>
      ${label.vin ? `<div class="sub">VIN ${escape(label.vin)}</div>` : ""}
      ${label.receiver || label.receiverPhone ? `<div class="to"><span>` +
        `To / Pour</span>${escape(label.receiver)}${label.receiverPhone ?
          `<em>${escape(label.receiverPhone)}</em>` : ""}</div>` : ""}
      ${label.sender || label.senderPhone ? `<div class="from"><span>` +
        `From / De</span>${escape(label.sender)}${label.senderPhone ?
          `<em>${escape(label.senderPhone)}</em>` : ""}</div>` : ""}
      ${label.place ? `<div class="sub">${escape(label.place)}</div>` : ""}
    </div>
    <div class="foot">
      <span>${escape(m.businessName || "Laawol Digital")}${m.businessPhone ?
    ` &middot; ${escape(m.businessPhone)}` : ""}</span>
      ${m.reference ? `<span>${escape(m.reference)}</span>` : ""}
    </div>
  </div>`);
  const pages = [];
  for (let i = 0; i < cells.length; i += perPage) {
    pages.push(`<section class="page">${cells.slice(i, i + perPage)
        .join("")}</section>`);
  }
  const title = `Labels ${m.reference || "waiting packages"} - ${
    m.businessName || "Laawol"}`;
  const big = format === "thermal";
  // Each toolbar link changes one setting and keeps the others.
  const current = {labels: format, copies: String(m.copies || 2),
    ...(m.onlyCode ? {code: m.onlyCode} : {})};
  const link = (change) => escape(`${opts.query || ""}&${
    new URLSearchParams({...current, ...change}).toString()}`);
  const kindWord = String(m.kindWord || "Container").toLowerCase();
  const kindWordFr = String(m.kindWordFr || "Conteneur").toLowerCase();
  const empty = `<p class="hint">${m.hasContainer === false ?
    "No packages to print. / Aucun colis à imprimer." :
    `No packages on this ${escape(kindWord)} yet. / Aucun colis sur ${
      kindWordFr === "envoi" ? "cet" : "ce"} ${escape(kindWordFr)} ` +
      "pour l'instant."}</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#eef1f0;color:#000;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .actions{position:sticky;top:0;background:#fff;padding:12px 16px;
    display:flex;flex-wrap:wrap;gap:10px;align-items:center;
    border-bottom:1px solid #dfe3e2;font-size:14px}
  .actions b{margin-right:auto}
  .actions a,.actions button{background:#0D9488;color:#fff;border:0;
    border-radius:8px;padding:9px 14px;font-size:14px;font-weight:600;
    cursor:pointer;text-decoration:none}
  .actions a.off{background:#e6ecea;color:#12211f}
  .hint{max-width:8.5in;margin:12px auto;padding:0 16px;color:#5b6b68;
    font-size:13px;line-height:1.5}
  .page{width:${format === "thermal" ? "4in" : "8.5in"};
    ${format === "thermal" ? "height:6in;" : "min-height:11in;"}
    margin:16px auto;background:#fff;
    padding:${f.marginTop} ${f.marginSide};display:grid;
    grid-template-columns:repeat(${f.columns},${f.width});
    grid-auto-rows:${f.height};column-gap:${f.gap};align-content:start;
    box-shadow:0 4px 16px rgba(0,0,0,.08)}
  .label{position:relative;overflow:hidden;padding:${big ? "0.25in" :
    "0.14in"};display:grid;grid-template-columns:${big ?
  "1fr" : "1.75in 1fr"};grid-template-rows:${big ? "auto 1fr auto" :
  "1fr auto"};gap:${big ? "0.12in" : "0.08in 0.14in"};
    border:1px dashed #c8cfcd}
  .qr{${big ? "width:2.6in;height:2.6in;margin:0 auto;" :
    "width:1.75in;height:1.75in;"}align-self:center}
  .qr svg{width:100%;height:100%;display:block}
  .info{min-width:0;display:flex;flex-direction:column;gap:3px;
    ${big ? "text-align:center;" : ""}}
  .code{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
    font-weight:800;font-size:${big ? "30pt" : "17pt"};letter-spacing:1px;
    line-height:1.1;white-space:nowrap}
  .code .of{display:block;font-size:${big ? "17pt" : "11pt"};
    letter-spacing:0}
  .code .of i{display:none}
  .pkg{font-weight:700;font-size:${big ? "15pt" : "10.5pt"}}
  .to{font-weight:800;font-size:${big ? "17pt" : "12pt"};line-height:1.15;
    overflow-wrap:anywhere}
  .to span,.from span{display:block;font-weight:600;font-size:7.5pt;
    text-transform:uppercase;letter-spacing:.5px;color:#333}
  .to em,.from em{display:block;font-style:normal;font-weight:700;
    font-size:${big ? "13pt" : "9.5pt"};letter-spacing:.3px}
  .from{font-weight:700;font-size:${big ? "13pt" : "9.5pt"};line-height:1.15;
    overflow-wrap:anywhere}
  .sub{font-size:${big ? "11pt" : "8.5pt"};color:#222}
  .foot{grid-column:1/-1;display:flex;justify-content:space-between;gap:8px;
    border-top:1px solid #000;padding-top:3px;font-size:7.5pt;
    font-weight:600}
  .foot span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  @page{size:${f.page};margin:0}
  @media print{
    body{background:#fff}
    .actions,.hint{display:none}
    .page{margin:0;box-shadow:none;break-after:page}
    .label{border-color:transparent}
  }
</style></head><body>
<div class="actions">
  <b>${escape(m.labels?.length || 0)} labels &middot; ${escape(
    m.onlyCode || m.reference || "Waiting packages")}</b>
  <a class="${format === "sheet" ? "" : "off"}" href="?${link(
    {labels: "sheet"})}">Sheet (Avery 5524)</a>
  <a class="${format === "thermal" ? "" : "off"}" href="?${link(
    {labels: "thermal"})}">Thermal 4&times;6</a>
  <a class="${m.copies === 1 ? "off" : ""}" href="?${link(
    {copies: "2"})}">2 per piece</a>
  <a class="${m.copies === 1 ? "" : "off"}" href="?${link(
    {copies: "1"})}">1 per piece</a>
  <button type="button" onclick="window.print()">Print</button>
</div>
<p class="hint">Stick each label flat on a clean, dry surface - the lid
or the upper side of a barrel, never across a seam - and cover it with clear
packing tape. Use weatherproof polyester or vinyl labels; on a thermal
printer use thermal-transfer labels with a resin ribbon, because direct
thermal labels fade in a hot container. Write the code on the package in
marker too. If a label won't scan, type the code shown on it.<br>
Collez chaque étiquette à plat sur une surface propre et sèche, couvrez-la
de ruban adhésif transparent et écrivez aussi le code au marqueur sur le
colis. Si une étiquette ne se lit plus, saisissez le code imprimé.${
  m.truncated ? "<br><b>Only the first 1200 labels are shown.</b>" : ""}</p>
${pages.join("\n") || empty}
</body></html>`;
}

const createdMillis = (line) => {
  const at = line?.createdAt;
  if (!at) return 0;
  if (typeof at.toMillis === "function") return at.toMillis();
  if (typeof at.seconds === "number") return at.seconds * 1000;
  const parsed = new Date(at).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
};

/**
 * The lines a label job prints, as the model reads them: each carrying the
 * code actually stored for it (codes are assigned just before, so the
 * snapshot may predate its own code), in the order they were taken in. A
 * line with no stored code - removed while its code was being written - is
 * left out rather than printed blank.
 *
 * @param {object[]} entries The lines as read, {id, line}.
 * @param {Map<string, string>} codes The stored code by line id.
 * @return {object[]} The rows for containerLabelsModel.
 */
function labelLineRows(entries, codes) {
  const stored = codes instanceof Map ? codes : new Map();
  return (Array.isArray(entries) ? entries : [])
      .filter((entry) => entry && stored.get(entry.id))
      .map((entry) => ({...(entry.line || {}),
        trackingCode: stored.get(entry.id)}))
      .sort((a, b) => createdMillis(a) - createdMillis(b));
}

/**
 * What the phone needs to print labels itself (a Bluetooth label printer, or
 * its own print dialog): the labels exactly as the page prints them, and the
 * words of the footer, and the business's black-and-white label logo when it
 * has one (docs/LABEL_LOGO.md). Never a price: the paper never carries one.
 *
 * @param {object} model From containerLabelsModel.
 * @return {object} {labels, reference, hasContainer, businessName,
 *   businessPhone, labelLogo}.
 */
function packageLabelsResponse(model) {
  const m = model && typeof model === "object" ? model : {};
  return {
    labels: Array.isArray(m.labels) ? m.labels : [],
    reference: text(m.reference, 120),
    hasContainer: m.hasContainer === true,
    businessName: text(m.businessName, 160),
    businessPhone: text(m.businessPhone, 40),
    labelLogo: typeof m.labelLogo === "string" ? m.labelLogo : "",
  };
}

module.exports = {
  LABELS_PER_PACKAGE,
  LABEL_FORMATS,
  labelFormat,
  labelCopies,
  containerLabelsModel,
  labelLineRows,
  packageLabelsResponse,
  renderContainerLabels,
};
