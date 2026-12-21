// Every word of the admin dashboard, in both languages. One table, so a
// string in only one language does not compile. The dashboard's root is
// data-no-translate: the page-wide French pass (french-dom.ts) skips it.

import {
  BLOCK_HOURS,
  type ActivityKind,
  type DashActivity,
  type DashLang,
  type Delta,
  type Todo,
  type TrendMetric,
} from "./admin-dashboard.ts";
import { formatDollars } from "./insights.ts";
import type { RequestStage } from "./admin-requests.ts";
import { formatWait } from "./whatsapp-waiting.ts";

const EN = {
  refresh: "Refresh",
  refreshing: "Refreshing…",
  period: "Period",
  loading: "Getting your numbers…",
  failed: "The numbers could not be loaded. Try again.",
  tryAgain: "Try again",
  stale: "Could not refresh. These are the last numbers.",
  partial: "There were too many records to read at once, so some numbers may be a little low.",
  today: "Today so far",
  yesterday: "yesterday by this time",
  todayBilled: "billed by companies",
  nobodyWaits: "Every customer has a price",
  nobodyWaitsNote: "Nobody is waiting for a company right now.",
  waitingSince: "waiting",
  remind: "Remind",
  reminding: "Sending…",
  reminded: "Reminded",
  call: "Call",
  seeRequest: "Open",
  seeAll: "See all requests",
  fromAskToDeal: "From request to deal",
  funnelSent: "sent a request",
  funnelPriced: "got a price",
  funnelAccepted: "said yes",
  funnelReceived: "package received",
  requests: "Requests",
  deals: "Accepted prices",
  downloads: "App downloads",
  accounts: "New accounts",
  sourceTitle: "Where it comes from",
  sourceNote: "What customers did on Laawol, apart from what companies typed in themselves",
  throughLaawol: "Through Laawol",
  throughLaawolNote: "Customers did it themselves",
  byCompanies: "By companies",
  byCompaniesNote: "Companies typed it in",
  sourcePackages: "Packages",
  sourceBilled: "Price of these packages",
  sourcePaid: "Paid so far",
  sourceAccounts: "New accounts",
  fromRequests: "from requests",
  companyPart: "Saved by companies",
  requestPart: "From requests",
  selfPart: "Made by customers",
  addedPart: "Added by companies",
  sourceMoney: "Money by source",
  mixFound: "How they found the company",
  foundLaawol: "On Laawol",
  foundBusiness: "Company’s own link",
  downloadsFrom: "Where downloads come from",
  downloadsFromWait: "The stores’ country figures are being read. Look again in a few minutes.",
  downloadsNone: "No download in this period yet.",
  allTime: "All time",
  otherCountries: "Other countries",
  noCountry: "Country not given by the store",
  packages: "Packages",
  billed: "Billed by companies",
  paid: "Paid by customers",
  speed: "Time to get a price",
  nobodyAnswered: "No company answered by hand",
  trends: "Day by day",
  trendsWeek: "Week by week",
  showTable: "Show as a table",
  showChart: "Show as a chart",
  money: "Money",
  iphone: "iPhone",
  android: "Android",
  paidPart: "Paid",
  owedPart: "Still to pay",
  day: "Day",
  week: "Week",
  total: "Total",
  soFar: "so far",
  notKnown: "not known yet",
  latest: "Latest requests",
  latestNote: "What customers asked for, and what each company answered",
  noRequests: "No request yet.",
  listFailed: "The list could not be loaded.",
  customer: "Customer",
  sends: "What they send",
  answers: "Company answers",
  stands: "Where it stands",
  next: "Next step",
  bySea: "By sea",
  byAir: "By air",
  noPriceYet: "no price yet",
  saidNo: "said no",
  noAnswer: "no answer",
  noName: "No name",
  todo: "To do",
  todoNote: "Things that move only when Laawol acts",
  todoNothing: "Nothing is waiting for you.",
  companies: "Companies",
  companiesNote: "How each one is doing in this period",
  company: "Company",
  gotRequests: "Requests",
  answered: "Answered",
  answerTime: "Usual answer time",
  accepted: "Accepted",
  paidShare: "Paid",
  owesLaawol: "Owes Laawol",
  waitingNow: "waiting now",
  automatic: "automatic",
  noCompanies: "No company yet.",
  whenTitle: "When customers ask",
  whenNote: "Requests by day and time, last 90 days, New York time",
  whenNothing: "Not enough requests yet to see a pattern.",
  mixTitle: "What customers ask for",
  mixShip: "How it travels",
  mixKinds: "What is in the request",
  mixLanguage: "Language",
  mixChannel: "Where they sent it from",
  sea: "Sea",
  air: "Air",
  barrel: "Barrels",
  box: "Boxes",
  car: "Cars",
  other: "Other",
  french: "French",
  english: "English",
  unknown: "Not known",
  web: "Website",
  app: "App",
  whatsapp: "WhatsApp",
  countries: "Countries",
  countriesNote: "Where requests and packages go",
  wanted: "Asked for, but no company goes there yet",
  wantedNothing: "Nobody is waiting for another country.",
  activity: "What just happened",
  activityNothing: "Nothing in this period yet.",
  lost: "Why requests were lost",
  lostNothing: "No request was lost in this period.",
  lostDeclined: "The company said no",
  lostCustomer: "The customer said no",
  lostCancelled: "The customer cancelled",
  lostExpired: "Time ran out",
  lostReasons: "Reasons given",
  repeat: "Customers who ship again",
  repeatNothing: "No customer yet in this period.",
  handover: "WhatsApp to hand over",
  handoverNote: "Customers of a company still in Laawol’s inbox",
  handoverNothing: "Nobody to hand over.",
  handoverMoveAll: "Move them all to their companies",
  handoverMoveAllNote: "No alert is sent to the companies or the customers.",
  handoverMoveAllConfirm: "Move every one of these conversations to its company? Nobody gets an alert. The companies see them in Support, waiting for a reply.",
  handoverMoving: "Moving…",
  handoverMoved: "Moved:",
  handoverFailed: "Could not move them. Try again in a minute.",
  bills: "Companies owe Laawol",
  billsNothing: "Every closed month is paid.",
  notRead: "This could not be read. Press Refresh in a minute.",
  billsNote: "Closed months not paid yet",
  openVolume: "Open Volume",
  openBills: "Open Bills",
  openSupport: "Open Support",
  openWaitlist: "Open the list",
  openInsights: "Open Insights",
  less: "Less",
  more: "More",
};

