// Допоміжні функції для роботи з емуляторами Firebase (REST, обхід правил через "Bearer owner")
export const PROJECT = "id4drive-booking-44182";
export const NS = `${PROJECT}-default-rtdb`;
export const ADMIN_UID = "IjyqouYBDUg5KGzs3U27PUcs8Uj1";
export const ADMIN_EMAIL = "e2e-admin@test.local";
export const ADMIN_PASS = "e2e-pass-123";
const DB = process.env.FIREBASE_DATABASE_EMULATOR_HOST || "127.0.0.1:9000";
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const H = { "Content-Type": "application/json", Authorization: "Bearer owner" };

export async function dbGet(path) {
  const r = await fetch(`http://${DB}/${path}.json?ns=${NS}`, { headers: H });
  return r.json();
}
export async function dbSet(path, val) {
  const r = await fetch(`http://${DB}/${path}.json?ns=${NS}`, { method: "PUT", headers: H, body: JSON.stringify(val) });
  if (!r.ok) throw new Error(`dbSet ${path}: ${r.status} ${await r.text()}`);
}
export async function resetAuth() {
  await fetch(`http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
  const r = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, {
    method: "POST", headers: H, body: JSON.stringify({ localId: ADMIN_UID, email: ADMIN_EMAIL, password: ADMIN_PASS }),
  });
  if (!r.ok) throw new Error(`createUser: ${r.status} ${await r.text()}`);
}
