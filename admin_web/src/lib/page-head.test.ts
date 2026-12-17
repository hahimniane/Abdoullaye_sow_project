import assert from "node:assert/strict";
import test from "node:test";

import { CUSTOMER_HEAD, applyCustomerHead, isCustomerTitle, setTabTitle } from "./page-head.ts";

type Meta = { attrs: Record<string, string>; getAttribute(n: string): string | null; setAttribute(n: string, v: string): void };
const meta = (attrs: Record<string, string>): Meta => ({ attrs, getAttribute: (n) => attrs[n] ?? null, setAttribute: (n, v) => void (attrs[n] = v) });

function fakeDoc(title: string, extra: Meta[] = []) {
  const text = { nodeType: 3, nodeValue: title };
  const metas: Meta[] = [
    meta({ name: "description", content: CUSTOMER_HEAD.en.description }),
    meta({ property: "og:title", content: CUSTOMER_HEAD.en.title }),
    meta({ property: "og:description", content: CUSTOMER_HEAD.en.description }),
    ...extra,
  ];
  const matches = (m: Meta, selector: string) => {
    const [, key, name] = /meta\[(\w+)="([^"]+)"\]/.exec(selector) ?? [];
    return m.attrs[key] === name;
  };
  const doc = {
    get title() { return text.nodeValue ?? ""; },
    set title(v: string) { text.nodeValue = v; (doc as { replaced?: boolean }).replaced = true; },
    replaced: false,
    querySelector: (s: string) => (s === "title" ? { firstChild: text, textContent: text.nodeValue } : null),
    querySelectorAll: (s: string) => metas.filter((m) => matches(m, s)),
    createElement: () => meta({}),
    head: { appendChild: (m: Meta) => void metas.push(m) },
  };
  return { doc, metas, text };
}

test("a French visit gets the exact French title and descriptions, on every matching tag", () => {
  const { doc, metas } = fakeDoc(CUSTOMER_HEAD.en.title, [meta({ property: "og:title", content: "dup" }), meta({ name: "description", content: "dup" })]);
  assert.equal(applyCustomerHead(doc, "fr"), true);
  assert.equal(doc.title, "Envoyer un baril, des boîtes ou une voiture en Afrique de l’Ouest | Laawol");
  for (const m of metas.filter((x) => x.attrs.name === "description")) assert.equal(m.attrs.content, CUSTOMER_HEAD.fr.description);
  for (const m of metas.filter((x) => x.attrs.property === "og:title")) assert.equal(m.attrs.content, doc.title);
});

test("the title's own text node is changed in place, never replaced", () => {
  const { doc, text } = fakeDoc(CUSTOMER_HEAD.en.title);
  applyCustomerHead(doc, "fr");
  assert.equal(doc.replaced, false, "document.title was not assigned");
  assert.equal(text.nodeValue, CUSTOMER_HEAD.fr.title);
});

test("a missing tag is created once; existing ones are never duplicated; a second run writes nothing", () => {
  const { doc, metas } = fakeDoc(CUSTOMER_HEAD.en.title);
  applyCustomerHead(doc, "fr");
  const count = metas.length;
  assert.equal(metas.filter((m) => m.attrs.name === "twitter:title").length, 1);
  applyCustomerHead(doc, "fr");
  assert.equal(metas.length, count);
  applyCustomerHead(doc, "en");
  assert.equal(doc.title, CUSTOMER_HEAD.en.title);
});

test("a console's own title is left alone", () => {
  const { doc } = fakeDoc("Shipments · Laawol Admin");
  assert.equal(isCustomerTitle(doc.title), false);
  assert.equal(applyCustomerHead(doc, "fr"), false);
  assert.equal(doc.title, "Shipments · Laawol Admin");
  setTabTitle(doc, "Autre");
  assert.equal(doc.title, "Autre");
});
