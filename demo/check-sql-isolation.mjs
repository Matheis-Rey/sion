import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations");
const files = new Set(readdirSync(root));
const read = (name) => {
  assert.ok(files.has(name), "Migration manquante : " + name);
  return readFileSync(resolve(root, name), "utf8");
};
const includes = (source, fragment, message) =>
  assert.ok(source.includes(fragment), message || "Fragment SQL manquant : " + fragment);

const accounting = read("20261212180000_fix_department_accounting_isolation_and_workflow.sql");
const accountingCleanup = read("20261212183000_remove_legacy_broad_accounting_policies.sql");
const accountingAudit = read("20261212190000_scope_department_accounting_audit.sql");
const comptaScope = read("20261212214000_keep_comptabilite_department_independent_from_church_central.sql");
const hardening = read("20261212220000_sion_security_least_privilege_and_search_path_hardening.sql");
const attendance = read("20261211175200_pointage_general_v1.sql");
const attendanceCards = read("20261211175830_pointage_general_member_cards.sql");
const attendanceEnabled = read("20261212233000_sion_attendance_only_enabled_departments.sql");

for (const table of [
  "accounting_accounts", "accounting_transactions", "accounting_transaction_events",
  "accounting_budgets", "accounting_projects", "accounting_commitments",
  "accounting_period_closures"
]) {
  assert.match(accounting, new RegExp("create policy " + table + "_"), "Politiques de portée absentes pour " + table);
}

includes(accounting, "scope = 'central' and department_id is null", "La caisse centrale doit rester sans département.");
includes(accounting, "scope = 'department' and department_id is not null", "Les caisses départementales doivent rester rattachées à leur département.");
includes(accounting, "a.scope = 'central' and a.department_id is null", "Une écriture centrale doit utiliser une caisse centrale.");
includes(accounting, "a.scope = 'department'\n        and a.department_id = accounting_transactions.department_id", "Une écriture départementale doit utiliser la caisse de son propre département.");
includes(accounting, "c.department_id is not distinct from new.department_id", "Les clôtures doivent être limitées au même grand livre.");
includes(accounting, "t.department_id is not distinct from new.department_id", "Le contrôle des écritures en attente doit rester limité au même grand livre.");
includes(accounting, "dl.department_id = accounting_transactions.department_id", "Les responsables doivent être limités à leur département.");
includes(accountingCleanup, "drop policy if exists accounting_budgets_admin_insert", "Les anciennes politiques globales doivent être retirées.");
includes(accountingCleanup, "drop policy if exists accounting_projects_admin_update", "Les anciennes politiques globales de modification doivent être retirées.");
includes(accountingAudit, "a.scope = 'department'", "L'audit des caisses doit respecter le périmètre départemental.");
includes(accountingAudit, "a.scope = 'central' and a.department_id is null", "L'audit central doit rester distinct.");

assert.match(comptaScope, /public\.is_pastor\(\)[\s\S]*member_permissions/, "Le droit central doit dépendre du Pasteur ou d'une permission explicite.");
assert.doesNotMatch(comptaScope, /d\.code\s*=\s*'comptabilite'/, "Le responsable du département Comptabilité ne doit pas recevoir automatiquement l'accès central.");

includes(attendance, "department_attendance_events", "Le journal des pointages doit exister.");
includes(attendance, "department_attendance_authorization_events", "Le journal des autorisations doit exister.");
includes(attendance, "new.marked_by := v_actor", "L'acteur du pointage doit être imposé côté base.");
includes(attendance, "'correction'", "Les corrections doivent être historisées.");
includes(attendance, "Africa/Abidjan", "Le calcul du retard doit utiliser le fuseau de Côte d'Ivoire.");
includes(attendance, "new.member_id <> old.member_id", "L'identité du membre pointé doit être verrouillée.");
includes(attendanceCards, "m.user_id is not null", "Une autorisation doit cibler un compte utilisateur.");
includes(attendanceCards, "coalesce(m.mdp_temporaire, false) = false", "Un compte avec mot de passe temporaire ne doit pas être autorisé au pointage.");
includes(attendanceEnabled, "d.pointage IS TRUE", "Le pointage doit être limité aux départements activés.");
includes(attendanceEnabled, "a.revoked_at IS NULL", "Une autorisation retirée ne doit plus permettre de pointer.");
includes(attendanceEnabled, "m.compte_actif IS TRUE", "L'opérateur doit disposer d'un compte actif.");

includes(hardening, "REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon", "Les tables applicatives ne doivent pas être exposées au rôle anon.");
includes(hardening, "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public", "Les futurs objets doivent conserver le principe du moindre privilège.");

console.log("SION SQL static isolation audit: all checks passed.");
console.log("Note: vérification statique des migrations uniquement; aucune base Supabase n'a été modifiée ni interrogée.");
