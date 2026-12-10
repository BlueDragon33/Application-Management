import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

const auth = fs.readFileSync("worker/production-auth.ts", "utf8");
const client = fs.readFileSync("app/session-activity.tsx", "utf8");
const day = 86400, idle = 30 * day, max = 90 * day, hour = 3600;
const sql = auth.match(/"(UPDATE control_sessions SET expires_at=MIN[^"]+)"/)?.[1];
assert.ok(sql, "actual renewal SQL");
const readSql = auth.match(/"(SELECT s.expires_at FROM control_sessions s JOIN control_accounts[^"]+)"/)?.[1];
assert.ok(readSql, "actual cookie recovery SQL");
function fixture(method = "google", expiry = idle, status = "active") {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync("drizzle/0004_production_accounts.sql", "utf8"));
  db.exec(fs.readFileSync("drizzle/0013_totp_step_up.sql", "utf8"));
  db.prepare("INSERT INTO control_accounts(email,display_name,password_salt,password_hash,status) VALUES ('a','A','s','h',?)").run(status);
  db.prepare("INSERT INTO control_sessions(session_id_hash,email,expires_at,created_at,last_seen_at,auth_method,step_up_at) VALUES ('s','a',?,0,0,?,123)").run(expiry,method);
  const renew = now => db.prepare(sql.replace(/\?([1-5])/g, "$$$1")).get({"$1":"s","$2":now,"$3":max,"$4":idle,"$5":hour});
  const recover = now => db.prepare(readSql.replace(/\?([1-4])/g, (_, n) => "$" + n)).get({"$1":"s","$2":now,"$3":max,"$4":idle});
  const read = () => db.prepare("SELECT * FROM control_sessions").get();
  return { db, renew, read, recover };
}
test("new Google sessions 30 days; recovery remains 12 hours and cap is enforced at identity read", () => {
  assert.match(auth,/GOOGLE_SESSION_IDLE_SECONDS = 30 \* 24 \* 60 \* 60/);
  assert.match(auth,/GOOGLE_SESSION_MAX_AGE_SECONDS = 90 \* 24 \* 60 \* 60/);
  assert.match(auth,/authMethod === "google" \? GOOGLE_SESSION_IDLE_SECONDS : SESSION_TTL_SECONDS/);
  assert.match(auth,/row\.created_at \+ GOOGLE_SESSION_MAX_AGE_SECONDS <= now/);
});
test("real SQL slides expiry, caps at 90 days, does not update MFA or duplicate a row", () => {
  const f=fixture();
  assert.equal(f.renew(hour-1),undefined);
  assert.equal(f.renew(day).expires_at,31*day);
  assert.equal(f.renew(day),undefined);
  assert.equal(f.recover(day).expires_at,31*day);
  assert.equal(f.renew(29*day).expires_at,59*day);
  assert.equal(f.renew(58*day).expires_at,88*day);
  assert.equal(f.renew(87*day).expires_at,max);
  assert.equal(f.renew(max),undefined);
  assert.equal(f.recover(max),undefined);
  assert.equal(f.read().step_up_at,123);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM control_sessions").get().n,1);
  f.db.close();
});
test("expired, legacy, recovery, inactive and revoked sessions cannot renew", () => {
  for (const [method,expiry,status,now] of [
    ["google",idle,"active",idle],["google",43200,"active",hour],
    ["password",idle,"active",day],["google",idle,"inactive",day],
  ]) {
    const f=fixture(method,expiry,status);
    assert.equal(f.renew(now),undefined);
    assert.equal(f.recover(now),undefined);
    assert.equal(f.read().expires_at,expiry);
    f.db.close();
  }
  const f=fixture();f.db.exec("DELETE FROM control_sessions");
  assert.equal(f.renew(day),undefined);
  assert.equal(f.recover(day),undefined);
  assert.equal(f.read(),undefined);f.db.close();
});
test("renewal is same-origin and explicit; secure cookie and no background polling", () => {
  assert.match(auth,/request\.headers\.get\("origin"\) !== new URL\(request\.url\)\.origin/);
  assert.match(auth,/HttpOnly; Secure; SameSite=Lax/);
  assert.match(client,/event\.isTrusted/);
  assert.match(client,/visibilityState !== "visible"/);
  assert.doesNotMatch(client,/setInterval|localStorage|document\.cookie|location\.reload/);
});
