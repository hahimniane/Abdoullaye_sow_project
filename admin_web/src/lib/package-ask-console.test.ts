import assert from "node:assert/strict";
import test from "node:test";

import { translateValue } from "./french-dom.ts";
import {
  ASK_QUESTION_MAX,
  OUTCOME_LABELS,
  answerByText,
  askCounters,
  closedAsks,
  hasContactDetails,
  isAutoPriced,
  isChosenAsk,
  isClosedAsk,
  isOpenAsk,
  mayAskAbout,
  mayAskQuestion,
  itemQuestionPayload,
  itemQuestionProblem,
  questionIsAnswered,
  questionsAbout,
  QUESTION_ASKS,
  QUESTION_ASK_LABELS,
  monthKeyIn,
  notForUsPayload,
  openToShortText,
  openToText,
  priceNoteProblem,
  priceWasText,
  questionPayload,
  questionProblem,
  rankText,
  rateText,
  readUsualRange,
  sentHeldText,
  showCounters,
  usualRangeText,
} from "./package-ask-console.ts";

const ZONE = "America/New_York";
// Thursday, Dec 3 2026, 3:00 PM in New York.
const NOW = Date.UTC(2026, 11, 3, 20, 0, 0);
// Friday, Dec 4 2026, 6:00 PM in New York.
const ANSWER_BY = Date.UTC(2026, 11, 4, 23, 0, 0);

function child(extra: Record<string, unknown> = {}, ask: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "r1", askId: "ask1", status: "new", code: "R-YS86B", handoff: "bring_in",
    ask: { count: 4, answerByMs: ANSWER_BY, endsAtMs: ANSWER_BY + 86_400_000, state: "open", listPriceAuto: false, areaLabel: "Bronx, NY 10456", rank: null, questions: [], closedAtMs: 0, ...ask },
    ...extra,
  };
}

test("an ask child is a request with an askId and an ask", () => {
  assert.equal(isOpenAsk(child()), true);
  assert.equal(isOpenAsk({ id: "r2", status: "new" }), false, "an ordinary request");
  assert.equal(isOpenAsk(child({}, { state: "chosen" })), false);
  assert.equal(isChosenAsk(child({ status: "confirmed" }, { state: "chosen" })), true);
  assert.equal(isChosenAsk(child()), false);
});

test("the card says how many were asked, and until when to answer", () => {
  assert.equal(openToText(child(), "en"), "Open to 4 businesses");
  assert.equal(openToText(child(), "fr"), "Ouvert à 4 entreprises");
  assert.equal(answerByText(child(), ZONE, "en", NOW), "Answer by Fri, Dec 4, 6:00 PM");
  assert.equal(answerByText(child({ status: "estimate_sent" }), ZONE, "en", NOW), "", "once a price is sent there is nothing to answer by");
  assert.equal(answerByText(child(), ZONE, "en", ANSWER_BY + 1), "", "after the time");
  assert.equal(answerByText({ id: "r", status: "new" }, ZONE, "en", NOW), "");
});

test("a list price sent for the business, and what it sent", () => {
  const sent = child({ status: "estimate_sent", estimate: { version: 1, totalCents: 18800 } }, { listPriceAuto: true });
  assert.equal(isAutoPriced(sent), true);
  assert.equal(isAutoPriced(child({}, { listPriceAuto: true })), false, "no price yet");
  assert.equal(sentHeldText(sent, ZONE, "en"), "You sent $188.00 · held until Sat, Dec 5");
  assert.equal(sentHeldText(child(), ZONE, "en"), "");
});

test("questions: six per business, never a phone number, a link or an email", () => {
  assert.equal(mayAskQuestion(child()), true);
  const two = child({}, { questions: [{ id: "q1", text: "a" }, { id: "q2", text: "b" }] });
  assert.equal(mayAskQuestion(two), true);
  assert.equal(mayAskQuestion(child({}, { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `q${n}`, text: "a" })) })), false);
  assert.equal(mayAskQuestion(child({}, { state: "chosen" })), false);
  assert.equal(questionProblem(""), "question_required");
  assert.equal(questionProblem("x".repeat(ASK_QUESTION_MAX + 1)), "text_too_long");
  assert.equal(questionProblem("Call me on 718 555 0199"), "ask_no_contact");
  assert.equal(questionProblem("Write to me at a@b.com"), "ask_no_contact");
  assert.equal(questionProblem("see https://x.example/y"), "ask_no_contact");
  assert.equal(questionProblem("How much does the box weigh? About 24 x 18 x 18 inches, 2 photos."), "");
  assert.equal(hasContactDetails("1200 pounds"), false);
  assert.equal(priceNoteProblem("Pickup Friday, ring twice"), "");
  assert.equal(priceNoteProblem("my number is +1 718 555 0199"), "ask_no_contact");
  assert.deepEqual(questionPayload("biz", "r1", "  How big?  "), { action: "question", businessId: "biz", requestId: "r1", text: "How big?" });
});

