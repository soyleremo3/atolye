// test:agents girisi: Electron acilmadan test edilen fonksiyonlar.
export { decide, correctDecision, correctionInfo,readDoc, effortFor, claudeArgs, managerPrompt, startAuditor, isRunning, AUDITOR_DENY, waitsForManager, bridgeLive } from "../electron/agents";
export { isSafePath } from "../electron/hub";
export { pendingBells, pendingLocal, markBellsSeen, bellMode } from "../electron/bell";
export { preflight, markDone, markStarted, ruleRoot, auditorDenyPaths, auditorPrompt, localRepoDirs, localManagerNeeded } from "../electron/auditor";