type Words = typeof EN;

const FR: Words = {
  refresh: "Actualiser",
  refreshing: "Actualisation…",
  period: "Période",
  loading: "Chargement de vos chiffres…",
  failed: "Les chiffres n’ont pas pu être chargés. Réessayez.",
  tryAgain: "Réessayer",
  stale: "Actualisation impossible. Voici les derniers chiffres.",
  partial: "Il y avait trop de fiches à lire d’un coup : certains chiffres peuvent être un peu bas.",
  today: "Aujourd’hui jusqu’ici",
  yesterday: "hier à la même heure",
  todayBilled: "facturés par les entreprises",
  nobodyWaits: "Chaque client a un prix",
  nobodyWaitsNote: "Personne n’attend une entreprise en ce moment.",
  waitingSince: "attend depuis",
  remind: "Relancer",
  reminding: "Envoi…",
  reminded: "Relancé",
  call: "Appeler",
  seeRequest: "Ouvrir",
  seeAll: "Voir toutes les demandes",
  fromAskToDeal: "De la demande à l’accord",
  funnelSent: "ont fait une demande",
  funnelPriced: "ont reçu un prix",
  funnelAccepted: "ont dit oui",
  funnelReceived: "colis reçu",
  requests: "Demandes",
  deals: "Prix acceptés",
  downloads: "Téléchargements",
  accounts: "Nouveaux comptes",
  sourceTitle: "D’où ça vient",
  sourceNote: "Ce que les clients ont fait sur Laawol, à part de ce que les entreprises ont saisi",
  throughLaawol: "Par Laawol",
  throughLaawolNote: "Les clients l’ont fait eux-mêmes",
  byCompanies: "Par les entreprises",
  byCompaniesNote: "Les entreprises l’ont saisi",
  sourcePackages: "Colis",
  sourceBilled: "Prix de ces colis",
  sourcePaid: "Payé jusqu’ici",
  sourceAccounts: "Nouveaux comptes",
  fromRequests: "venus de demandes",
  companyPart: "Saisis par les entreprises",
  requestPart: "Venus de demandes",
  selfPart: "Créés par les clients",
  addedPart: "Ajoutés par les entreprises",
  sourceMoney: "Argent par origine",
  mixFound: "Comment ils ont trouvé l’entreprise",
  foundLaawol: "Sur Laawol",
  foundBusiness: "Lien de l’entreprise",
  downloadsFrom: "D’où viennent les téléchargements",
  downloadsFromWait: "Les chiffres par pays arrivent des magasins. Revenez dans quelques minutes.",
  downloadsNone: "Aucun téléchargement sur cette période.",
  allTime: "Depuis le début",
  otherCountries: "Autres pays",
  noCountry: "Pays non donné par le magasin",
  packages: "Colis",
  billed: "Facturé par les entreprises",
  paid: "Payé par les clients",
  speed: "Temps pour avoir un prix",
  nobodyAnswered: "Aucune entreprise n’a répondu elle-même",
  trends: "Jour par jour",
  trendsWeek: "Semaine par semaine",
  showTable: "Voir en tableau",
  showChart: "Voir en graphique",
  money: "Argent",
  iphone: "iPhone",
  android: "Android",
  paidPart: "Payé",
  owedPart: "Reste à payer",
  day: "Jour",
  week: "Semaine",
  total: "Total",
  soFar: "pour l’instant",
  notKnown: "pas encore connu",
  latest: "Dernières demandes",
  latestNote: "Ce que les clients demandent et la réponse de chaque entreprise",
  noRequests: "Aucune demande pour l’instant.",
  listFailed: "La liste n’a pas pu être chargée.",
  customer: "Client",
  sends: "Ce qu’il envoie",
  answers: "Réponses des entreprises",
  stands: "Où ça en est",
  next: "À faire",
  bySea: "Par bateau",
  byAir: "Par avion",
  noPriceYet: "pas encore de prix",
  saidNo: "a dit non",
  noAnswer: "pas de réponse",
  noName: "Sans nom",
  todo: "À faire",
  todoNote: "Ce qui n’avance que si Laawol agit",
  todoNothing: "Rien ne vous attend.",
  companies: "Entreprises",
  companiesNote: "Les résultats de chacune sur cette période",
  company: "Entreprise",
  gotRequests: "Demandes",
  answered: "Répondu",
  answerTime: "Temps de réponse habituel",
  accepted: "Acceptés",
  paidShare: "Payé",
  owesLaawol: "Doit à Laawol",
  waitingNow: "en attente",
  automatic: "auto",
  noCompanies: "Aucune entreprise pour l’instant.",
  whenTitle: "Quand les clients demandent",
  whenNote: "Demandes par jour et heure, 90 derniers jours, heure de New York",
  whenNothing: "Pas encore assez de demandes pour voir une tendance.",
  mixTitle: "Ce que les clients demandent",
  mixShip: "Le transport",
  mixKinds: "Ce que contient la demande",
  mixLanguage: "Langue",
  mixChannel: "D’où la demande est partie",
  sea: "Bateau",
  air: "Avion",
  barrel: "Barils",
  box: "Cartons",
  car: "Voitures",
  other: "Autre",
  french: "Français",
  english: "Anglais",
  unknown: "Inconnue",
  web: "Site web",
  app: "Application",
  whatsapp: "WhatsApp",
  countries: "Pays",
  countriesNote: "Où vont les demandes et les colis",
  wanted: "Demandés, mais aucune entreprise n’y va encore",
  wantedNothing: "Personne n’attend un autre pays.",
  activity: "Ce qui vient de se passer",
  activityNothing: "Rien sur cette période pour l’instant.",
  lost: "Pourquoi des demandes sont perdues",
  lostNothing: "Aucune demande perdue sur cette période.",
  lostDeclined: "L’entreprise a dit non",
  lostCustomer: "Le client a dit non",
  lostCancelled: "Le client a annulé",
  lostExpired: "Le temps est passé",
  lostReasons: "Raisons données",
  repeat: "Clients qui renvoient",
  repeatNothing: "Aucun client sur cette période.",
  handover: "WhatsApp à transmettre",
  handoverNote: "Clients d’une entreprise encore chez Laawol",
  handoverNothing: "Personne à transmettre.",
  handoverMoveAll: "Tout transférer à leurs entreprises",
  handoverMoveAllNote: "Aucune alerte n’est envoyée aux entreprises ni aux clients.",
  handoverMoveAllConfirm: "Transférer chacune de ces conversations à son entreprise ? Personne ne reçoit d’alerte. Les entreprises les voient dans l’assistance, en attente de réponse.",
  handoverMoving: "Transfert…",
  handoverMoved: "Transférées :",
  handoverFailed: "Transfert impossible. Réessayez dans une minute.",
  bills: "Les entreprises doivent à Laawol",
  billsNothing: "Tous les mois clos sont payés.",
  notRead: "Lecture impossible. Actualisez dans une minute.",
  billsNote: "Mois clos pas encore payés",
  openVolume: "Ouvrir Volume",
  openBills: "Ouvrir les factures",
  openSupport: "Ouvrir l’assistance",
  openWaitlist: "Ouvrir la liste",
  openInsights: "Ouvrir Analyses",
  less: "Moins",
  more: "Plus",
};

