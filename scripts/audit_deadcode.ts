/**
 * Auditoria de codi mort (només lectura).
 * 1) exports de src/lib + src/components sense cap import en tot el repo
 * 2) dependències de package.json sense cap import/require
 * 3) fitxers del repo mai importats ni referenciats
 * Executar: bun scripts/audit_deadcode.ts
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const allRepoFiles = walk(ROOT)
  .map((p) => relative(ROOT, p))
  .filter((p) => !p.startsWith("node_modules") && !p.startsWith(".git") && !p.startsWith(".next"));

const codeFiles = allRepoFiles.filter((f) => /\.(ts|tsx|js|mjs|sh|py)$/.test(f) || f === "bun.lock" || f === "package-lock.json");
const bigText = codeFiles.map((f) => `${f}\n${readFileSync(join(ROOT, f), "utf8")}`).join("\n");

// ---------- 1) exports sense ús ----------
const libFiles = allRepoFiles.filter((f) => /^src\/(lib|hooks|data)\//.test(f) && /\.tsx?$/.test(f));
const componentFiles = allRepoFiles.filter((f) => /^src\/components\//.test(f) && /\.tsx?$/.test(f));

function exportedNames(file: string): { names: string[]; isDefault: boolean; kindOf: Map<string, "value" | "type"> } {
  const src = readFileSync(join(ROOT, file), "utf8");
  const names = new Set<string>();
  const kindOf = new Map<string, "value" | "type">();
  const re = /export\s+(?:async\s+)?(const|function|class|type|interface|enum)\s+([A-Za-z0-9_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    names.add(m[2]);
    kindOf.set(m[2], m[1] === "type" || m[1] === "interface" ? "type" : "value");
  }
  const reAlias = /export\s*\{([^}]+)\}/g;
  while ((m = reAlias.exec(src))) {
    for (const part of m[1].split(",")) {
      const n = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (n && !kindOf.has(n)) { names.add(n); kindOf.set(n, "value"); }
    }
  }
  const isDefault = /export\s+default\b/.test(src);
  return { names: [...names], isDefault, kindOf };
}

function usageCount(name: string): number {
  // comptar aparicions fora de la pròpia declaració (aprox: totes - 1 si només la declaració)
  const re = new RegExp(`\\b${name}\\b`, "g");
  const hits = [...bigText.matchAll(re)].length;
  return hits;
}

console.log("== VALUE EXPORTS (funcions/consts) MAI IMPORTATS EN CAP ALT FITXER ==");
for (const f of libFiles) {
  const { names, kindOf } = exportedNames(f);
  const own = readFileSync(join(ROOT, f), "utf8");
  for (const n of names) {
    if (kindOf.get(n) === "type") continue; // els tipus es tracten a part
    // imports d'aquest nom en ALTRES fitxers (excloem el propi fitxer del bigText)
    const others = bigText.split(`\n${f}\n`).join("");
    const importRe = new RegExp(`import\\s+\\{[^}]*\\b${n}\\b[^}]*\\}\\s+from|import\\s+${n}\\s+from`, "g");
    const importHits = [...others.matchAll(importRe)].length;
    const ownLocal = (own.match(new RegExp(`\\b${n}\\b`, "g")) || []).length;
    if (importHits === 0 && ownLocal <= 1) {
      console.log(`  MORT  ${f}: ${n} (mai importat, no usat ni internament)`);
    } else if (importHits === 0 && ownLocal > 1) {
      console.log(`  EXPORT-SOBRANT  ${f}: ${n} (usat només dins del seu fitxer)`);
    }
  }
}

console.log("\n== TIPUS EXPORTATS MAI IMPORTATS EN ALTRES FITXERS (cosmètic) ==");
const typeOnly: string[] = [];
for (const f of libFiles) {
  const { names, kindOf } = exportedNames(f);
  const others = bigText.split(`\n${f}\n`).join("");
  for (const n of names) {
    if (kindOf.get(n) !== "type") continue;
    const importRe = new RegExp(`import\\s+(?:type\\s+)?\\{[^}]*\\b${n}\\b[^}]*\\}\\s+from`, "g");
    if ([...others.matchAll(importRe)].length === 0) typeOnly.push(`  ${f}: ${n}`);
  }
}
console.log(typeOnly.join("\n") || "  (cap)");

console.log("\n== COMPONENTS SENSE ÚS ==");
for (const f of componentFiles) {
  const base = f.split("/").pop()!.replace(/\.tsx$/, "");
  const { names, isDefault } = exportedNames(f);
  const importHits = [...bigText.matchAll(new RegExp(`from\\s+["'@./\\w-]*${base}["']`, "g"))].length;
  const importByName = names.length ? Math.max(...names.map((n) => [...bigText.matchAll(new RegExp(`import\\s+\\{[^}]*\\b${n}\\b`, "g"))].length)) : 0;
  const testsDir = walk(join(ROOT, "tests"));
  const referencedInTests = testsDir.some((t) => readFileSync(t, "utf8").includes(base));
  if (importHits === 0 && importByName === 0 && !referencedInTests) {
    console.log(`  ${f} (default=${isDefault})`);
  }
}

// ---------- 2) dependències sense ús ----------
console.log("\n== DEPENDENCIES SENSE IMPORT VISIBLE ==");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
  if (["prisma", "typescript", "eslint", "tailwindcss", "@tailwindcss/postcss", "tsx", "next", "eslint-config-next"].includes(dep)) continue;
  const hits = [...bigText.matchAll(new RegExp(`from\\s+["']${dep.replace(/[\\/]/g, "\\/")}["']|require\\(["']${dep.replace(/[\\/]/g, "\\/")}["']\\)|from\\s+["']${dep.replace(/[\\/]/g, "\\/")}/`, "g"))].length;
  const typesPkg = dep.startsWith("@types/");
  if (hits === 0 && !typesPkg) console.log(`  ${dep}`);
}

// ---------- 3) TODO/FIXME/console.log ----------
console.log("\n== TODO/FIXME a src/ ==");
const srcFiles = allRepoFiles.filter((f) => /^src\//.test(f) && /\.tsx?$/.test(f));
for (const f of srcFiles) {
  const src = readFileSync(join(ROOT, f), "utf8");
  const lines = src.split("\n");
  lines.forEach((l, i) => {
    if (/\b(TODO|FIXME|HACK|XXX)\b/.test(l)) console.log(`  ${f}:${i + 1}: ${l.trim().slice(0, 100)}`);
  });
}

console.log("\n== console.log/debug a src/ (fora de scripts) ==");
for (const f of srcFiles) {
  const src = readFileSync(join(ROOT, f), "utf8");
  src.split("\n").forEach((l, i) => {
    if (/console\.(log|debug)\(/.test(l) && !l.includes("eslint-disable")) console.log(`  ${f}:${i + 1}: ${l.trim().slice(0, 110)}`);
  });
}

// ---------- 4) env vars referenciades vs exemple ----------
console.log("\n== ENV VARS usades a src/ i scripts/ ==");
const envNames = new Set<string>();
for (const f of [...srcFiles, ...allRepoFiles.filter((f) => /^scripts\//.test(f) && /\.ts$/.test(f))]) {
  const src = readFileSync(join(ROOT, f), "utf8");
  for (const m of src.matchAll(/process\.env\.([A-Z0-9_]+)/g)) envNames.add(m[1]);
}
console.log("  " + [...envNames].sort().join(", "));
const envExample = readFileSync(join(ROOT, ".env.production.example"), "utf8");
const missingExample = [...envNames].filter((n) => !envExample.includes(n));
console.log("  ENV sense entrada a .env.production.example: " + (missingExample.join(", ") || "(cap)"));