test("Not for us takes an optional reason", () => {
  assert.deepEqual(notForUsPayload("biz", "r1", ""), { businessId: "biz", requestId: "r1" });
  assert.deepEqual(notForUsPayload("biz", "r1", "  We do not ship there  "), { businessId: "biz", requestId: "r1", reason: "We do not ship there" });
});

// docs/REQUEST_FIXES.md §1 (owner, 2026-12-18: "the business should be able
// to send questions directly about the one they didn't understand").
test("a question about one item: ready questions, one open question per item", () => {
  const glove = { id: "q1", text: "\"Glove\": What is it?", pieceId: "p2", asks: ["what", "photo", "nonsense"], askedAtMs: 1 };
  const waiting = child({}, { questions: [glove] });
  assert.deepEqual(questionsAbout(waiting, "p2").map((q) => [q.id, q.asks]), [["q1", ["what", "photo"]]]);
  assert.deepEqual(questionsAbout(waiting, "p1"), []);
  // One question about an item at a time; another item can still be asked about.
  assert.equal(mayAskAbout(waiting, "p2"), false);
  assert.equal(mayAskAbout(waiting, "p1"), true);
  // Words answer it; so does the photo it asked for.
  assert.equal(mayAskAbout(child({}, { questions: [{ ...glove, answer: "Work gloves" }] }), "p2"), true);
  assert.equal(mayAskAbout(child({}, { questions: [{ ...glove, photoAtMs: 5 }] }), "p2"), true);
  assert.equal(questionIsAnswered({ answer: "", asks: ["what"], photoAtMs: 5 }), false, "a photo nobody asked for answers nothing");
  // Six questions for one business, then no more.
  const six = child({}, { questions: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `q${n}`, text: "x", answer: "y" })) });
  assert.equal(mayAskAbout(six, "p1"), false);
  assert.equal(mayAskAbout(child({}, { state: "chosen" }), "p1"), false);
  // The payload: the ready questions in the list's order, own words only when written.
  assert.deepEqual(itemQuestionPayload("biz", "r1", "p2", ["photo", "what"], "  "), { action: "question", businessId: "biz", requestId: "r1", pieceId: "p2", asks: ["what", "photo"] });
  assert.deepEqual(itemQuestionPayload("biz", "r1", "p2", [], " Is it new? "), { action: "question", businessId: "biz", requestId: "r1", pieceId: "p2", asks: [], text: "Is it new?" });
  assert.equal(itemQuestionProblem([], ""), "question_required");
  assert.equal(itemQuestionProblem(["size"], ""), "");
  assert.equal(itemQuestionProblem(["size"], "call 718 555 0199"), "ask_no_contact");
  assert.equal(itemQuestionProblem([], "x".repeat(ASK_QUESTION_MAX + 1)), "text_too_long");
  for (const ask of QUESTION_ASKS) assert.notEqual(translateValue(QUESTION_ASK_LABELS[ask], "fr"), QUESTION_ASK_LABELS[ask], ask);
});

test("the usual price range", () => {
  assert.deepEqual(readUsualRange({ lowCents: 17000, highCents: 22000 }), { lowCents: 17000, highCents: 22000 });
  assert.equal(readUsualRange(null), null);
  assert.equal(readUsualRange({ lowCents: 22000, highCents: 17000 }), null);
  assert.equal(usualRangeText({ lowCents: 17000, highCents: 22000 }, "Guinea", "en"), "Similar packages to Guinea go for $170 to $220");
  assert.equal(usualRangeText({ lowCents: 17000, highCents: 22000 }, "Guinée", "fr"), "Les colis comparables vers Guinée coûtent de 170 $ à 220 $");
});

test("rank sentences", () => {
  const ranked = (position: number, of: number) => child({}, { state: "lost", rank: { position, of } });
  assert.equal(rankText(ranked(1, 3), "en"), "Your price was the lowest of 3.");
  assert.equal(rankText(ranked(2, 3), "en"), "Your price was 2nd lowest of 3.");
  assert.equal(rankText(ranked(3, 5), "en"), "Your price was 3rd lowest of 5.");
  assert.equal(rankText(ranked(4, 5), "en"), "Your price was 4th lowest of 5.");
  assert.equal(rankText(ranked(11, 12), "en"), "Your price was 11th lowest of 12.");
  assert.equal(rankText(ranked(2, 3), "fr"), "Votre prix était le 2e plus bas sur 3.");
  assert.equal(rankText(ranked(1, 1), "en"), "", "one price alone has no rank");
  assert.equal(rankText(child(), "en"), "");
});