export const DASH_WORDS: Record<DashLang, Words> = { en: EN, fr: FR };

const locale = (lang: DashLang) => (lang === "fr" ? "fr-FR" : "en-US");
export const count = (value: number, lang: DashLang) => new Intl.NumberFormat(locale(lang)).format(value);

/** A day key in New York words: "Fri, Dec 18" / "ven. 18 déc.". */
export function dayText(day: string, lang: DashLang, weekday = false): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale(lang), {
    month: "short", day: "numeric", timeZone: "UTC", ...(weekday ? { weekday: "short" } : {}),
  }).format(date);
}

export function spanText(from: string, to: string, lang: DashLang): string {
  return from === to ? dayText(from, lang, true) : `${dayText(from, lang)} – ${dayText(to, lang)}`;
}

const NY = "America/New_York";
export function longDateText(ms: number, lang: DashLang): string {
  return new Intl.DateTimeFormat(locale(lang), { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: NY }).format(ms);
}
export function clockText(ms: number, lang: DashLang): string {
  return new Intl.DateTimeFormat(locale(lang), { hour: "numeric", minute: "2-digit", timeZone: NY }).format(ms);
}
export function shortDateText(ms: number, lang: DashLang): string {
  return new Intl.DateTimeFormat(locale(lang), { month: "short", day: "numeric", timeZone: NY }).format(ms);
}

