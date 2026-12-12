const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const indexSource = fs.readFileSync(
    path.join(__dirname, "..", "index.js"),
    "utf8",
);
const storageRulesSource = fs.readFileSync(
    path.join(__dirname, "..", "storage.rules"),
    "utf8",
);

function exportedFunctionSource(name, nextName) {
  const start = indexSource.indexOf(`exports.${name} =`);
  const end = nextName ?
    indexSource.indexOf(`exports.${nextName} =`, start) :
    indexSource.length;
  assert.ok(start >= 0 && end > start, `missing function source for ${name}`);
  return indexSource.slice(start, end);
}

test("deployed callables enforce App Check", () => {
  assert.doesNotMatch(indexSource, /enforceAppCheck:\s*false/);
  assert.doesNotMatch(indexSource, /onCall\(async/);

  const callableCount = (indexSource.match(/= onCall\(/g) || []).length;
  const appCheckCount = (
    indexSource.match(/enforceAppCheck:\s*ENFORCE_APP_CHECK/g) || []
  ).length;
  // Also `{...MARKETPLACE_PEOPLE_CALLABLE_OPTIONS, secrets: [...]}`: the
  // staff invitation callables that send WhatsApp add only their secrets.
  const sharedPeopleOptionUses = (
    indexSource.match(
        /onCall\(\s*(?:\{\s*\.\.\.)?MARKETPLACE_PEOPLE_CALLABLE_OPTIONS,/g,
    ) || []
  ).length;
  const sharedGuestOptionUses = (
    indexSource.match(
        /onCall\(\s*GUEST_TRACKING_CALLABLE_OPTIONS,/g,
    ) || []
  ).length;
  // The console totals callables share one options object
  // (CONSOLE_TOTALS_CALLABLE_OPTIONS), which itself enforces App Check.
  const sharedConsoleTotalsUses = (
    indexSource.match(/onCall\(\s*CONSOLE_TOTALS_CALLABLE_OPTIONS,/g) || []
  ).length;
  assert.match(indexSource, new RegExp(
      "const CONSOLE_TOTALS_CALLABLE_OPTIONS[\\s\\S]*?" +
      "enforceAppCheck:\\s*ENFORCE_APP_CHECK"));
  const sharedPeopleOptionsPattern =
    /const MARKETPLACE_PEOPLE_CALLABLE_OPTIONS[\s\S]*?enforceAppCheck:\s*/;
  assert.match(
      indexSource,
      new RegExp(
          `${sharedPeopleOptionsPattern.source}ENFORCE_APP_CHECK`,
      ),
  );
  assert.equal(
      appCheckCount - 3 + sharedPeopleOptionUses + sharedGuestOptionUses +
        sharedConsoleTotalsUses,
      callableCount,
  );
});

test("guest tracking is public-transport callable with a private projection",
    () => {
      assert.match(
          indexSource,
          /const GUEST_TRACKING_CALLABLE_OPTIONS[\s\S]*?invoker:\s*"public"/,
      );
      const source = exportedFunctionSource(
          "lookupGuestTracking",
          "resolveSignInIdentifier",
      );
      assert.match(source, /enforceCallableRateLimit/);
      assert.match(source, /findGuestTrackingRecord/);
      assert.doesNotMatch(source, /request\.auth/);
      assert.doesNotMatch(
          source,
          /receiverName|senderName|customerEmail|phone|address|price|payment/,
      );
      // The one thing a signed-in caller gets on top (docs/AIR_PACKAGES.md
      // §4.12): the package's photo links, and only as its own sender or
      // receiver. The gate lives in the helper, never in the projection.
      assert.match(source, /guestTrackingPhotoLinks\(db, request, /);
      const helperAt = indexSource.indexOf(
          "async function guestTrackingPhotoLinks(");
      assert.ok(helperAt > -1, "guestTrackingPhotoLinks missing");
      const links = indexSource.slice(helperAt,
          indexSource.indexOf("\nasync function ", helperAt + 1));
      assert.match(links, /if \(!lineBelongsToPhone\(found\.data, e164\)\)/);
      assert.match(links, /packageProof\.photoLink\(/);
    });

test("administrator and staff permissions fail closed", () => {
  assert.match(
      indexSource,
      /return String\(user\.adminRole \|\| ""\)\.trim\(\);/,
  );
  assert.doesNotMatch(indexSource, /role \|\| "superAdmin"/);
  assert.match(indexSource, /return permissions\.includes\(section\);/);
  assert.doesNotMatch(
      indexSource,
      /permissions\.length === 0 \|\| permissions\.includes\(section\)/,
  );
});

test("trusted manager provisioning creates a verified administrator", () => {
  const source = exportedFunctionSource(
      "createPlatformManager",
      "setPlatformAdminRole",
  );
  assert.match(
      source,
      /admin\.auth\(\)\.createUser\(\{[\s\S]*emailVerified:\s*true/,
  );
});

test("administrator role changes do not authorize the target as a caller",
    () => {
      const source = exportedFunctionSource(
          "setPlatformAdminRole",
          "listPlatformUsers",
      );
      assert.match(source, /getStoredUserProfile\(userId\)/);
      assert.doesNotMatch(source, /getUserProfile\(userId\)/);
    });

test("user role updates enforce the verified administrator caller contract",
    () => {
      const source = exportedFunctionSource(
          "updateUserRole",
          "requestOwnAccountDeletion",
      );
      assert.match(source, /getUserProfile\(callerUid\)/);
      assert.doesNotMatch(
          source,
          /collection\("users"\)[\s\S]*doc\(callerUid\)/,
      );
    });

test("credential-bearing callable payloads are not logged", () => {
  assert.doesNotMatch(
      indexSource,
      /logger\.(?:info|warn|error)\([^;]*data:\s*request\.data/s,
  );
});

test("runtime code does not bootstrap a hard-coded administrator", () => {
  const adminConsoleSource = fs.readFileSync(
      path.join(
          __dirname,
          "..", "..", "..",
          "admin_web", "src", "components", "admin-console.tsx",
      ),
      "utf8",
  );
  assert.doesNotMatch(indexSource, /PLATFORM_ADMIN_EMAIL/);
  assert.doesNotMatch(indexSource, /ensurePlatformAdminProfile/);
  assert.doesNotMatch(indexSource, /admin@gmail\.com/i);
  assert.doesNotMatch(adminConsoleSource, /ensurePlatformAdminProfile/);
  assert.doesNotMatch(adminConsoleSource, /admin@gmail\.com/i);
});

test("sign-in resolution does not disclose phone alias emails", () => {
  const resolver = indexSource.slice(
      indexSource.indexOf("exports.resolveSignInIdentifier"),
      indexSource.indexOf("exports.createCustomerUser"),
  );
  assert.doesNotMatch(resolver, /phoneSignInAliases/);
  assert.doesNotMatch(resolver, /normalizePhoneAlias/);
});

test("only verified phone synchronization reserves a phone alias", () => {
  const createCustomer = exportedFunctionSource(
      "createCustomerUser",
      "updateCustomerProfile",
  );
  const updateProfile = exportedFunctionSource(
      "updateCustomerProfile",
      "syncVerifiedCustomerPhone",
  );
  const syncPhone = exportedFunctionSource(
      "syncVerifiedCustomerPhone",
      "notifyCarPurchaseStatus",
  );

  assert.doesNotMatch(createCustomer, /phoneSignInAliases/);
  assert.match(
      updateProfile,
      /if \(phoneVerified\) \{[\s\S]*transaction\.set\(nextAliasRef/,
  );
  assert.match(
      updateProfile,
      /currentAliasSnap\?\.data\(\)\?\.uid === uid/,
  );
  assert.match(
      syncPhone,
      /currentAliasSnap\.data\(\)\?\.uid === uid/,
  );
});

test("Firestore values use the supported modular Admin SDK export", () => {
  assert.match(
      indexSource,
      /FieldValue:\s*FirestoreFieldValue,[\s\S]*firebase-admin\/firestore/,
  );
  assert.match(indexSource, /Timestamp:\s*FirestoreTimestamp,/);
  assert.doesNotMatch(indexSource, /admin\.firestore\.FieldValue/);
  assert.doesNotMatch(indexSource, /admin\.firestore\.Timestamp/);
});

test("payment cancellation never cancels a successful or in-flight charge",
    () => {
      const cancellations = [
        ["cancelPendingParkingReservation", "createStaffUser"],
        ["cancelPendingBarrelPoolDeposit", "decideBarrelPoolJoin"],
        ["cancelPendingBarrelShipment", "completeBarrelOrderPayment"],
        ["cancelPendingBarrelOrder", "createFreightShipmentPaymentIntent"],
        ["cancelPendingFreightShipment", "confirmFreightShipmentWeight"],
        [
          "cancelPendingBarrelDestinationChange",
          "createCarDepositPaymentIntent",
        ],
        ["cancelPendingCarPurchase", "completeCarDepositReservation"],
      ];
      for (const [name, nextName] of cancellations) {
        const source = exportedFunctionSource(name, nextName);
        assert.match(source, /retrieveStripePaymentIntent/);
        assert.match(source, /intent\.status === "succeeded"/);
        assert.match(source, /intent\.status === "processing"/);
        // Contract changed 2026-08-10 with the hold-first payment model:
        // requires_capture is a HELD payment, and cancelling it releases the
        // hold for free - that is the customer promise of the model. Only
        // genuinely in-flight ("processing") payments stay uncancellable, so
        // requires_capture must NOT appear in the refusal branch.
        assert.doesNotMatch(source, /intent\.status === "requires_capture"/);
        assert.match(source, /cancelStripePaymentIntent/);
        assert.match(source, /recoveredPayment:\s*true/);
      }
    });

test("payment completions reject simulated IDs outside simulation", () => {
  const completions = [
    ["completeParkingReservation", "cancelPendingParkingReservation"],
    ["completeBarrelPoolDepositPayment", "cancelPendingBarrelPoolDeposit"],
    ["completeBarrelPoolBalancePayment", "markBarrelPoolBalanceCollected"],
    ["completeBarrelShipmentPayment", "cancelPendingBarrelShipment"],
    ["completeBarrelOrderPayment", "cancelPendingBarrelOrder"],
    ["completeFreightShipmentPayment", "cancelPendingFreightShipment"],
    ["completeFreightSettlementPayment", "retryFreightSettlementRefunds"],
    ["completeBarrelDestinationChange", "cancelPendingBarrelDestinationChange"],
    ["completeCarPurchase", "cancelPendingCarPurchase"],
    ["completeCarDepositReservation", "markPaidHoldSold"],
    ["completePaidHoldExtensionPayment", "expirePaidCarHolds"],
  ];
  for (const [name, nextName] of completions) {
    const source = exportedFunctionSource(name, nextName);
    assert.match(source, /SIMULATE_PAYMENTS/, name);
    assert.match(source, /startsWith\("simulated_"\)/, name);
    assert.match(source, /Simulated [^"]+ payments? (?:are|is) disabled/, name);
    assert.doesNotMatch(
        source,
        /SIMULATE_PAYMENTS\s*\|\|[\s\S]{0,120}startsWith\("simulated_"\)/,
        name,
    );
  }
});

test("paid destination changes cannot redirect completed payouts", () => {
  const changeSource = exportedFunctionSource(
      "changeBarrelShipmentDestination",
      "completeBarrelDestinationChange",
  );
  assert.match(changeSource, /requireBarrelDestinationPayoutSafe/);
  assert.match(changeSource, /payoutStatus:\s*"destination_change_pending"/);
  assert.match(changeSource, /previousPayoutStatus/);
  assert.match(changeSource, /businessPayoutCents/);
  assert.match(changeSource, /platformFeeCents/);

  const completionSource = exportedFunctionSource(
      "completeBarrelDestinationChange",
      "cancelPendingBarrelDestinationChange",
  );
  assert.match(completionSource, /finalizePaidBarrelDestinationChange/);

  const cancellationSource = exportedFunctionSource(
      "cancelPendingBarrelDestinationChange",
      "createCarDepositPaymentIntent",
  );
  assert.match(cancellationSource, /finalizePaidBarrelDestinationChange/);
  assert.match(cancellationSource, /previousPayoutStatus/);
});

test("the Functions emulator cannot send outbound push notifications", () => {
  const start = indexSource.indexOf(
      "async function sendPreferenceNotification",
  );
  const end = indexSource.indexOf(
      "async function notifyAdminsForPlatformEvent",
      start,
  );
  const notificationSource = indexSource.slice(start, end);
  const emulatorGuard = notificationSource.indexOf(
      "process.env.FUNCTIONS_EMULATOR === \"true\"",
  );
  // The send itself is sendPushToTokens (ringing alerts, request_ring.js).
  const outboundSend = notificationSource.indexOf("sendPushToTokens(");

  assert.ok(emulatorGuard >= 0, "missing Functions emulator push guard");
  assert.ok(
      emulatorGuard < outboundSend,
      "the emulator guard must run before the outbound FCM call",
  );
});

test("support attachment access evaluates admin permissions once", () => {
  const start = storageRulesSource.indexOf("function canAccessSupportCase");
  const end = storageRulesSource.indexOf(
      "function validSupportUpload",
      start,
  );
  const supportAccessSource = storageRulesSource.slice(start, end);

  assert.ok(start >= 0 && end > start, "missing support access rules");
  assert.match(supportAccessSource, /hasAdminCapability\('support'\)/);
  assert.match(
      supportAccessSource,
      /canManageBusinessSupportAsMember\(firestore\.get/,
  );
  assert.doesNotMatch(
      supportAccessSource,
      /canManageBusinessSupport\(firestore\.get/,
  );
});

test("no callable is exported twice", () => {
  // A duplicate `exports.x = onCall(...)` is silently legal in JS: the last
  // definition wins and the earlier one becomes dead code that still reads
  // like it runs. That happened to cancelSecuredCustomerOrder on 2026-08-14 -
  // two versions were written and committed, and only re-reading the file
  // caught it. Deployment gives no warning, so the guard lives here.
  const names = [...indexSource.matchAll(/^exports\.([A-Za-z0-9_]+)\s*=/gm)]
      .map((m) => m[1]);
  const seen = new Set();
  const duplicates = [];
  for (const name of names) {
    if (seen.has(name)) duplicates.push(name);
    seen.add(name);
  }
  assert.deepEqual(duplicates, [], `duplicate exports: ${duplicates}`);
});