test("the price the business sent", () => {
  assert.equal(priceWasText(child({ estimate: { version: 1, totalCents: 9600 } }), "en"), "Your price was $96.00.");
  assert.equal(priceWasText(child(), "en"), "");
});

test("Closed: the last 14 days, newest first, at most 20, only the three outcomes", () => {
  const day = 86_400_000;
  const closedRow = (id: string, state: string, ago: number): Record<string, unknown> => ({ ...child({ id }, { state }), closedAtMs: NOW - ago });
  const rows = [
    closedRow("old", "lost", 15 * day),
    closedRow("a", "lost", 2 * day),
    closedRow("b", "no_choice", 1 * day),
    closedRow("c", "no_answer", 13 * day),
    closedRow("declined", "declined", 1 * day),
    child({ id: "open" }),
  ];
  assert.deepEqual(closedAsks(rows, NOW).map((r) => (r as { id: string }).id), ["b", "a", "c"]);
  const many = Array.from({ length: 30 }, (_, i) => closedRow(`m${i}`, "lost", i * 1000));
  assert.equal(closedAsks(many, NOW).length, 20);
  assert.equal(isClosedAsk(closedRow("x", "no_answer", 0)), true);
  // The ask's own closing time is used when the request has none of its own.
  const inside = child({ id: "n" }, { state: "lost", closedAtMs: NOW - day });
  assert.deepEqual(closedAsks([inside], NOW).map((r) => (r as { id: string }).id), ["n"]);
});

test("outcome labels are the design's words", () => {
  assert.deepEqual(OUTCOME_LABELS, {
    lost: "Customer chose another business",
    no_choice: "Customer did not choose",
    no_answer: "You did not answer in time",
  });
  for (const text of Object.values(OUTCOME_LABELS)) assert.notEqual(translateValue(text, "fr"), text, text);
});

test("the counters: this month's prices sent and chosen, and the answer rate over three months", () => {
  const stats = {
    months: {
      "2026-12": { asked: 8, priced: 7, declined: 1, missed: 0, won: 4 },
      "2026-11": { priced: 10, declined: 0, missed: 2, won: 3 },
      "2026-10": { priced: 5, declined: 0, missed: 3, won: 1 },
      "2026-09": { priced: 100, missed: 100 },
    },
  };
  const counters = askCounters(stats, "2026-12");
  assert.equal(counters.sent, 7);
  assert.equal(counters.chosen, 4);
  // (7+1+10+0+5+0) answered, 5 missed: 23 of 28.
  assert.equal(counters.answerRate, 0.82);
  assert.equal(rateText(0.82), "82%");
  // Months across a year end.
  assert.equal(askCounters({ months: { "2026-12": { priced: 3 }, "2027-01": { priced: 1 } } }, "2027-01").answerRate, 1);
  // Under 3 closed asks there is no rate; no document is "nothing yet".
  assert.equal(askCounters({ months: { "2026-12": { priced: 2 } } }, "2026-12").answerRate, null);
  assert.deepEqual(askCounters(null, "2026-12"), { sent: 0, chosen: 0, answerRate: null });
  assert.equal(showCounters(askCounters(null, "2026-12"), false), false);
  assert.equal(showCounters(askCounters(null, "2026-12"), true), true);
});

test("the month key is the business's own month", () => {
  // 11:30 PM on Dec 31 in New York is already January in UTC.
  const lateEve = Date.UTC(2027, 0, 1, 4, 30, 0);
  assert.equal(monthKeyIn("America/New_York", lateEve), "2026-12");
  assert.equal(monthKeyIn("UTC", lateEve), "2027-01");
});

// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md, e2e fixes 2027-01-02): no count, no rank for the company.
test("a request Laawol handles says no count and no rank", () => {
  const handled = (ask: Record<string, unknown> = {}) => child({ handledBy: "laawol", handling: { by: "laawol", ready: true } }, ask);
  assert.equal(openToText(handled(), "en"), "Price request");
  assert.equal(openToText(handled(), "fr"), "Demande de prix");
  assert.equal(openToShortText(handled(), "en"), "Price request");
  assert.equal(rankText(handled({ state: "lost", rank: { position: 1, of: 3 } }), "en"), "");
  assert.equal(rankText(child({ handling: { by: "laawol" } }, { state: "lost", rank: { position: 1, of: 3 } }), "fr"), "");
  // An ordinary ask is unchanged.
  assert.equal(openToShortText(child(), "en"), "Open to 4");
});
