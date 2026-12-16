import assert from "node:assert/strict";
import test from "node:test";

import { CUSTOMER_HEAD, applyCustomerHead, isCustomerTitle } from "./page-head.ts";

function fakeDoc(title: string) {
  const metas: Record<string, string> = {
    'meta[name="description"]': CUSTOMER_HEAD.en.description,
    'meta[property="og:title"]': CUSTOMER_HEAD.en.title,
    'meta[property="og:description"]': CUSTOMER_HEAD.en.description,
  };
  let writes = 0;
  const doc = {
    title,
    querySelector: (selector: string) => (selector in metas ? { getAttribute: () => metas[selector], setAttribute: (_: string, v: string) => { metas[selector] = v; writes += 1; } } : null),
  };
  return { doc, metas, writes: () => writes };
}

test("a French visit gets the exact French title and descriptions", () => {
  const { doc, metas } = fakeDoc(CUSTOMER_HEAD.en.title);
  assert.equal(applyCustomerHead(doc, "fr"), true);
  assert.equal(doc.title, "Envoyer un baril, des boîtes ou une voiture en Afrique de l’Ouest | Laawol");
  assert.equal(metas['meta[name="description"]'], "Dites-nous ce que vous envoyez. Les entreprises d’expédition vous envoient un prix sur WhatsApp. Rien à payer maintenant.");
  assert.equal(metas['meta[property="og:title"]'], doc.title);
});

test("it converges: a second run writes nothing, and English comes back", () => {
  const { doc, writes } = fakeDoc(CUSTOMER_HEAD.en.title);
  applyCustomerHead(doc, "fr");
  const after = writes();
  applyCustomerHead(doc, "fr");
  assert.equal(writes(), after);
  applyCustomerHead(doc, "en");
  assert.equal(doc.title, CUSTOMER_HEAD.en.title);
});

test("a console's own title is left alone", () => {
  const { doc } = fakeDoc("Shipments · Laawol Admin");
  assert.equal(isCustomerTitle(doc.title), false);
  assert.equal(applyCustomerHead(doc, "fr"), false);
  assert.equal(doc.title, "Shipments · Laawol Admin");
});
