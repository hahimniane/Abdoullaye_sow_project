"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";

import { BARREL_PRICE_SWITCH_DOC, barrelPricesHiddenIn, businessNamesHiddenIn } from "@/lib/barrel-price-switch";
import { auth, db } from "@/lib/firebase";

export type BarrelPriceSwitchState = "loading" | "failed" | "hidden" | "shown";
export type HiddenSwitches = { barrels: BarrelPriceSwitchState; names: BarrelPriceSwitchState };

const both = (state: BarrelPriceSwitchState): HiddenSwitches => ({ barrels: state, names: state });

/** The live "Barrel prices" and "Company names" switches; "failed" when they cannot be read, so a button is never offered on a guess. */
export function useBarrelPriceSwitch(previewMode: boolean): HiddenSwitches {
  const [state, setState] = useState<HiddenSwitches>(() => both(previewMode ? "shown" : "loading"));
  useEffect(() => {
    if (previewMode) return undefined;
    return onSnapshot(
      doc(db, ...BARREL_PRICE_SWITCH_DOC),
      (snap) => setState({
        barrels: barrelPricesHiddenIn(snap.data()) ? "hidden" : "shown",
        names: businessNamesHiddenIn(snap.data()) ? "hidden" : "shown",
      }),
      () => setState(both("failed")),
    );
  }, [previewMode]);
  return state;
}

/** Super admins only (the rules refuse others). One field at a time: one switch never moves the other. */
async function saveSwitch(field: "barrelPricesHidden" | "businessNamesHidden", hidden: boolean): Promise<void> {
  await setDoc(
    doc(db, ...BARREL_PRICE_SWITCH_DOC),
    { [field]: hidden, updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.uid || "" },
    { merge: true },
  );
}

export const saveBarrelPricesHidden = (hidden: boolean) => saveSwitch("barrelPricesHidden", hidden);
export const saveBusinessNamesHidden = (hidden: boolean) => saveSwitch("businessNamesHidden", hidden);
