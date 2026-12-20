"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";

import { BARREL_PRICE_SWITCH_DOC, barrelPricesHiddenIn } from "@/lib/barrel-price-switch";
import { auth, db } from "@/lib/firebase";

export type BarrelPriceSwitchState = "loading" | "failed" | "hidden" | "shown";

/** The live "Barrel prices" switch; "failed" when it cannot be read, so the button is never offered on a guess. */
export function useBarrelPriceSwitch(previewMode: boolean): BarrelPriceSwitchState {
  const [state, setState] = useState<BarrelPriceSwitchState>(previewMode ? "shown" : "loading");
  useEffect(() => {
    if (previewMode) return undefined;
    return onSnapshot(
      doc(db, ...BARREL_PRICE_SWITCH_DOC),
      (snap) => setState(barrelPricesHiddenIn(snap.data()) ? "hidden" : "shown"),
      () => setState("failed"),
    );
  }, [previewMode]);
  return state;
}

/** Super admins only (the rules refuse others). */
export async function saveBarrelPricesHidden(hidden: boolean): Promise<void> {
  await setDoc(
    doc(db, ...BARREL_PRICE_SWITCH_DOC),
    { barrelPricesHidden: hidden, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.uid || "" },
    { merge: true },
  );
}
