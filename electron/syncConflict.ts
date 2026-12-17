// Truth-sync'in urettigi dosyalardaki rebase cakismalari (2026-12-16): PC ve bulut ikisi de yeniden yazar,
// sonraki truth-sync zaten ustune yazar. Saf yardimcilar; git cagrisi agents.ts'te.

/** Tamamen uretilmis dosyalar: iki taraf da otomatik yazilir. */
const FULLY_GENERATED = /^durum\/(canli\.json|ozet\.md|usage\.json)$/;
/** Elle yazilmis metin de tasir; yalniz AUTO:START/AUTO:END blogundaki cakisma cozulur. */
const MIXED = /^departmanlar\/[^/]+\/ozet\.md$/;

export function isGeneratedPath(rel: string): boolean {
  const p = rel.replace(/\\/g, "/");
  return FULLY_GENERATED.test(p) || MIXED.test(p);
}

export function isFullyGenerated(rel: string): boolean {
  return FULLY_GENERATED.test(rel.replace(/\\/g, "/"));
}

/**
 * Cakisma isaretli metinde her cakisma AUTO blogunun icindeyse, "ours" (rebase'de yukaridan gelen) tarafi secip
 * temiz metni dondurur. Cakisma blok disindaysa (elle yazilmis metin) ya da isaret yoksa null: cagiran iptal eder.
 */
export function resolveAutoBlockConflicts(text: string): string | null {
  const lines = text.split("\n");
  const out: string[] = [];
  let inAuto = false;
  let state: "none" | "ours" | "theirs" = "none";
  let found = 0;
  for (const line of lines) {
    if (state === "none") {
      if (/^<{7}( |$)/.test(line)) {
        if (!inAuto) return null;
        state = "ours";
        found++;
        continue;
      }
      if (line.includes("<!-- AUTO:START -->")) inAuto = true;
      if (line.includes("<!-- AUTO:END -->")) inAuto = false;
      out.push(line);
    } else if (state === "ours") {
      if (/^\|{7}/.test(line)) return null;
      if (/^={7}\s*$/.test(line)) state = "theirs";
      else if (line.includes("AUTO:START") || line.includes("AUTO:END")) return null;
      else out.push(line);
    } else if (/^>{7}( |$)/.test(line)) {
      state = "none";
    } else if (line.includes("AUTO:START") || line.includes("AUTO:END")) {
      return null;
    }
  }
  if (state !== "none" || found === 0) return null;
  return out.join("\n");
}
