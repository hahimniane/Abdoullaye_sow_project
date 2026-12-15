"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import {
  parseTestRecords,
  TEST_RECORDS_DOC,
  withTestMark,
  type TestRecordKind,
  type TestRecords,
} from "@/lib/test-records";

/**
 * The live list of test records (platformConfig/testRecords: admins read,
 * super admins write, per firestore.rules). Starts empty and stays empty if
 * the read fails, so nothing is ever hidden by mistake.
 */
export function useTestRecords(): TestRecords {
  const [records, setRecords] = useState<TestRecords>({});
  useEffect(() => {
    const ref = doc(db, ...TEST_RECORDS_DOC);
    return onSnapshot(
      ref,
      (snap) => setRecords(parseTestRecords(snap.exists() ? snap.data() : null)),
      () => setRecords({}),
    );
  }, []);
  return records;
}

/** Marks or unmarks one record. Super admins only (the rules refuse others). */
export async function saveTestMark(
  current: TestRecords,
  input: { kind: TestRecordKind; id: string; label: string; test: boolean },
): Promise<void> {
  const next = withTestMark(current, {
    ...input,
    by: auth.currentUser?.uid || "",
    at: Date.now(),
  });
  await setDoc(doc(db, ...TEST_RECORDS_DOC), {
    entries: next,
    updatedAt: serverTimestamp(),
    updatedBy: auth.currentUser?.uid || "",
  });
}
