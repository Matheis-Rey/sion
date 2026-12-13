import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\\s\\S]*?)<\\/script>/i)?.[1];
assert.ok(script, "Le script de démonstration doit exister.");
new Function(script); // vérification syntaxique uniquement

for (const role of ["pasteur", "responsable", "comptable", "membre", "visiteur"]) {
  assert.ok(html.includes('value="' + role + '"'), "Profil manquant : " + role);
}
assert.match(script, /function canAttendance\(\)\{return current==="pasteur"\|\|current==="responsable"\}/,
  "Seuls Pasteur et Responsable peuvent modifier le pointage dans cette maquette.");
assert.match(script, /if\(current==="comptable"\)return name==="Comptabilité \(département\)";/,
  "Le profil Comptabilité doit être limité à sa caisse départementale.");
assert.match(script, /function canLedger\(name\)\{if\(current==="pasteur"\)return true;/,
  "La caisse centrale doit rester sous contrôle du Pasteur dans cette maquette.");
assert.match(html, /id="authorizationControl" hidden/,
  "Le contrôle d'autorisation ne doit pas être exposé au profil membre.");
assert.match(html, /Comptabilité de l'Église — caisse centrale/,
  "La caisse centrale doit être identifiée séparément.");
assert.match(html, /localStorage/,
  "Les données de démonstration doivent rester locales.");
assert.doesNotMatch(html, /supabase\.co|firebaseapp\.com|createClient\s*\(/i,
  "La page de démonstration ne doit contacter aucun backend.");
console.log("SION demo isolation: 9 checks passed.");
