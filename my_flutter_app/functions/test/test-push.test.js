// Owner, 2026-12-14: "test sending something to my phone". The admin
// console's "Send a test push" must reach the admin's own phones only, and
// say plainly when no phone can get it.
const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "index.js"), "utf8");
const start = source.indexOf("async function sendTestPushToSelf(");
const helper = source.slice(start, source.indexOf("\n}\n", start));
const callable = source.slice(
    source.indexOf("exports.sendTestNotificationDelivery = onCall("),
    source.indexOf("exports.sendTestNotificationDelivery = onCall(") + 1500);

describe("test push to the admin's own phone", () => {
  it("is a super-admin-only channel of the existing test callable", () => {
    assert.ok(start > 0);
    assert.match(callable, /requireSuperAdmin\(/);
    assert.match(callable, /\["email", "sms", "push"\]/);
    assert.ok(callable.indexOf("requireSuperAdmin(") <
      callable.indexOf("sendTestPushToSelf("));
  });
  it("only reads the caller's own enabled phones", () => {
    assert.match(helper,
        /collection\("users"\)\.doc\(uid\)\.collection\("fcmTokens"\)/);
    assert.match(helper, /where\("enabled", "==", true\)/);
  });
  it("says when no phone is signed in, and when every phone refused", () => {
    assert.match(helper, /no_push_device/);
    assert.match(helper, /push_refused/);
  });
  it("is written in the admin's language", () => {
    assert.match(helper, /recipientLanguage\(profile\) === "fr"/);
    assert.match(helper, /Les notifications arrivent bien/);
  });
});
