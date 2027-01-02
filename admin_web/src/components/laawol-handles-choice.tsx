"use client";

// The three picture-button questions of "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §1): how, what
// matters, ready. One tap answers and moves on. Words come from lib/laawol-handles.ts (both languages,
// data-no-translate); most customers read little, so each button is a picture with few words.

import type { ReactNode } from "react";
import { Calculator, Check, ChevronRight, PackageCheck, PiggyBank, Scale, Zap } from "lucide-react";

import { words, type HandledChoice, type Priority } from "@/lib/laawol-handles";
import type { Lang } from "@/lib/package-requests";

/** One "$" price card; `checked` puts the green check on it. */
function PriceCard({ checked = false }: { checked?: boolean }) {
  return (
    <span className="lh-card">
      <b>$</b>
      <i />
      {checked && <span className="lh-card-check"><Check size={16} strokeWidth={4} /></span>}
    </span>
  );
}

function PictureButton({ art, title, line, selected, onClick }: { art: ReactNode; title: string; line: string; selected: boolean; onClick: () => void }) {
  return (
    <button aria-pressed={selected} className={`lh-choice ${selected ? "active" : ""}`} onClick={onClick} type="button">
      <span aria-hidden="true" className="lh-art">{art}</span>
      <span className="lh-words" data-no-translate data-speak="">
        <strong>{title}</strong>
        <small>{line}</small>
      </span>
      <span aria-hidden="true" className="lh-go">{selected ? <Check size={20} strokeWidth={3.5} /> : <ChevronRight size={22} strokeWidth={3} />}</span>
    </button>
  );
}

export function HowQuestion({ lang, how, onPick }: { lang: Lang; how: HandledChoice["how"]; onPick: (how: "laawol" | "self") => void }) {
  const w = words(lang);
  return (
    <>
      <h2 data-no-translate id="lh-how-q">{w.howTitle}</h2>
      <div aria-labelledby="lh-how-q" className="lh-choices" role="group">
        <PictureButton art={<PriceCard checked />} line={w.laawolLine} onClick={() => onPick("laawol")} selected={how !== "self"} title={w.laawol} />
        <PictureButton art={<><PriceCard /><PriceCard /><PriceCard /></>} line={w.compareLine} onClick={() => onPick("self")} selected={how === "self"} title={w.compare} />
      </div>
    </>
  );
}

export function PriorityQuestion({ lang, priority, onPick }: { lang: Lang; priority: Priority; onPick: (priority: Priority) => void }) {
  const w = words(lang);
  return (
    <>
      <h2 data-no-translate id="lh-priority-q">{w.priorityTitle}</h2>
      <div aria-labelledby="lh-priority-q" className="lh-choices" role="group">
        <PictureButton art={<Scale size={40} />} line={w.bothLine} onClick={() => onPick("both")} selected={priority === "both"} title={w.both} />
        <PictureButton art={<PiggyBank size={40} />} line={w.priceLine} onClick={() => onPick("price")} selected={priority === "price"} title={w.price} />
        <PictureButton art={<Zap size={40} />} line={w.fastLine} onClick={() => onPick("fast")} selected={priority === "fast"} title={w.fast} />
      </div>
    </>
  );
}

export function ReadyQuestionScreen({ lang, ready, onPick }: { lang: Lang; ready: boolean; onPick: (ready: boolean) => void }) {
  const w = words(lang);
  return (
    <>
      <h2 data-no-translate id="lh-ready-q">{w.readyTitle}</h2>
      <div aria-labelledby="lh-ready-q" className="lh-choices" role="group">
        <PictureButton art={<PackageCheck size={40} />} line={w.readyYesLine} onClick={() => onPick(true)} selected={ready} title={w.readyYes} />
        <PictureButton art={<Calculator size={40} />} line={w.readyNoLine} onClick={() => onPick(false)} selected={!ready} title={w.readyNo} />
      </div>
    </>
  );
}
