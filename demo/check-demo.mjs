import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/i)?.[1];
assert.ok(script, "Le script de démonstration doit exister.");
new Function(script);

for (const role of ["pasteur", "responsable", "comptable", "membre", "visiteur"]) {
  assert.ok(html.includes('value="' + role + '"'), "Profil manquant : " + role);
}
assert.match(script, /function canAttendance\(\)\{return current==="pasteur"\|\|current==="responsable"\|\|\(current==="membre"&&demoMemberAuthorized\)\}/);
assert.match(script, /if\(current==="comptable"\)return name==="Comptabilité \(département\)";/);
assert.match(script, /function canLedger\(name\)\{if\(current==="pasteur"\)return true;/);
assert.match(html, /id="authorizationControl" hidden/);
assert.match(script, /if\(current!=="responsable"&&current!=="pasteur"\)\{\$\("memberAuthorized"\)\.checked=demoMemberAuthorized;return\}/);
assert.match(html, /Comptabilité de l'Église — caisse centrale/);
assert.match(html, /"Comptabilité de l'Église — caisse centrale":150000/, "La caisse centrale doit être restaurée sous son identifiant exact.");
assert.match(html, /demoMemberAuthorized=false;\$\("memberAuthorized"\)\.checked=false;/, "La réinitialisation doit retirer toute autorisation temporaire de pointage.");
assert.match(html, /localStorage/);
assert.doesNotMatch(html, /supabase\.co|firebaseapp\.com|createClient\s*\(/i);
console.log("SION demo isolation: all checks passed.");
