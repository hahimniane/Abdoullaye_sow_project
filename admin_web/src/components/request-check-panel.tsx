"use client";

import { forwardRef, type ReactNode } from "react";
import { Apple, BadgeCheck, Camera, Footprints, Laptop, MapPin, Pencil, Phone, Pill, ScanSearch, Shirt, Smartphone, Sparkles, Tablet, Tv, Undo2, X, type LucideIcon } from "lucide-react";

import { mustAnswer, type CheckChoice, type CheckQuestion } from "@/lib/request-check";
import { isPhotoQuestion, readyBlocked, type FixRecord, type ReadyChoice, type ReadyQuestion } from "@/lib/request-ready";

const ICONS: Record<string, LucideIcon> = {
  phone: Smartphone,
  laptop: Laptop,
  tablet: Tablet,
  electronics: Tv,
  clothes: Shirt,
  shoes: Footprints,
  food: Apple,
  beauty: Sparkles,
  medicine: Pill,
};
const PICTURES: Record<string, string> = {
  barrel: "/box-sizes/barrel.svg",
  box: "/box-sizes/medium.svg",
  car: "/card-art/car.png",
};

/** The picture on an answer: the picture it moves the item to, a pencil to write, a cross for "No". */
function ChoicePicture({ choice }: { choice: CheckChoice }) {
  const action = choice.action;
  if (action.type === "set_kind" && PICTURES[action.kind]) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt="" aria-hidden="true" className="pkr-check-pic" height={32} src={PICTURES[action.kind]} width={32} />;
  }
  const Icon = action.type === "set_kind" ? (ICONS[action.kind] ?? Pencil) : action.type === "focus_field" ? Pencil : X;
  return <Icon aria-hidden="true" size={26} strokeWidth={1.9} />;
}

