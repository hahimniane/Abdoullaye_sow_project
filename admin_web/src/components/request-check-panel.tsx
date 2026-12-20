"use client";

import { forwardRef } from "react";
import { Apple, Footprints, Laptop, Pencil, Pill, Shirt, Smartphone, Sparkles, Tablet, Tv, X, type LucideIcon } from "lucide-react";

import { mustAnswer, type CheckChoice, type CheckQuestion } from "@/lib/request-check";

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