export function greeting(ms: number, lang: DashLang): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: NY }).format(ms));
  if (lang === "fr") return hour >= 18 || hour < 4 ? "Bonsoir" : "Bonjour";
  if (hour >= 4 && hour < 12) return "Good morning";
  return hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

export function periodText(days: number, lang: DashLang): string {
  return lang === "fr" ? `${days} jours` : `${days} days`;
}

/** "+40% vs the 30 days before": the sign says it, so the colour is never the only cue. */
export function deltaText(delta: Delta, days: number, lang: DashLang): string {
  const fr = lang === "fr";
  if (delta.direction === "same") return fr ? `Pareil que les ${days} jours d’avant` : `Same as the ${days} days before`;
  if (delta.pct === null) return fr ? `Aucun les ${days} jours d’avant` : `None in the ${days} days before`;
  const sign = delta.direction === "up" ? "+" : "−";
  return fr ? `${sign}${delta.pct} % par rapport aux ${days} jours d’avant` : `${sign}${delta.pct}% vs the ${days} days before`;
}

export function waitingTitle(n: number, lang: DashLang): string {
  if (n === 0) return DASH_WORDS[lang].nobodyWaits;
  if (lang === "fr") return n === 1 ? "1 client attend encore un prix" : `${n} clients attendent encore un prix`;
  return n === 1 ? "1 customer is still waiting for a price" : `${n} customers are still waiting for a price`;
}

