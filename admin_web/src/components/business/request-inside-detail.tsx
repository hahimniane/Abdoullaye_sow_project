"use client";

import { ExternalLink } from "lucide-react";
import { insideLines, marketPriceUrl, readInside } from "@/lib/package-inside";

/** A request piece's `inside`, read back (null when the customer did not tap any). */
export function pieceInside(piece: unknown) {
  return readInside(piece && typeof piece === "object" ? (piece as Record<string, unknown>).inside : null);
}

/**
 * An air package as staff read it (docs/PACKAGE_INSIDE.md, board 21):
 * electronics with the price the customer paid ("price it on the value"),
 * then what gets weighed, with the weight the customer said. Nothing renders
 * for a piece without an inside.
 */
export function RequestInsideDetail({ piece, lang }: { piece: unknown; lang: "en" | "fr" }) {
  const inside = pieceInside(piece);
  if (!inside) return null;
  const lines = insideLines(inside, lang);
  return (
    <span className="pkq-inside">
      <small className="pkq-inside-title">Inside</small>
      {lines.electronics.map((line, index) => (
        <span className="pkq-inside-line" key={line}>
          <strong data-no-translate>{line}</strong>
          <small className="pkq-muted">Price it on the value.</small>
          {marketPriceUrl(inside.electronics[index]) && (
            <a className="pkq-inside-price" href={marketPriceUrl(inside.electronics[index])} rel="noopener noreferrer" target="_blank"><span>See today’s price</span><ExternalLink aria-hidden="true" size={16} /></a>
          )}
        </span>
      ))}
      {(lines.goods || lines.weight) && (
        <span className="pkq-inside-line">
          {lines.goods && <strong data-no-translate>{lines.goods}</strong>}
          <small className="pkq-muted">
            {lines.weight ? <span data-no-translate>{`${lines.weight} · `}</span> : <><span>The customer did not give the weight.</span>{" "}</>}
            <span>Weigh it at drop-off.</span>
          </small>
        </span>
      )}
    </span>
  );
}
