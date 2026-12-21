"use strict";

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const {requestCustomerLanguage, supportCustomerLanguage, writtenLanguage} =
  require("../customer_language");

describe("the language a customer writes in", () => {
  it("reads French and English words", () => {
    for (const text of ["des habits pour ma mère", "Bonjour", "2 sacs de riz",
      "vêtements", "VETEMENTS ET CHAUSSURES", "J’ai une question",
      "c'est pour les enfants"]) {
      assert.equal(writtenLanguage(text), "fr", text);
    }
    for (const text of ["clothes for my mother", "Hello", "Where is my box?",
      "shoes and books"]) assert.equal(writtenLanguage(text), "en", text);
  });

  it("says nothing for brands, names and numbers", () => {
    for (const text of ["", "iPhone 13", "Eau de parfum", "Le Creuset",
      "Crème de la Mer", "La Roche Posay", "Des Moines MA", "Les Paul",
      "non stick pan", "TV 55", "👍", null, undefined, 42]) {
      assert.equal(writtenLanguage(text), "", String(text));
    }
  });

  it("takes the stronger side when both are there", () => {
    assert.equal(writtenLanguage("Clothes, des habits pour ma mère"), "fr");
    assert.equal(writtenLanguage("Hello merci"), "");
  });

  it("a request: French words win over an English screen, never the reverse",
      () => {
        const of = (language, description, extra = {}) =>
          requestCustomerLanguage({language, pieces: [{description}],
            ...extra});
        assert.equal(of("en", "des habits pour ma mère"), "fr");
        assert.equal(of("en", "clothes for my mother"), "en");
        assert.equal(of("en", ""), "en");
        assert.equal(of("fr", "clothes for my mother"), "fr");
        assert.equal(of("en", "", {pickup: {note: "Appelez, merci"}}), "fr");
        assert.equal(requestCustomerLanguage({language: "en",
          pieces: [null, {inside: {otherText: "jouets"}}]}), "fr");
        assert.equal(requestCustomerLanguage({language: "es"}), "");
        assert.equal(requestCustomerLanguage(null), "");
      });

  it("support: words, then what we knew, then the screen", () => {
    const of = supportCustomerLanguage;
    assert.equal(of({text: "Bonjour", previous: "en", screen: "en"}), "fr");
    assert.equal(of({text: "ok", previous: "fr", screen: "en"}), "fr");
    assert.equal(of({text: "ok", screen: "en"}), "en");
    assert.equal(of({text: "ok", profile: "fr"}), "fr");
    assert.equal(of({text: "ok", profile: "en"}), "", "may be a guess");
    assert.equal(of(), "");
  });
});