export function moreWaiting(n: number, lang: DashLang): string {
  return lang === "fr" ? (n > 1 ? `Voir les ${n} autres` : "Voir 1 autre") : `See ${n} more`;
}

/** The sentence under the flow: where most people stop. */
export function funnelText(funnel: { sent: number; priced: number; accepted: number }, lang: DashLang): string {
  const { sent, priced, accepted } = funnel;
  if (sent === 0) return lang === "fr" ? "Aucune demande sur cette période." : "No request in this period.";
  const noPrice = Math.max(0, sent - priced);
  const noDeal = Math.max(0, priced - accepted);
  if (noPrice === 0 && noDeal === 0) return lang === "fr" ? "Toutes les demandes ont abouti." : "Every request became a deal.";
  if (noPrice >= noDeal) {
    return lang === "fr" ? `La plus grosse perte : ${noPrice} sur ${sent} n’ont jamais reçu de prix.` :
      `Biggest loss: ${noPrice} of ${sent} never got a price.`;
  }
  return lang === "fr" ? `La plus grosse perte : ${noDeal} sur ${priced} ont eu un prix mais n’ont pas dit oui.` :
    `Biggest loss: ${noDeal} of ${priced} got a price but did not say yes.`;
}

export const TREND_LABEL: Record<TrendMetric, keyof Words> = {
  requests: "requests", downloads: "downloads", accounts: "accounts", packages: "packages", money: "money", source: "sourceMoney",
};

export const STAGE_TEXT: Record<DashLang, Record<RequestStage, string>> = {
  en: { waiting: "Waiting for a price", priced: "Customer decides", accepted: "Accepted", refused: "Companies said no", ended: "Ended" },
  fr: { waiting: "Attend un prix", priced: "Le client décide", accepted: "Accepté", refused: "Refusé par les entreprises", ended: "Terminé" },
};

const WEEKDAY = (weekday: number, lang: DashLang, style: "short" | "long") =>
  // January 4, 1970 was a Sunday.
  new Intl.DateTimeFormat(locale(lang), { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(1970, 0, 4 + weekday, 12)));
export const weekdayText = (weekday: number, lang: DashLang, style: "short" | "long" = "short") => WEEKDAY(weekday, lang, style);

function hourText(hour: number, lang: DashLang): string {
  if (lang === "fr") return `${hour} h`;
  const h = hour % 24;
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
}
export function blockText(block: number, lang: DashLang): string {
  const from = block * BLOCK_HOURS;
  return lang === "fr" ? `de ${hourText(from, lang)} à ${hourText(from + BLOCK_HOURS, lang)}` :
    `${hourText(from, lang)} to ${hourText(from + BLOCK_HOURS, lang)}`;
}
export const blockStart = (block: number, lang: DashLang) =>
  (lang === "fr" ? `${block * BLOCK_HOURS} h` : hourText(block * BLOCK_HOURS, lang).replace(" ", "\u00a0"));