/** One question and its big buttons. */
export function CheckQuestionBlock({ question, onAnswer, disabled }: { question: CheckQuestion; onAnswer: (question: CheckQuestion, choice: CheckChoice) => void; disabled: boolean }) {
  return (
    <div className="pkr-check-question">
      <p className="pkr-check-text" data-no-translate>{question.text}</p>
      <div className="pkr-check-choices">
        {question.choices.map((choice) => (
          <button
            className={choice.action.type === "keep" ? "pkr-check-choice" : "pkr-check-choice pkr-check-fix"}
            data-no-translate
            disabled={disabled}
            key={choice.label}
            onClick={() => onAnswer(question, choice)}
            type="button"
          >
            <ChoicePicture choice={choice} />
            <span>{choice.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * "Is this a phone?" right under the words the customer typed for Other (docs/AI_REQUEST_CHECK.md §9). `must` after
 * a tap on Continue: the question is answered before moving on.
 */
export function ElectronicsQuestion({ question, onAnswer, disabled, must }: { question: CheckQuestion; onAnswer: (question: CheckQuestion, choice: CheckChoice) => void; disabled: boolean; must: boolean }) {
  return (
    <section aria-live="polite" className="pkr-check pkr-check-inline" data-electronics-question={question.itemId ?? ""}>
      <CheckQuestionBlock disabled={disabled} onAnswer={onAnswer} question={question} />
      {must && <p className="pkr-check-must" role="alert">Answer the question to continue.</p>}
    </section>
  );
}

/**
 * The check before Send (docs/AI_REQUEST_CHECK.md): at most 2 short
 * questions, each answered with one big button, and "Send anyway" - except
 * when a question asks if it is a phone / laptop / tablet / electronics: then
 * the customer must answer (owner 12/19). The questions arrive already in the
 * page's language.
 */
export const RequestCheckPanel = forwardRef<HTMLElement, {
  questions: CheckQuestion[];
  onAnswer: (question: CheckQuestion, choice: CheckChoice) => void;
  onSendAnyway: () => void;
  sending: boolean;
}>(function RequestCheckPanel({ questions, onAnswer, onSendAnyway, sending }, ref) {
  return (
    <section aria-labelledby="pkr-check-title" className="pkr-check" ref={ref} role="region">
      <strong className="pkr-check-title" id="pkr-check-title" tabIndex={-1}>Quick check</strong>
      {questions.map((question) => (
        <CheckQuestionBlock disabled={sending} key={question.id} onAnswer={onAnswer} question={question} />
      ))}
      {mustAnswer(questions) ? (
        <p className="pkr-check-must">Answer the question to send.</p>
      ) : (
        <button className="secondary-button pkr-check-send" data-loading={sending} disabled={sending} onClick={onSendAnyway} type="button">
          {sending ? "Sending request..." : "Send anyway"}
        </button>
      )}
    </section>
  );
});

// ---------------------------------------------------------------------------
// "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10): up to 3 questions, blocking ones marked in red.
// ---------------------------------------------------------------------------

/** The picture on a §10 answer: pictures first, few words (many customers cannot read well). */
function ReadyChoicePicture({ choice, photo }: { choice: ReadyChoice; photo: boolean }) {
  const action = choice.action;
  if (action.type === "set_kind") return <ChoicePicture choice={choice as CheckChoice} />;
  if (action.type === "set_country") return <MapPin aria-hidden="true" size={26} strokeWidth={1.9} />;
  if (action.type === "keep") {
    const Icon = photo ? BadgeCheck : X;
    return <Icon aria-hidden="true" size={26} strokeWidth={1.9} />;
  }
  const Icon = action.field === "photo" ? Camera : action.field === "receiverPhone" ? Phone : Pencil;
  return <Icon aria-hidden="true" size={26} strokeWidth={1.9} />;
}

/** One §10 question: a red bar and "Fix this to send" when it blocks, the photo it is about, big buttons. */
export function ReadyQuestionBlock({ question, photoUrl, onAnswer, disabled }: { question: ReadyQuestion; photoUrl?: string; onAnswer: (question: ReadyQuestion, choice: ReadyChoice) => void; disabled: boolean }) {
  const photo = isPhotoQuestion(question);
  return (
    <div className={question.blocking ? "pkr-check-question pkr-check-blocking" : "pkr-check-question"} data-blocking={question.blocking || undefined}>
      {question.blocking && <strong className="pkr-check-fix-title">Fix this to send</strong>}
      <div className="pkr-check-ask">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt="The photo this question is about" className="pkr-check-photo" height={72} src={photoUrl} width={72} />
        )}
        <p className="pkr-check-text" data-no-translate>{question.text}</p>
      </div>
      <div className="pkr-check-choices">
        {question.choices.map((choice) => (
          <button
            className={choice.action.type === "keep" ? "pkr-check-choice" : "pkr-check-choice pkr-check-fix"}
            data-no-translate
            disabled={disabled}
            key={choice.label}
            onClick={() => onAnswer(question, choice)}
            type="button"
          >
            <ReadyChoicePicture choice={choice} photo={photo} />
            <span>{choice.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The §10 panel above Send. While any blocking question is unanswered there is no "Send anyway" and the Send
 * button is off; questions that do not block keep "Send anyway". The questions arrive in the page's language.
 */
export const ReadyCheckPanel = forwardRef<HTMLElement, {
  questions: ReadyQuestion[];
  photoUrlOf: (question: ReadyQuestion) => string | undefined;
  onAnswer: (question: ReadyQuestion, choice: ReadyChoice) => void;
  onSendAnyway: () => void;
  sending: boolean;
  sendLabel: ReactNode;
}>(function ReadyCheckPanel({ questions, photoUrlOf, onAnswer, onSendAnyway, sending, sendLabel }, ref) {
  const blocked = readyBlocked(questions);
  return (
    <section aria-labelledby="pkr-check-title" className="pkr-check" data-blocked={blocked || undefined} ref={ref} role="region">
      <strong className="pkr-check-title" id="pkr-check-title" tabIndex={-1}>Quick check</strong>
      {questions.map((question) => (
        <ReadyQuestionBlock disabled={sending} key={question.id} onAnswer={onAnswer} photoUrl={photoUrlOf(question)} question={question} />
      ))}
      {blocked ? (
        <button aria-disabled="true" className="primary-button pkr-check-send" disabled type="button">{sendLabel}</button>
      ) : (
        <button className="secondary-button pkr-check-send" data-loading={sending} disabled={sending} onClick={onSendAnyway} type="button">
          {sending ? "Sending request..." : "Send anyway"}
        </button>
      )}
    </section>
  );
});

/** Send is waiting for the check (12 s at most): a picture and one short line. */
export function CheckingRequest() {
  return (
    <div className="pkr-checking" role="status">
      <ScanSearch aria-hidden="true" size={30} strokeWidth={1.9} />
      <span>Checking your request...</span>
    </div>
  );
}

/**
 * Lines the check moved to the right picture by itself (§10.8): the new picture, one short line, and Undo. Undo
 * puts the line back and that move is not offered again for this form.
 */
export function ReadyFixLines({ fixes, onUndo, disabled }: { fixes: readonly FixRecord[]; onUndo: (fix: FixRecord) => void; disabled: boolean }) {
  if (fixes.length === 0) return null;
  return (
    <ul aria-live="polite" className="pkr-fixes">
      {fixes.map((fix) => (
        <li className="pkr-fix" key={fix.id}>
          <ChoicePicture choice={{ label: "", action: { type: "set_kind", kind: fix.to } }} />
          <span className="pkr-fix-text" data-no-translate>{fix.text}</span>
          <button className="secondary-button pkr-fix-undo" disabled={disabled} onClick={() => onUndo(fix)} type="button">
            <Undo2 aria-hidden="true" size={18} />
            <span>Undo</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
