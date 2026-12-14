/**
 * Sahibi bekleyen "blocked" takilma degildir (2026-12-15: ofis Shoot'u "takıldı" gosteriyordu, oysa Shoot sahibin
 * lisans kararini bekliyordu). `owner: ...`, `Owner decision on ...`, `sahibin onayi ...`, `waiting for owner ...`.
 * Hem arka uc (bell.ts takilma alarmi) hem arayuz bu tek tanimi kullanir.
 */
export const OWNER_WAIT = /^(owner\b|sahip|sahib|(waiting|awaiting|bekle\w*)\W+(for\W+)?(the\W+)?(owner\b|sahip|sahib))/i;

export function isOwnerWait(blockedOn?: string | null): boolean {
  return OWNER_WAIT.test(String(blockedOn ?? "").trim());
}

export function waitsForOwner(live?: { state?: string | null; blockedOn?: string | null } | null): boolean {
  return live?.state === "blocked" && isOwnerWait(live?.blockedOn);
}