export function busiestText(best: { weekday: number; block: number; count: number } | null, lang: DashLang): string {
  if (!best) return "";
  const day = weekdayText(best.weekday, lang, "long");
  return lang === "fr" ? `Le plus souvent le ${day}, ${blockText(best.block, lang)}.` : `Most often on ${day}, ${blockText(best.block, lang)}.`;
}

export function requestsText(n: number, lang: DashLang): string {
  if (lang === "fr") return `${count(n, lang)} ${n > 1 ? "demandes" : "demande"}`;
  return `${count(n, lang)} ${n === 1 ? "request" : "requests"}`;
}
export function packagesText(n: number, lang: DashLang): string {
  if (lang === "fr") return `${count(n, lang)} colis`;
  return `${count(n, lang)} ${n === 1 ? "package" : "packages"}`;
}
/** "GN" as "Guinea" / "Guinée": the stores give two letters. */
export function storeCountry(code: string, lang: DashLang): string {
  try {
    return new Intl.DisplayNames(locale(lang), { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
/** "67 in all, 25% through Laawol": the whole, and how much of it is Laawol's. */
export function throughText(pct: number, total: string, lang: DashLang): string {
  return lang === "fr" ? `${total} en tout, ${pct} % par Laawol` : `${total} in all, ${pct}% through Laawol`;
}
/** The words beside today's number; the number stands apart, in bold. */
export function todayWord(
  key: "requests" | "accounts" | "accountsAdded" | "askedPackages" | "savedPackages",
  n: number,
  lang: DashLang,
): string {
  const one = lang === "fr" ? n < 2 : n === 1;
  if (lang === "fr") {
    return {
      requests: one ? "demande" : "demandes",
      accounts: one ? "compte créé par un client" : "comptes créés par les clients",
      accountsAdded: one ? "compte ajouté par une entreprise" : "comptes ajoutés par les entreprises",
      askedPackages: one ? "colis venu d’une demande" : "colis venus de demandes",
      savedPackages: one ? "colis saisi par une entreprise" : "colis saisis par les entreprises",
    }[key];
  }
  return {
    requests: one ? "request" : "requests",
    accounts: one ? "account a customer made" : "accounts customers made",
    accountsAdded: one ? "account a company added" : "accounts companies added",
    askedPackages: one ? "package from a request" : "packages from requests",
    savedPackages: one ? "package a company saved" : "packages companies saved",
  }[key];
}
export function namedText(n: number, lang: DashLang): string {
  if (lang === "fr") return `${count(n, lang)} ${n > 1 ? "autres comptes sont des destinataires nommés par un client" : "autre compte est un destinataire nommé par un client"}. Compté à part.`;
  return `${count(n, lang)} more ${n === 1 ? "account is a receiver" : "accounts are receivers"} a customer named. Counted apart.`;
}
/** " by plane" after a country open by sea only, "" when nobody ships there at all. */
export function wayText(way: "air" | "sea" | "", lang: DashLang): string {
  if (!way) return "";
  if (lang === "fr") return way === "air" ? " en avion" : " en bateau";
  return way === "air" ? " by plane" : " by boat";
}

export function peopleText(n: number, lang: DashLang): string {
  if (lang === "fr") return `${count(n, lang)} ${n > 1 ? "personnes" : "personne"}`;
  return `${count(n, lang)} ${n === 1 ? "person" : "people"}`;
}

/** One line of "What just happened". `what` is the request in words; `who` a customer or company. */
export function activityText(
  row: DashActivity,
  { what, country, lang }: { what: string; country: string; lang: DashLang },
): string {
  const fr = lang === "fr";
  const who = row.name || (fr ? "Un client" : "A customer");
  const company = row.businessName || (fr ? "Une entreprise" : "A company");
  const money = row.cents > 0 ? formatDollars(row.cents, lang) : "";
  const thing = what || (fr ? "un colis" : "a package");
  const text: Record<ActivityKind, () => string> = {
    request_sent: () => (fr ? `${who} demande un prix : ${thing}${country ? `, ${country}` : ""}` : `${who} asked for a price: ${thing}${country ? `, ${country}` : ""}`),
    price_sent: () => (fr ? `${company} a envoyé un prix${money ? ` de ${money}` : ""} à ${row.name || "un client"}` : `${company} sent ${row.name || "a customer"} a price${money ? `: ${money}` : ""}`),
    accepted: () => (fr ? `${who} a accepté le prix de ${company}${money ? ` : ${money}` : ""}` : `${who} accepted ${company}’s price${money ? `: ${money}` : ""}`),
    refused: () => (fr ? `${company} a dit non à ${row.name || "un client"}` : `${company} said no to ${row.name || "a customer"}`),
    customer_refused: () => (fr ? `${who} a refusé le prix de ${company}` : `${who} said no to ${company}’s price`),
    account: () => (fr ? `${row.name || "Une personne"} a créé un compte` : `${row.name || "Someone"} made an account`),
    packages: () => (fr ? `${company} a enregistré ${packagesText(row.count || 1, lang)}${money ? `, ${money}` : ""}` : `${company} saved ${packagesText(row.count || 1, lang)}${money ? `, ${money}` : ""}`),
    received: () => (fr ? `${company} a reçu ${packagesText(row.count || 1, lang)} de ${row.count > 1 ? "demandes" : "demande"} Laawol${money ? `, ${money}` : ""}` : `${company} received ${packagesText(row.count || 1, lang)} from Laawol requests${money ? `, ${money}` : ""}`),
    application: () => (fr ? `${row.businessName || row.name || "Une entreprise"} veut rejoindre Laawol` : `${row.businessName || row.name || "A company"} wants to join Laawol`),
    waitlist: () => (fr ? `${who} attend Laawol dans un nouveau pays${country ? ` : ${country}` : ""}` : `${who} is waiting for Laawol to reach ${country || "their country"}`),
  };
  return text[row.kind]();
}

/** What the Remind button did, from the server's answer. */
export function remindResult(
  raw: unknown,
  lang: DashLang,
): { done: boolean; text: string } {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((row) => row && typeof row === "object") : []) as Record<string, unknown>[];
  const names = (rows: Record<string, unknown>[]) =>
    new Intl.ListFormat(locale(lang), { type: "conjunction" }).format(rows.map((row) => String(row.businessName || "")).filter(Boolean));
  const reminded = list(d.reminded);
  if (reminded.length) return { done: true, text: lang === "fr" ? `Rappel envoyé à ${names(reminded)}.` : `Reminder sent to ${names(reminded)}.` };
  const skipped = list(d.skipped);
  const why = (reason: string) => skipped.filter((row) => row.why === reason);
  const fr = lang === "fr";
  if (why("recent").length) return { done: true, text: fr ? "Déjà relancé il y a moins d’une heure." : "Already reminded less than an hour ago." };
  if (why("quiet").length) return { done: false, text: fr ? "Il fait nuit chez eux. Réessayez après 8 h." : "It is night for them. Try again after 8 AM." };
  if (why("photo").length) return { done: false, text: fr ? "L’entreprise attend une photo du client." : "The company is waiting for a photo from the customer." };
  if (why("nobody").length) return { done: false, text: fr ? `${names(why("nobody"))} : aucun téléphone ne reçoit nos alertes. Appelez-les.` : `${names(why("nobody"))} has no phone that gets our alerts. Call them.` };
  return { done: true, text: fr ? "Déjà répondu, ou la demande est fermée." : "Already answered, or the request is closed." };
}

/** A to-do line: what, a detail, and the button. */
export function todoText(todo: Todo, nowMs: number, lang: DashLang): { title: string; note: string; button: string } {
  const fr = lang === "fr";
  const open = fr ? "Ouvrir" : "Open";
  const n = "count" in todo ? todo.count : 0;
  const many = n > 1;
  switch (todo.kind) {
    case "whatsapp": {
      const wait = formatWait(todo.oldestMs, nowMs, lang);
      return {
        title: fr ? `${n} ${many ? "nouvelles personnes" : "nouvelle personne"} sur WhatsApp` : `${n} new ${many ? "people" : "person"} on WhatsApp`,
        note: wait ? (fr ? `La plus ancienne attend depuis ${wait}` : `The oldest has waited ${wait}`) : (fr ? "Attend votre réponse" : "Waiting for your answer"),
        button: fr ? "Répondre" : "Answer",
      };
    }
    case "price":
      return {
        title: fr ? `Vérifiez un prix : ${formatDollars(todo.cents, lang)}` : `Check a price: ${formatDollars(todo.cents, lang)}`,
        note: fr ? `${todo.businessName}, pour ${todo.name || "un client"}. Une autre entreprise demande ${formatDollars(todo.otherCents, lang)}` :
          `${todo.businessName}, for ${todo.name || "a customer"}. Another company asks ${formatDollars(todo.otherCents, lang)}`,
        button: open,
      };
    case "undecided":
      return {
        title: fr ? `${n} ${many ? "clients ont" : "client a"} un prix mais n’${many ? "ont" : "a"} rien dit` : `${n} ${many ? "customers have" : "customer has"} a price but said nothing`,
        note: fr ? "Depuis plus d’un jour. Appelez pour savoir pourquoi" : "For more than a day. Call to ask why",
        button: fr ? "Voir" : "See",
      };
    case "approvals":
      return {
        title: fr ? `${n} ${many ? "entreprises veulent" : "entreprise veut"} rejoindre Laawol` : `${n} ${many ? "companies want" : "company wants"} to join Laawol`,
        note: fr ? "Attend votre accord" : "Waiting for your approval",
        button: fr ? "Examiner" : "Review",
      };
    case "purchases":
      return {
        title: fr ? `${n} ${many ? "achats" : "achat"} de voiture à confirmer` : `${n} car ${many ? "purchases" : "purchase"} to confirm`,
        note: fr ? "Dans Opérations" : "In Operations",
        button: open,
      };
    case "shipments":
      return {
        title: fr ? `${n} ${many ? "envois ouverts" : "envoi ouvert"}` : `${n} open ${many ? "shipments" : "shipment"}`,
        note: fr ? "Barils et fret en attente" : "Barrels and freight still pending",
        button: open,
      };
    case "bills":
      return {
        title: fr ? `${formatDollars(todo.cents, lang)} à encaisser` : `${formatDollars(todo.cents, lang)} to collect`,
        note: fr ? `${todo.companies} ${todo.companies > 1 ? "entreprises doivent" : "entreprise doit"} des mois clos` : `${todo.companies} ${todo.companies > 1 ? "companies owe" : "company owes"} closed months`,
        button: open,
      };
    case "countries":
      return {
        title: fr ? `${peopleText(todo.people, lang)} ${todo.people > 1 ? "attendent" : "attend"} un nouveau pays` : `${peopleText(todo.people, lang)} ${todo.people > 1 ? "wait" : "waits"} for a new country`,
        note: fr ? `${todo.countries} pays sans entreprise` : `${todo.countries} ${todo.countries > 1 ? "countries" : "country"} with no company yet`,
        button: fr ? "Voir" : "See",
      };
    case "profiles":
      return {
        title: fr ? `${n} ${many ? "entreprises sans fiche" : "entreprise sans fiche"}` : `${n} ${many ? "companies have" : "company has"} no profile`,
        note: fr ? "Des fiches existent, mais pas le profil" : "It has records but no profile",
        button: open,
      };
  }
}
