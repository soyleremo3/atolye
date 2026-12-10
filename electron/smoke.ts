/**
 * Otomatik duman testi (sadece ATOLYE_SMOKE=<klasor> ortam degiskeni verilirse calisir).
 * Uygulamayi gercek pencerede gezer, her adimin ekran goruntusunu kaydeder, sonuclari log.txt'ye yazar ve kapanir.
 */
import { app, clipboard, type BrowserWindow } from "electron";
import { existsSync, promises as fs, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Kosul dogru olana kadar (en fazla ms) bekler: diske yazma gecikmesine karsi sabit beklemeden saglam. */
async function waitFor(cond: () => boolean, ms = 5000): Promise<boolean> {
  for (let t = 0; t < ms; t += 200) {
    if (cond()) return true;
    await wait(200);
  }
  return cond();
}

export async function runSmoke(win: BrowserWindow, outDir: string): Promise<void> {
  await fs.mkdir(outDir, { recursive: true });
  const wc = win.webContents;
  const log: string[] = [];
  wc.on("console-message", (e) => {
    if (e.level === "error" && !/esm\.sh|subsetting|document is not defined|window is not defined/.test(e.message)) log.push(`[konsol hatası] ${e.message.slice(0, 300)}`);
  });
  const shot = async (name: string) => {
    const img = await wc.capturePage();
    await fs.writeFile(path.join(outDir, `${name}.png`), img.toPNG());
  };
  const key = async (keyCode: string, modifiers: ("control" | "shift" | "alt")[] = []) => {
    wc.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    wc.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    await wait(400);
  };
  const type = async (text: string) => {
    for (const ch of text) wc.sendInputEvent({ type: "char", keyCode: ch });
    await wait(300);
  };
  const js = (code: string) => wc.executeJavaScript(code, true);
  const vault = process.env.ATOLYE_VAULT || "";
  const read = (rel: string) => {
    try {
      return readFileSync(path.join(vault, rel), "utf8");
    } catch (e) {
      return `OKUNAMADI: ${String(e)}`;
    }
  };
  const openQuick = async (name: string) => {
    await key("O", ["control"]);
    await type(name);
    await key("Return");
    await wait(800);
  };
  const check = (name: string, ok: boolean, detail = "") => log.push(`${ok ? "GEÇTİ" : "KALDI"}  ${name}${detail ? `  — ${detail}` : ""}`);
  /** Her bolmedeki sekme basliklari, soldan saga. */
  const groupTabs = (): Promise<string[][]> =>
    js(`[...document.querySelectorAll('.group-bar')].map(b => [...b.querySelectorAll('.tab')].map(t => t.querySelector('.tab-title').textContent.trim()))`);

  // Oturum geri yukleme asamalari: eski bicimli oturum (tek sekme listesi) ve kaydedilmis bolmeler
  const phase = process.env.ATOLYE_SMOKE_PHASE || "full";
  const draftsDir = path.join(app.getPath("userData"), "drafts");
  const draftTexts = () => {
    try {
      return readdirSync(draftsDir)
        .filter((n) => n.endsWith(".json"))
        .map((n) => String(JSON.parse(readFileSync(path.join(draftsDir, n), "utf8")).content));
    } catch {
      return [] as string[];
    }
  };
  const statusText = (): Promise<string> => js(`document.querySelector('.statusbar')?.textContent || ''`);

  // Dog v2 Stage 1b Studio preview shots:
  // 3/4, front, side, back, face close-up of 3 variants (manager, shoot, quality),
  // spacious 13-variant lineup, and office-scale (~40 px) view in Light & Dark!
  if (phase === "dog-studio") {
    try {
      win.setSize(1400, 880);
      await wait(1600);
      await js(`document.querySelector('.ribbon button[title^="Ayarlar"]')?.click()`);
      await wait(600);
      const opened = await js(`(() => {
        const btn = [...document.querySelectorAll('.settings button')].find(b => b.textContent?.includes('Köpek stüdyosu'));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      check("dog-studio: Ayarlar -> Geliştirici -> Köpek stüdyosu açıldı", opened === true);
      for (let i = 0; i < 60; i++) {
        if (await js(`!!window.__dogStudio && window.__dogStudio.isReady()`)) break;
        await wait(200);
      }
      await wait(500);

      // 3 hero variants: manager (Yönetici), shoot (Shoot), quality (Kalite) — 5 angles each (Light)
      const heroVars = ["manager", "shoot", "quality"] as const;
      const angles = [
        ["threeQuarter", "34"],
        ["front", "front"],
        ["side", "side"],
        ["back", "back"],
        ["face", "face"],
      ] as const;

      let singleStats: any = null;
      await js(`window.__dogStudio.setTheme('light'); window.__dogStudio.setMode('single');`);
      await wait(300);

      for (const vid of heroVars) {
        await js(`window.__dogStudio.setVariant('${vid}')`);
        await wait(220);
        for (const [ang, slug] of angles) {
          await js(`window.__dogStudio.setAngle('${ang}')`);
          await wait(240);
          if (vid === "manager" && ang === "threeQuarter") {
            singleStats = await js(`window.__dogStudio.getStats()`);
          }
          await shot(`dog-s1b-${vid}-${slug}-light`);
        }
      }

      // Dark studio shots of the 3 hero variants (3/4 + face close-up)
      await js(`window.__dogStudio.setTheme('dark'); window.__dogStudio.setMode('single');`);
      await wait(260);
      for (const vid of heroVars) {
        await js(`window.__dogStudio.setVariant('${vid}'); window.__dogStudio.setAngle('threeQuarter');`);
        await wait(240);
        await shot(`dog-s1b-${vid}-34-dark`);
        await js(`window.__dogStudio.setAngle('face');`);
        await wait(240);
        await shot(`dog-s1b-${vid}-face-dark`);
      }

      // Spacious non-overlapping 13-variant lineup (Light + Dark)
      await js(`window.__dogStudio.setTheme('light'); window.__dogStudio.setMode('lineup');`);
      await wait(500);
      const lineupStats = await js(`window.__dogStudio.getStats()`);
      await shot("dog-s1b-lineup-light");

      await js(`window.__dogStudio.setTheme('dark')`);
      await wait(400);
      await shot("dog-s1b-lineup-dark");

      // Office-scale (~40 px real silhouette next to close-up, Light + Dark)
      await js(`window.__dogStudio.setTheme('light'); window.__dogStudio.setVariant('manager'); window.__dogStudio.setMode('officeScale');`);
      await wait(380);
      await shot("dog-s1b-office-scale-light");

      await js(`window.__dogStudio.setTheme('dark'); window.__dogStudio.setVariant('shoot');`);
      await wait(380);
      await shot("dog-s1b-office-scale-dark");

      check(
        "dog-studio: tek köpek (6-9k üçgen, 4 draw call, 29 kemik) ve 13 varyant bütçe içinde",
        !!singleStats &&
          singleStats.dogTriangles >= 5500 &&
          singleStats.dogTriangles <= 9500 &&
          singleStats.dogDrawCalls <= 4 &&
          singleStats.bones === 29 &&
          lineupStats.variants === 13,
        JSON.stringify({ single: singleStats, lineup: lineupStats }),
      );
      log.push(`METRICS_DOG_S1B: ${JSON.stringify({ single: singleStats, lineup: lineupStats })}`);
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log-dog-s1b.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Dog v2 Stage 2 Animation verification in Studio:
  // 1) Updated face close-ups (Yönetici, Shoot, Kalite - Light & Dark) + side smoothness check
  // 2) Frame-sequence contact sheets for ALL 16 animated clips + full transition test (Light & Dark)
  // 3) Walk foot-sliding check over calibrated stationary 0.18m ground grid (with paw Z telemetry!)
  // 4) Extreme-pose deformation screenshots (sleep, play-bow, sit, work, done hop, failed, blocked)
  // 5) Real 1-dog & 21-dog animation update benchmark (ms)
  if (phase === "dog-anim") {
    try {
      win.setSize(1400, 880);
      await wait(1600);
      await js(`document.querySelector('.ribbon button[title^="Ayarlar"]')?.click()`);
      await wait(600);
      const opened = await js(`(() => {
        const btn = [...document.querySelectorAll('.settings button')].find(b => b.textContent?.includes('Köpek stüdyosu'));
        if (!btn) return false;
        btn.click();
        return true;
      })()`);
      check("dog-anim: Köpek stüdyosu açıldı", opened === true);
      for (let i = 0; i < 60; i++) {
        if (await js(`!!window.__dogStudio && window.__dogStudio.isReady()`)) break;
        await wait(200);
      }
      await wait(400);
      await js(`window.__dogStudio.setPaused(true); window.__dogStudio.setMode('single');`);
      await wait(250);

      // Helper: compose a crisp multi-panel contact-sheet PNG directly from the live studio WebGL canvas
      const saveSheet = async (
        fileName: string,
        cols: number,
        rows: number,
        tileW: number,
        tileH: number,
        bgHex: string,
        fgHex: string,
        captureFrames: () => Promise<Array<{ label: string; dataUrl: string }>>,
      ) => {
        const frames = await captureFrames();
        const sheetUrl: string = await js(`(async () => {
          const frames = ${JSON.stringify(frames)};
          const cols = ${cols}, rows = ${rows}, tw = ${tileW}, th = ${tileH}, capH = 28;
          const c = document.createElement('canvas');
          c.width = cols * tw;
          c.height = rows * (th + capH);
          const g = c.getContext('2d');
          g.fillStyle = ${JSON.stringify(bgHex)};
          g.fillRect(0, 0, c.width, c.height);
          for (let i = 0; i < frames.length; i++) {
            const img = new Image();
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = frames[i].dataUrl; });
            const col = i % cols;
            const row = Math.floor(i / cols);
            const x = col * tw;
            const y = row * (th + capH);
            // Center-crop preserve aspect ratio cleanly into tile
            const srcAR = img.width / img.height;
            const dstAR = tw / th;
            let sx = 0, sy = 0, sw = img.width, sh = img.height;
            if (srcAR > dstAR) { sw = img.height * dstAR; sx = (img.width - sw) / 2; }
            else { sh = img.width / dstAR; sy = (img.height - sh) / 2; }
            g.drawImage(img, sx, sy, sw, sh, x, y, tw, th);
            g.strokeStyle = 'rgba(128,120,108,0.28)';
            g.strokeRect(x + 0.5, y + 0.5, tw - 1, th + capH - 1);
            g.fillStyle = ${JSON.stringify(fgHex)};
            g.font = '600 13px "Segoe UI", system-ui, sans-serif';
            g.fillText(frames[i].label, x + 10, y + th + 19);
          }
          return c.toDataURL('image/png');
        })()`);
        const base64 = sheetUrl.replace(/^data:image\/png;base64,/, "");
        await fs.writeFile(path.join(outDir, `${fileName}.png`), Buffer.from(base64, "base64"));
      };

      const grabCanvas = (): Promise<string> =>
        js(`document.querySelector('.dog-studio-stage canvas').toDataURL('image/png')`);

      // 1. Face & surface polish verification (Yönetici / Shoot / Kalite face close-ups + Yönetici side)
      for (const vid of ["manager", "shoot", "quality"] as const) {
        await js(`window.__dogStudio.setTheme('light'); window.__dogStudio.setShowGrid(false); window.__dogStudio.setVariant('${vid}'); window.__dogStudio.setClip('idle', 0); window.__dogStudio.step(0.05); window.__dogStudio.setAngle('face');`);
        await wait(240);
        await shot(`dog-s2-face-${vid}-light`);
      }
      await js(`window.__dogStudio.setVariant('manager'); window.__dogStudio.setAngle('side'); window.__dogStudio.step(0.02);`);
      await wait(220);
      await shot("dog-s2-manager-side-smooth-light");
      await js(`window.__dogStudio.setTheme('dark'); window.__dogStudio.setAngle('face'); window.__dogStudio.step(0.02);`);
      await wait(220);
      await shot("dog-s2-face-manager-dark");

      // 2. Walk foot-sliding check over calibrated 0.18 m stationary ground grid (Light + Dark)
      let maxObservedDriftMm = 0;
      for (const theme of ["light", "dark"] as const) {
        const bg = theme === "dark" ? "#192030" : "#faf4ea";
        const fg = theme === "dark" ? "#e8eef9" : "#2d241c";
        await js(`window.__dogStudio.setTheme('${theme}'); window.__dogStudio.setVariant('manager'); window.__dogStudio.setShowGrid(true); window.__dogStudio.setAngle('side');`);
        await wait(240);
        await js(`window.__dogStudio.setClip('idle', 0); window.__dogStudio.setClip('walk', 0); window.__dogStudio.resetWalkPosition(-0.24);`);
        await wait(120);
        const stancePawZ: number[] = [];
        await saveSheet(`dog-s2-walk-footslide-${theme}`, 5, 1, 320, 230, bg, fg, async () => {
          const out: Array<{ label: string; dataUrl: string }> = [];
          const dtStep = 0.064; // 5 frames spanning u = 0.05..0.45 (FL stance phase!)
          for (let i = 0; i < 5; i++) {
            const st = await js(`window.__dogStudio.step(${i === 0 ? 0.032 : dtStep})`);
            stancePawZ.push(st.paws.FL[2]);
            out.push({
              label: `t=${(0.032 + i * dtStep).toFixed(2)}s · gövde z=${st.rootZ.toFixed(2)} · FL z=${st.paws.FL[2].toFixed(3)}`,
              dataUrl: await grabCanvas(),
            });
          }
          return out;
        });
        const driftMm = (Math.max(...stancePawZ) - Math.min(...stancePawZ)) * 1000;
        maxObservedDriftMm = Math.max(maxObservedDriftMm, driftMm);
      }

      // 3. Full Transition Test sequence (idle -> wake -> walk -> sit -> work -> done -> walk -> sleep) Light & Dark
      for (const theme of ["light", "dark"] as const) {
        const bg = theme === "dark" ? "#192030" : "#faf4ea";
        const fg = theme === "dark" ? "#e8eef9" : "#2d241c";
        await js(`window.__dogStudio.setTheme('${theme}'); window.__dogStudio.setVariant('manager'); window.__dogStudio.setShowGrid(true); window.__dogStudio.setAngle('threeQuarter');`);
        await wait(240);
        await js(`window.__dogStudio.startTransitionTest();`);
        await wait(100);
        // Sample one crisp key moment from each of the 8 sequential steps
        const stepOffsets = [0.4, 1.8, 1.5, 1.9, 1.6, 2.3, 1.7, 2.8];
        await saveSheet(`dog-s2-transition-${theme}`, 4, 2, 340, 240, bg, fg, async () => {
          const out: Array<{ label: string; dataUrl: string }> = [];
          for (let i = 0; i < stepOffsets.length; i++) {
            if (i === 2 || i === 6) await js(`window.__dogStudio.resetWalkPosition(-0.22);`);
            const st = await js(`window.__dogStudio.step(${stepOffsets[i]})`);
            out.push({
              label: `${i + 1}/8 · ${st.clip} (gövde z=${st.rootZ.toFixed(2)})`,
              dataUrl: await grabCanvas(),
            });
          }
          return out;
        });
      }

      // 4. All core & idle-variation clip sequences (4 crisp frames per clip grouped in clean contact sheets!)
      const clipGroups: Array<{
        file: string;
        theme: "light" | "dark";
        variant: string;
        clips: Array<{ name: string; label: string; times: number[] }>;
      }> = [
        {
          file: "dog-s2-clips-core-1-light",
          theme: "light",
          variant: "manager",
          clips: [
            { name: "sleep", label: "sleep (uyku)", times: [0.2, 1.0, 2.55, 3.2] },
            { name: "wake", label: "wake (uyanma/esneme/gerinme)", times: [0.35, 0.75, 1.32, 1.85] },
            { name: "sit", label: "sit (oturma)", times: [0.05, 0.2, 0.38, 0.54] },
            { name: "stand", label: "stand (kalkma)", times: [0.05, 0.18, 0.34, 0.49] },
          ],
        },
        {
          file: "dog-s2-clips-core-2-light",
          theme: "light",
          variant: "shoot",
          clips: [
            { name: "work", label: "work (yazma/düşünme)", times: [0.2, 0.7, 1.5, 2.1] },
            { name: "done", label: "done (dönme+zıplama+hav)", times: [0.2, 0.65, 1.05, 1.62] },
            { name: "blocked", label: "blocked (kafa eğik/sızlanma)", times: [0.2, 0.85, 1.3, 2.1] },
            { name: "failed", label: "failed (yatar/kulak geride)", times: [0.2, 0.9, 1.7, 2.5] },
          ],
        },
        {
          file: "dog-s2-clips-idle-vars-light",
          theme: "light",
          variant: "quality",
          clips: [
            { name: "idle_lookAround", label: "idle: etrafa bakma", times: [0.2, 0.6, 1.5, 2.0] },
            { name: "idle_earScratch", label: "idle: kulak kaşıma", times: [0.25, 0.75, 1.2, 1.85] },
            { name: "idle_sniff", label: "idle: koklama", times: [0.2, 0.65, 1.15, 1.75] },
            { name: "idle_yawn", label: "idle: esneme", times: [0.2, 0.7, 1.15, 1.9] },
          ],
        },
        {
          file: "dog-s2-clips-interact-dark",
          theme: "dark",
          variant: "manager",
          clips: [
            { name: "idle_shift", label: "idle: pozisyon değiştirme", times: [0.2, 0.65, 1.2, 1.65] },
            { name: "hover", label: "hover (kameraya bakış+kuyruk)", times: [0.15, 0.5, 0.9, 1.25] },
            { name: "click", label: "click (selam+kafa eğme)", times: [0.12, 0.35, 0.6, 0.85] },
            { name: "done", label: "done (gece · zıplama+dönüş)", times: [0.2, 0.65, 1.05, 1.62] },
          ],
        },
      ];

      for (const grp of clipGroups) {
        const bg = grp.theme === "dark" ? "#192030" : "#faf4ea";
        const fg = grp.theme === "dark" ? "#e8eef9" : "#2d241c";
        await js(`window.__dogStudio.setTheme('${grp.theme}'); window.__dogStudio.setVariant('${grp.variant}'); window.__dogStudio.setShowGrid(false); window.__dogStudio.setAngle('threeQuarter');`);
        await wait(240);
        await saveSheet(grp.file, 4, grp.clips.length, 320, 220, bg, fg, async () => {
          const out: Array<{ label: string; dataUrl: string }> = [];
          for (const c of grp.clips) {
            await js(`window.__dogStudio.setClip('${c.name}', 0);`);
            let prevT = 0;
            for (const t of c.times) {
              const dt = Math.max(0.01, t - prevT);
              prevT = t;
              await js(`window.__dogStudio.step(${dt})`);
              out.push({ label: `${c.label} · ${t.toFixed(2)}s`, dataUrl: await grabCanvas() });
            }
          }
          return out;
        });
      }

      // 5. Extreme-pose deformation inspection sheet (Light & Dark): curled sleep, play-bow, sitting hips, typing, hop, flat failed
      for (const theme of ["light", "dark"] as const) {
        const bg = theme === "dark" ? "#192030" : "#faf4ea";
        const fg = theme === "dark" ? "#e8eef9" : "#2d241c";
        await js(`window.__dogStudio.setTheme('${theme}'); window.__dogStudio.setVariant('manager'); window.__dogStudio.setShowGrid(false); window.__dogStudio.setAngle('threeQuarter');`);
        await wait(220);
        const extremes: Array<{ clip: string; t: number; angle: string; title: string }> = [
          { clip: "sleep", t: 0.5, angle: "threeQuarter", title: "Kıvrık uyku (omurga+kuyruk+tasma)" },
          { clip: "wake", t: 1.32, angle: "side", title: "Play-bow gerinme (omuz+boyun)" },
          { clip: "sit", t: 0.54, angle: "side", title: "Oturma (kalça+arka diz)" },
          { clip: "work", t: 1.55, angle: "threeQuarter", title: "Çalışma (ön patiler+kafa eğme)" },
          { clip: "done", t: 0.85, angle: "threeQuarter", title: "Zıplama + dönüş (tüm eklemler)" },
          { clip: "failed", t: 0.5, angle: "side", title: "Yatma (kulak geride+çene patide)" },
        ];
        await saveSheet(`dog-s2-deform-${theme}`, 3, 2, 420, 280, bg, fg, async () => {
          const out: Array<{ label: string; dataUrl: string }> = [];
          for (const ex of extremes) {
            await js(`window.__dogStudio.setAngle('${ex.angle}'); window.__dogStudio.setClip('${ex.clip}', 0); window.__dogStudio.step(${ex.t});`);
            await wait(120);
            out.push({ label: ex.title, dataUrl: await grabCanvas() });
          }
          return out;
        });
      }

      // 6. Real CPU animation update benchmark (1 dog & 21 dogs simultaneously over 120 frames)
      const bench = await js(`window.__dogStudio.benchmark21Dogs(120)`);
      const finalStats = await js(`window.__dogStudio.getStats()`);

      check(
        "dog-anim: 21 köpek animasyon bütçesi + ayak kayması + NaN yok",
        bench.hasNaN === false && bench.dogs21Ms <= 6.0 && maxObservedDriftMm <= 25,
        JSON.stringify({ bench, maxObservedDriftMm: +maxObservedDriftMm.toFixed(1), stats: finalStats }),
      );
      log.push(
        `METRICS_DOG_S2: ${JSON.stringify({ bench, maxObservedDriftMm: +maxObservedDriftMm.toFixed(1), stats: finalStats })}`,
      );
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log-dog-s2.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Office v4 Phase 5 isolated 5-working end-to-end check (real durum.json in temp copy):
  // Proves single source of truth: 5 working -> top badge, greeting card, dock badges, and 3D dogs all = 5.
  if (phase === "office-v4-work5") {
    try {
      win.setSize(1480, 920);
      await wait(1600);
      await key("J", ["control", "alt"]);
      await wait(1000);
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Ofis'))?.click()`);
      for (let i = 0; i < 60; i++) {
        const ready = await js(`(() => { const c = document.querySelector('.office-stage canvas'); return !!c && c.width > 0 && /5 ajan çalışıyor/.test(document.querySelector('.office-pill')?.textContent || ''); })()`);
        if (ready) break;
        await wait(400);
      }
      // Switch to Dark Studio & wait for dogs to walk & packets to stream
      await js(`(() => {
        const isDark = document.querySelector('.office')?.classList.contains('studio-dark');
        if (!isDark) document.querySelector('.office-tools .office-tool')?.click();
      })()`);
      await wait(3200);
      await js(`window.__office?.setHover?.(null)`);
      await wait(350);
      const syncCheck = await js(`(() => {
        const pill = document.querySelector('.office-pill')?.textContent?.trim() || '';
        const hello = document.querySelector('.office-hello p')?.textContent?.trim() || '';
        const dockBadges = [...document.querySelectorAll('.office-dock-btn')].map(b => ({
          label: b.querySelector('span')?.textContent?.trim() || b.textContent?.trim(),
          live: Number(b.querySelector('.office-dock-live')?.textContent?.trim() || 0),
        })).filter(x => x.live > 0);
        const stats = window.__office?.getStats?.() || null;
        return { pill, hello, dockBadges, stats };
      })()`);
      const deptSum = (syncCheck.dockBadges || [])
        .filter((x: { label: string }) => x.label !== "Yan Ekip")
        .reduce((a: number, b: { live: number }) => a + b.live, 0);
      const sideBadge = (syncCheck.dockBadges || []).find((x: { label: string }) => x.label === "Yan Ekip")?.live ?? 0;
      const st = syncCheck.stats;
      check(
        "ofis-v4: 5 çalışan tek kaynak tutarlılığı (üst rozet = selamlama = dock = 3B sahne = 5)",
        /5 ajan çalışıyor/.test(syncCheck.pill) &&
          /Şu an 5 ajan çalışıyor/.test(syncCheck.hello) &&
          deptSum === 5 &&
          sideBadge === 2 &&
          !!st &&
          st.avgFrameMs <= 6 &&
          st.drawCalls <= 250 &&
          st.activePackets > 0,
        JSON.stringify({ pill: syncCheck.pill, deptSum, sideBadge, avgMs: st?.avgFrameMs, calls: st?.drawCalls, tris: st?.triangles, tex: st?.textures, texMB: st?.textureMB, pkts: st?.activePackets }),
      );
      await shot("p5-dark-5working");
      log.push(`METRICS_WORK5: ${JSON.stringify(st)}`);
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log-work5.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Office v4 Phase 5 verification on real agent repo:
  // - Hepsi/Ana/Yan framing (light & dark), owner approval wording, reduced motion,
  // - Narrow (< 1200px) overlay hides 3D cards & dock clears tool buttons,
  // - v4 <-> v3 settings toggle without restart & without leak,
  // - 30 s hidden releases GPU scene and return restores exact camera view,
  // - Idle demand rendering + WebGL memory leak check.
  if (phase === "office-v4") {
    try {
      win.setSize(1480, 920);
      await wait(1800);
      await key("J", ["control", "alt"]);
      await wait(1200);
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Ofis'))?.click()`);
      for (let i = 0; i < 60; i++) {
        const ready = await js(`(() => { const c = document.querySelector('.office-stage canvas'); return !!c && c.width > 0 && document.querySelectorAll('.office-card').length > 0; })()`);
        if (ready) break;
        await wait(500);
      }
      await wait(1200);
      const canvas = await js(`(() => { const c = document.querySelector('.office-stage canvas'); return c ? c.width * c.height : 0; })()`);
      check("ofis-v4: 3B sahne çizildi", canvas > 0, `canvas=${canvas}`);

      const pickTheme = async (target: "light" | "dark") => {
        await js(`(() => {
          const isDark = document.querySelector('.office')?.classList.contains('studio-dark');
          if ((${JSON.stringify(target)} === 'dark') !== !!isDark) {
            document.querySelector('.office-tools .office-tool')?.click();
          }
        })()`);
        await wait(800);
      };
      const pickFilter = async (label: string) => {
        await js(`[...document.querySelectorAll('.office-filter-btn')].find(b => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);
        await wait(950);
      };

      // 1. Light & Dark Hepsi / Ana ekip / Yan ekip screenshots + feed wording check
      await pickTheme("light");
      await pickFilter("Hepsi");
      await js(`window.__office?.setHover?.(null)`);
      await wait(450);
      await shot("p5-light-all");

      const feedCheck = await js(`(() => {
        const rows = [...document.querySelectorAll('.office-feed-row')].map(el => el.textContent || '');
        return {
          count: rows.length,
          hasNoise: rows.some(t => /chore\\(sync\\)|truth-sync|refresh live truth/i.test(t)),
          hasOwnerApproved: rows.some(t => /sahip onayladı/.test(t)),
          hasOldWording: rows.some(t => /onay verildi/.test(t)),
        };
      })()`);
      check(
        "ofis-v4: canlı akış gürültüsüz ve onay dili 'sahip onayladı'",
        feedCheck.count > 0 && !feedCheck.hasNoise && feedCheck.hasOwnerApproved && !feedCheck.hasOldWording,
        JSON.stringify(feedCheck),
      );

      await pickFilter("Ana ekip");
      await js(`window.__office?.setHover?.(null)`);
      await wait(350);
      await shot("p5-light-main");

      await pickFilter("Yan ekip");
      await js(`window.__office?.setHover?.(null)`);
      await wait(350);
      await shot("p5-light-side");

      await pickTheme("dark");
      await pickFilter("Hepsi");
      await js(`window.__office?.setHover?.(null)`);
      await wait(450);
      await shot("p5-dark-all");

      await pickFilter("Ana ekip");
      await js(`window.__office?.setHover?.(null)`);
      await wait(350);
      await shot("p5-dark-main");

      await pickFilter("Yan ekip");
      await js(`window.__office?.setHover?.(null)`);
      await wait(350);
      await shot("p5-dark-side");

      // 2. Narrow window (< 1200 px): overlay hides 3D cards & dock clears tool buttons
      await pickTheme("light");
      await pickFilter("Hepsi");
      win.setSize(1080, 820);
      await wait(900);
      await js(`document.querySelector('.office-tool[title="Onaylar ve canlı akış paneli"]')?.click()`);
      await wait(500);
      const narrowCheck = await js(`(() => {
        const dock = document.querySelector('.office-dock')?.getBoundingClientRect();
        const tools = document.querySelector('.office-tools')?.getBoundingClientRect();
        const overlay = document.querySelector('.office-side.is-overlay');
        const overlayGlass = overlay?.querySelector('.glass');
        const labels = document.querySelector('.office-labels');
        const ovZ = overlay ? Number(getComputedStyle(overlay).zIndex) : 0;
        const lbZ = labels ? Number(getComputedStyle(labels).zIndex) : 0;
        const ovBg = overlayGlass ? getComputedStyle(overlayGlass).backgroundColor : '';
        return {
          w: window.innerWidth,
          dockClearOfTools: !!dock && !!tools && dock.right <= tools.left - 4,
          dockRight: Math.round(dock?.right ?? 0),
          toolsLeft: Math.round(tools?.left ?? 0),
          overlayAboveLabels: ovZ > lbZ,
          ovBg,
          opaqueOverlay: /^rgb\\(/.test(ovBg),
        };
      })()`);
      await shot("p5-narrow-overlay");
      check(
        "ofis-v4: dar pencere (< 1200 px) bindirme 3B kartları gizler ve dock araçlarla çakışmaz",
        narrowCheck.w < 1200 && narrowCheck.dockClearOfTools && narrowCheck.overlayAboveLabels && narrowCheck.opaqueOverlay,
        JSON.stringify(narrowCheck),
      );
      win.setSize(1480, 920);
      await wait(600);

      // 3. Old office toggle ("Ofis v4 (deneysel)"): v4 -> v3 -> v4 without restart & without leak
      const toggleBefore = await js(`window.__office?.getStats?.()`);
      await js(`document.querySelector('.ribbon button[title^="Ayarlar"]')?.click()`);
      await wait(500);
      const toggledOff = await js(`(() => {
        const lbl = [...document.querySelectorAll('.setting.check')].find(l => l.textContent?.includes('Ofis v4'));
        const inp = lbl?.querySelector('input');
        if (!inp || !inp.checked) return false;
        inp.click();
        return true;
      })()`);
      await wait(800);
      const isLegacy = await js(`!!window.__office && typeof window.__office.getStats !== 'function' && !!document.querySelector('.office-stage canvas')`);
      const toggledOn = await js(`(() => {
        const lbl = [...document.querySelectorAll('.setting.check')].find(l => l.textContent?.includes('Ofis v4'));
        const inp = lbl?.querySelector('input');
        if (!inp || inp.checked) return false;
        inp.click();
        return true;
      })()`);
      await wait(900);
      await key("Escape"); // close settings dialog
      await wait(400);
      const toggleAfter = await js(`window.__office?.getStats?.()`);
      check(
        "ofis-v4: 'Ofis v4 (deneysel)' anahtarı yeniden başlatmadan v4 ↔ v3 geçer",
        toggledOff && isLegacy && toggledOn && !!toggleAfter && toggleAfter.geometries <= (toggleBefore?.geometries ?? 999) + 2,
        `isLegacy=${isLegacy}, geoBefore=${toggleBefore?.geometries}, geoAfter=${toggleAfter?.geometries}`,
      );

      // 4. Real 30 s hidden (switch workspace tab via Ctrl+Tab so AgentsOffice3D stays mounted with active=false)
      //    -> RELEASE_AFTER_MS (30 s) frees GPU scene -> return restores EXACT camera view
      await js(`window.__office?.focusImmediate?.("coach")`);
      await wait(400);
      const camBefore = await js(`window.__office?.getCameraState?.()`);
      await key("Tab", ["control"]); // switch to note tab -> active=false
      await wait(31_500);
      const canvasWhileHidden = await js(`document.querySelectorAll('.office-stage canvas').length`);
      await key("Tab", ["control"]); // return to Merkez/Ofis -> active=true
      for (let i = 0; i < 40; i++) {
        if (await js(`document.querySelectorAll('.office-stage canvas').length > 0 && !!window.__office?.getCameraState?.()`)) break;
        await wait(250);
      }
      await wait(700);
      const camAfter = await js(`window.__office?.getCameraState?.()`);
      const camRestored =
        !!camBefore &&
        !!camAfter &&
        Math.abs(camBefore.target[0] - camAfter.target[0]) < 0.15 &&
        Math.abs(camBefore.target[2] - camAfter.target[2]) < 0.15 &&
        Math.abs(camBefore.zoom - camAfter.zoom) < 0.15;
      check(
        "ofis-v4: 30 sn gizli kalınca GPU sahnesi bırakılır, dönüşte aynı kamera açısı korunur",
        canvasWhileHidden === 0 && camRestored,
        `hiddenCanvas=${canvasWhileHidden}, before=${JSON.stringify(camBefore?.target?.map((n: number) => +n.toFixed(2)))}, z=${camBefore?.zoom?.toFixed(2)} -> after=${JSON.stringify(camAfter?.target?.map((n: number) => +n.toFixed(2)))}, z=${camAfter?.zoom?.toFixed(2)}`,
      );

      // 5. Idle demand rendering + reduced motion + 10x theme + 10x hide/show leak check
      await js(`window.__office?.setFilter?.("all", true)`);
      await wait(400);
      await js(`(async () => {
        const snap = await window.atolye.agents.snapshot();
        const idle = snap.roles.map(r => ({
          id: r.id, number: r.number, label: (r.ad || r.name).split(/\\s+/).slice(0, 3).join(' '),
          team: r.team, department: r.department, tier: r.tier, agent: r.agent,
          provider: /gemini|google/i.test(r.model || '') ? 'google' : r.model === 'none' ? 'none' : 'claude',
          lead: r.id === 'manager', state: r.status === 'planned' ? 'planned' : 'idle', line: 'boşta', lastRun: null,
        }));
        window.__office?.setAgents?.(idle, 0);
        window.__idleGuard = setInterval(() => {
          if ((window.__office?.getStats?.()?.awakeDogs ?? 0) > 0) window.__office?.setAgents?.(idle, 0);
        }, 400);
      })()`);
      for (let i = 0; i < 40; i++) {
        const cur = await js(`window.__office?.getStats?.()`);
        if (cur?.staticIdle && cur?.awakeDogs === 0) break;
        await wait(150);
      }
      await js(`clearInterval(window.__idleGuard); window.__idleGuard = null;`);
      const st0 = await js(`window.__office?.getStats?.()`);
      await wait(1100);
      const st1 = await js(`window.__office?.getStats?.()`);
      check(
        "ofis-v4: durağan sahnede çizim durur (demand rendering)",
        st0 && st1 && st1.awakeDogs === 0 && st1.renderCount - st0.renderCount <= 2,
        `rendersDelta=${st1 && st0 ? st1.renderCount - st0.renderCount : "?"}, idleMs=${st1?.avgFrameMs}, calls=${st1?.drawCalls}, tris=${st1?.triangles}`,
      );

      // Reduced motion check
      await js(`window.__office?.setReducedMotion?.(true)`);
      await wait(200);
      const rmOk = await js(`(window.__office?.getStats?.()?.activePackets ?? -1) === 0`);
      await js(`window.__office?.setReducedMotion?.(false)`);
      check("ofis-v4: prefers-reduced-motion paket ve yürüyüşü kapatır", rmOk);

      // Leak test
      const baseMem = await js(`window.__office?.getStats?.()`);
      for (let i = 0; i < 10; i++) {
        await js(`window.__office?.setTheme?.(${JSON.stringify(i % 2 === 0 ? "dark" : "light")})`);
        await wait(90);
      }
      await js(`window.__office?.setTheme?.("light")`);
      await wait(200);
      for (let i = 0; i < 10; i++) {
        await js(`window.__office?.setActive?.(false)`);
        await wait(50);
        await js(`window.__office?.setActive?.(true)`);
        await wait(90);
      }
      await wait(300);
      const afterMem = await js(`window.__office?.getStats?.()`);
      const noLeak = !!baseMem && !!afterMem && afterMem.geometries <= baseMem.geometries && afterMem.textures <= baseMem.textures;
      check(
        "ofis-v4: bellek sızıntı testi (10x tema + 10x gizle/aç)",
        noLeak,
        `base(geo=${baseMem?.geometries},tex=${baseMem?.textures}) -> after(geo=${afterMem?.geometries},tex=${afterMem?.textures})`,
      );
      log.push(`METRICS: ${JSON.stringify({ idle: st1, leakBase: baseMem, leakAfter: afterMem })}`);
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Kasaya yazilamazsa (Denetimli klasor erisimi gibi): yedekle, uyar, izin gelince kendiliginden kaydet.
  // Harness "Kilitli.md" dosyasini salt okunur yapar; yeniden adlandirma EPERM verir.
  // Yonetici tusu: gercek Claude yerine yerel sahte sunucu (ATOLYE_FIRE_URL); kota harcanmaz.
  if (phase === "manager") {
    const http = await import("node:http");
    const hits: { auth: string; beta: string; version: string; body: string; url: string }[] = [];
    let reply = 401;
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        hits.push({ auth: String(req.headers.authorization ?? ""), beta: String(req.headers["anthropic-beta"] ?? ""), version: String(req.headers["anthropic-version"] ?? ""), body, url: req.url ?? "" });
        res.writeHead(reply, { "content-type": "application/json" });
        // oturum adresi bos: testte tarayici acilmasin
        res.end(reply === 200 ? JSON.stringify({ type: "routine_fire", claude_code_session_id: "s1", claude_code_session_url: "" }) : JSON.stringify({ type: "error" }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    process.env.ATOLYE_FIRE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const fake = "sk-ant-oat01-" + "T".repeat(40);
    const toastText = () => js(`[...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')`) as Promise<string>;
    // kopyalanan gercek repoda o an calisan (ya da yarida kalmis) ajanlar olabilir: test sakin ofisten baslasin
    for (const id of readdirSync(path.join(process.env.ATOLYE_AGENTS || "", "roller"))) {
      const f = path.join(process.env.ATOLYE_AGENTS || "", "roller", id, "durum.json");
      try {
        const j = JSON.parse(readFileSync(f, "utf8"));
        if (j.state === "working") writeFileSync(f, JSON.stringify({ ...j, state: "done" }, null, 2));
      } catch {
        /* durum dosyasi yok */
      }
    }
    try {
      await wait(2500);
      await key("J", ["control", "alt"]);
      await wait(2500);
      check("yönetici: kart Merkez'de (yerel tuş + bulut seçeneği)", await js(`(() => { const c = document.querySelector('.hub-manager'); return !!c && /Yöneticiyi çalıştır/.test(c.textContent) && /Bulutta çalıştır/.test(c.textContent); })()`));

      // ---- YEREL (asıl tuş): sahte claude, gerçek kotaya dokunmaz
      const fakeOut = path.join(outDir, "fake-claude.json");
      const fakeJs = path.join(outDir, "fake-claude.cjs");
      writeFileSync(fakeJs, [
        "let input = '';",
        "process.stdin.on('data', (d) => (input += d));",
        "process.stdin.on('end', () => {",
        `  require('fs').writeFileSync(${JSON.stringify(fakeOut)}, JSON.stringify({ args: process.argv.slice(2), prompt: input, cwd: process.cwd() }));`,
        "  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'ANAYASA.md' } }] } }));",
        "  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent', input: { pattern: 'auto-worker' } }] } }));",
        "  setTimeout(() => { console.log(JSON.stringify({ type: 'result', result: '5 iş seçildi: 3 Claude, 2 Antigravity.' })); process.exit(0); }, 4000);",
        "});",
      ].join("\n"));
      process.env.ATOLYE_FAKE_CLAUDE = fakeJs;
      // kısayol başka sekmedeyken: Merkez'e geçer ve yerel onay kutusu açılır (anahtar gerekmez)
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Pano')).click()`);
      await wait(800);
      await key("G", ["control", "alt"]);
      await wait(1500);
      check("yerel: Ctrl+Alt+G Merkez'i ve 'bu bilgisayarda' onayını açar", await js(`!!document.querySelector('.hub-manager-confirm') && /bu bilgisayarda başlasın/.test(document.querySelector('.hub-manager-confirm').textContent)`));
      await js(`[...document.querySelectorAll('.hub-manager-confirm button')].find(b => b.textContent.includes('Başlat')).click()`);
      await wait(1800);
      const lr = await js(`document.querySelector('.hub-manager')?.textContent || ''`);
      check("yerel: kart 'Bu PC'de çalışıyor' + adımlar", /Bu PC'de çalışıyor/.test(lr) && /Yönetici çalışıyor/.test(lr), lr.slice(0, 180));
      const pill = await js(`document.querySelector('.hub-strip')?.textContent || ''`);
      const mgrLive = await js(`window.atolye.hub.robots().then(r => { const m = r.find(x => x.id === 'manager'); return (m?.where || '') + ' ' + (m?.live?.note || ''); })`);
      check("yerel: üst şeritte '1 ajan çalışıyor', Robotlar'da yönetici 'Bu PC'", /1 ajan çalışıyor/.test(pill) && /^pc .*bu PC'de/.test(mgrLive), `${pill.slice(0, 90)} | ${mgrLive}`);
      await shot("manager-local-running");
      const twice = await js(`window.atolye.manager.runLocal().then(() => 'başladı', e => String(e.message))`);
      check("yerel: çalışırken ikinci yönetici başlamaz", /bu PC'de çalışıyor/.test(twice), twice);
      const cloudBlocked = await js(`window.atolye.manager.run().then(() => 'başladı', e => String(e.message))`);
      check("yerel: çalışırken bulutta da başlatılmaz", /bu PC'de çalışıyor/.test(cloudBlocked) && hits.length === 0, cloudBlocked);
      await waitFor(() => { try { readFileSync(fakeOut); return true; } catch { return false; } }, 5000);
      const got = (() => { try { return JSON.parse(readFileSync(fakeOut, "utf8")); } catch { return { args: [], prompt: "", cwd: "" }; } })() as { args: string[]; prompt: string; cwd: string };
      const argAfter = (flag: string) => got.args[got.args.indexOf(flag) + 1] ?? "";
      check("yerel: Opus, alt ajanlar (Agent) ve kapı komutları izinli", argAfter("--model") === "opus" && /\bAgent\b/.test(argAfter("--allowedTools")) && /Bash\(npm run \*\)/.test(argAfter("--allowedTools")) && argAfter("--permission-mode") === "acceptEdits", got.args.join(" ").slice(0, 200));
      check("yerel: build, npm ci/install, zorla gönderme yasak", ["npm run build", "npm ci", "npm install", "git push --force", "git reset --hard"].every((x) => argAfter("--disallowedTools").includes(x)), argAfter("--disallowedTools"));
      check("yerel: rtk kancası kuralları bozmaz (rtk biçimleri de var)", argAfter("--allowedTools").split(",").includes("Bash(rtk gh *)") && ["Bash(rtk lint*)", "Bash(rtk jest*)", "Bash(rtk tsc*)", "Bash(npx eslint*)"].every((x) => argAfter("--allowedTools").split(",").includes(x)) && argAfter("--disallowedTools").split(",").includes("Bash(rtk npm ci*)") && !argAfter("--allowedTools").includes("Bash(rtk cd"), "");
      check("yerel: istem 'LOCAL OWNER RUN', en fazla 5 iş, agy çağırmaz", /LOCAL OWNER RUN/.test(got.prompt) && /up to 5 tasks/.test(got.prompt) && /never call agy yourself/.test(got.prompt), got.prompt.slice(0, 120));
      check("yerel: ajan reposunda çalışır", path.resolve(got.cwd) === path.resolve(process.env.ATOLYE_AGENTS || ""), got.cwd);
      await waitFor(() => false, 3500);
      await wait(800);
      const done = await js(`document.querySelector('.hub-manager')?.textContent || ''`);
      check("yerel: bitince özet kartta", /Son yerel çalışma bitti/.test(done) && /5 iş seçildi/.test(done), done.slice(0, 200));
      await js(`[...document.querySelectorAll('.hub-manager button')].find(b => b.textContent.includes('Ne yaptı'))?.click()`);
      await wait(1200);
      check("yerel: 'Ne yaptı?' Çalıştır sekmesini açar", await js(`!!document.querySelector('.ag-tab.on') && document.querySelector('.ag-tab.on').textContent.includes('Çalıştır')`));
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Merkez')).click()`);
      await wait(1000);

      // ---- BULUT (ikinci seçenek)
      const bad = await js(`window.atolye.manager.saveToken('merhaba').then(() => 'kaydedildi', e => String(e.message))`);
      check("yönetici: yanlış anahtar reddedilir", /rutin anahtarı değil/.test(bad), bad);
      await js(`window.atolye.manager.saveToken(${JSON.stringify(fake)})`);
      const st = await js(`window.atolye.manager.status()`);
      const tokenFile = readFileSync(path.join(app.getPath("userData"), "manager-token.bin"));
      check("yönetici: anahtar şifreli kaydedildi, arayüze dönmez", st.hasToken && !JSON.stringify(st).includes("sk-ant") && !tokenFile.toString("latin1").includes("sk-ant"), JSON.stringify({ hasToken: st.hasToken, routine: st.routine }));
      // 401: hata gösterilir, çalışma kaydedilmez
      await js(`[...document.querySelectorAll('.hub-manager button')].find(b => b.textContent.includes('Bulutta çalıştır')).click()`);
      await wait(1200);
      check("bulut: düğme 'bulutta başlasın' onayını açar", await js(`/bulutta başlasın/.test(document.querySelector('.hub-manager-confirm')?.textContent || '')`));
      await js(`[...document.querySelectorAll('.hub-manager-confirm button')].find(b => b.textContent.includes('Başlat')).click()`);
      await wait(2500);
      check("yönetici: geçersiz anahtar (401) anlaşılır hata verir", /Anahtar geçersiz/.test(await toastText()) && hits.length === 1, await toastText());
      const h = hits[0] ?? { auth: "", beta: "", version: "", body: "", url: "" };
      check("yönetici: resmi uç, Bearer anahtar, sürüm ve beta başlıkları", h.url === `/v1/claude_code/routines/${st.routine}/fire` && h.auth === `Bearer ${fake}` && h.version === "2023-06-01" && h.beta === "experimental-cc-routine-2026-04-01", `${h.url} ${h.version} ${h.beta}`);
      check("yönetici: gövde yalnız mod işareti + 5 iş", (() => { try { const b = JSON.parse(h.body); return b.text === "atolye-owner-run\nmax_tasks: 5"; } catch { return false; } })(), h.body);
      // 200: başlar, kart "çalışıyor" olur
      reply = 200;
      await wait(4500);
      await js(`[...document.querySelectorAll('.hub-manager-confirm button')].find(b => b.textContent.includes('Başlat'))?.click()`);
      await wait(2500);
      const running = await js(`document.querySelector('.hub-manager')?.textContent || ''`);
      check("yönetici: başlatınca kart 'Yönetici çalışıyor'", hits.length === 2 && /Yönetici çalışıyor/.test(running), running.slice(0, 160));
      await shot("manager-running");
      // ikinci basış: aynı anda iki yönetici yok
      const again = await js(`window.atolye.manager.run().then(() => 'başladı', e => String(e.message))`);
      check("yönetici: çalışırken ikinci kez başlamaz", /zaten çalışıyor/.test(again) && hits.length === 2, again);
      // bulut yönetici durumunu "working" yazınca Robotlar satırı "çalışıyor" olur
      const repo = process.env.ATOLYE_AGENTS || "";
      writeFileSync(path.join(repo, "roller", "manager", "durum.json"), JSON.stringify({ role: "manager", number: "11", model: "claude-opus", state: "working", lastRun: null, did: "5 iş seçiliyor", next: "", blockedOn: "" }));
      const mgrRow = await js(`window.atolye.hub.robots().then(r => r.find(x => x.id === 'manager')?.live?.note || '')`);
      check("yönetici: Robotlar'da 'Claude yönetici' çalışıyor görünür", mgrRow === "5 iş seçiliyor", mgrRow);
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    server.close();
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Ajanlar bolumu: ATOLYE_AGENTS=<gecici ajan reposu> ile (gercek repoya dokunmaz)
  if (phase === "agents") {
    const repo = process.env.ATOLYE_AGENTS || "";
    const rd = (rel: string) => { try { return readFileSync(path.join(repo, rel), "utf8"); } catch { return ""; } };
    // kopyalanan gercek repoda o an calisan ajanlar olabilir (ornegin yonetici): test sakin ofisten baslasin
    for (const id of readdirSync(path.join(repo, "roller"))) {
      const f = path.join(repo, "roller", id, "durum.json");
      try {
        const j = JSON.parse(readFileSync(f, "utf8"));
        if (j.state === "working") writeFileSync(f, JSON.stringify({ ...j, state: "done" }, null, 2));
      } catch {
        /* durum dosyasi yok */
      }
    }
    // Gun ozeti icin bugunun yonetici satiri (gecici repo)
    const p2 = (n: number) => String(n).padStart(2, "0");
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
    writeFileSync(path.join(repo, "raporlar", "gunluk", `${todayStr}.md`), `# Günlük rapor — ${todayStr}\n\n- 09:30 — Test satırı: iki iş bitti.\n`);
    try {
      await wait(2500);
      await key("J", ["control", "alt"]);
      await wait(2500);
      const roles = JSON.parse(rd("roster.json")).roles.length;
      // Merkez: varsayilan sekme; robotlar (schedule.json + otomatik esitleme satiri), raporlar, araclar
      const robotsN = JSON.parse(rd("schedule.json") || '{"robots":[]}').robots.length;
      await wait(1500);
      const hub = await js(`(() => ({ on: !!document.querySelector('.hub'), robots: document.querySelectorAll('.hub-robots tbody tr').length, reports: document.querySelectorAll('.hub-reports .hub-list li button').length, launch: [...document.querySelectorAll('.hub-launch button')].map(b => b.textContent).join('|') }))()`);
      check("merkez: varsayılan sekme, robotlar + eşitleme satırı", hub.on && hub.robots === robotsN + 1, `${hub.robots} satır / ${robotsN} robot`);
      check("merkez: raporlar listede (bulut + bu PC)", hub.reports > 0, `${hub.reports} rapor`);
      check("merkez: Claude Code, Codex, Antigravity düğmeleri", /Claude Code/.test(hub.launch) && /Codex/.test(hub.launch) && /Antigravity/.test(hub.launch), hub.launch);
      const dayTxt = await js(`document.querySelector('.hub-day')?.textContent || ''`);
      check("gün özeti: bugün, yöneticinin satırı saatiyle", /Gün özeti/.test(dayTxt) && /Bugün/.test(dayTxt) && /Yöneticinin özeti/.test(dayTxt) && /09:30/.test(dayTxt) && /Test satırı: iki iş bitti/.test(dayTxt) && !/09:30 — Test/.test(dayTxt), dayTxt.slice(0, 160));
      await js(`document.querySelector('.hub-day-nav button[title="Önceki gün"]').click()`);
      await wait(1500);
      const prevTxt = await js(`document.querySelector('.hub-day')?.textContent || ''`);
      check("gün özeti: önceki güne geçer ('Dün')", /Gün özeti\s*Dün/.test(prevTxt) && !/Test satırı/.test(prevTxt), prevTxt.slice(0, 80));
      await js(`[...document.querySelectorAll('.hub-day-nav button')].find(b => b.textContent.trim() === 'Bugün').click()`);
      await wait(800);
      await shot("ag-hub");
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Ofis')).click()`);
      await wait(1500);
      const canvas = await js(`(() => { const c = document.querySelector('.office-stage canvas'); return c ? c.width * c.height : 0; })()`);
      check("ajanlar: 3B köpek ofisi çizildi", canvas > 0, `canvas ${canvas}`);
      const visibleCards = `[...document.querySelectorAll('.office-card')].filter(c => c.isConnected && c.style.display !== 'none').length`;
      const quiet = await js(visibleCards);
      check("ajanlar: başta her ajanın kartı görünür", quiet === roles, `${quiet}/${roles}`);
      await shot("ag-00-3b-ofis");
      await js(`document.querySelector('.office-tool[title="Uyuyanların etiketlerini gizle"]')?.click()`);
      await wait(800);
      const officeCards = await js(visibleCards);
      check("ajanlar: düğmeyle uyuyanların etiketi gizlenir", officeCards > 0 && officeCards < roles, `${officeCards}/${roles}`);
      await js(`document.querySelector('.office-tool[title="Tüm etiketleri göster"]')?.click()`);
      await wait(600);
      // karta tiklayinca ayrinti paneli
      await js(`[...document.querySelectorAll('.office-card')].find(c => c.textContent.includes('Shoot'))?.click()`);
      await wait(600);
      check("ajanlar: karta tıklayınca ayrıntı paneli", await js(`!!document.querySelector('.office-detail')`));
      await shot("ag-00b-kopek-secili");
      // CANLI VERI: durum.json degisince kopek, kart ve sayac degismeli
      const durum = path.join(repo, "roller", "shoot", "durum.json");
      const orig = readFileSync(durum, "utf8");
      const j = JSON.parse(orig);
      writeFileSync(durum, JSON.stringify({ ...j, state: "working", lastRun: new Date().toISOString(), did: "motor testini yaziyor" }, null, 2));
      await js(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Eşitle'))?.click()`);
      await wait(3500);
      const st = await js(`window.__office?.stateOf('shoot')`);
      const cardLive = await js(`[...document.querySelectorAll('.office-card')].some(c => c.classList.contains('st-working') && c.textContent.includes('motor testini'))`);
      const pill = await js(`document.querySelector('.office-pill')?.textContent || ''`);
      check("ajanlar: canlı veri (durum.json → köpek çalışıyor)", st === "working" && cardLive && /1 ajan/.test(pill), `${st} · kart ${cardLive} · ${pill.trim()}`);
      await wait(2500);
      await shot("ag-00c-canli-calisiyor");
      await js(`window.__office?.focus("shoot", 3)`);
      await wait(2500);
      await shot("ag-00d-yakin-calisiyor");
      await js(`window.__office?.focus(null)`);
      await wait(1500);
      writeFileSync(durum, JSON.stringify({ ...j, state: "done", lastRun: new Date().toISOString(), did: "motor testi bitti" }, null, 2));
      await js(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Eşitle'))?.click()`);
      await wait(3500);
      check("ajanlar: canlı veri (bitti)", (await js(`window.__office?.stateOf('shoot')`)) === "done");
      writeFileSync(durum, orig);
      await js(`[...document.querySelectorAll('.ag-viewswitch .ag-tab')].find(b => b.textContent.includes('Kartlar')).click()`);
      await wait(600);
      const cards = await js(`document.querySelectorAll('.ag-card').length`);
      check("ajanlar: ofis kartları", cards === roles, `${cards}/${roles}`);
      await shot("ag-01-ofis");
      const pending = readdirSync(path.join(repo, "approvals", "pending")).filter((n) => n.endsWith(".md"));
      const badge = await js(`document.querySelector('.ribbon-badge')?.textContent || '0'`);
      check("ajanlar: onay rozeti", Number(badge) === pending.length, `${badge}/${pending.length}`);
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Onaylar')).click()`);
      await wait(600);
      check("ajanlar: bekleyen onaylar", (await js(`document.querySelectorAll('.ag-approval').length`)) === pending.length);
      await shot("ag-02-onaylar");
      await js(`[...document.querySelectorAll('.ag-approval .btn.primary')][0]?.click()`);
      await wait(3500);
      const moved = rd(`approvals/decided/${pending[0]}`);
      check("ajanlar: onay kaydedildi", /decision: approved/.test(moved) && !rd(`approvals/pending/${pending[0]}`), moved.split(/\r?\n/).slice(0, 3).join(" | "));
      await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Pano')).click()`);
      await wait(600);
      await js(`document.querySelector('.ag-new input').focus()`);
      await type("Duman testi gorevi");
      await js(`document.querySelector('.ag-new button[type=submit]').click()`);
      await wait(3500);
      const inbox = readdirSync(path.join(repo, "board", "inbox")).filter((n) => n.includes("duman-testi-gorevi"));
      check("ajanlar: panoya görev eklendi", inbox.length === 1, inbox.join(","));
      await shot("ag-03-pano");
      for (const t of ["Raporlar", "Notlar", "Çalıştır"]) {
        await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('${t}')).click()`);
        await wait(500);
      }
      await shot("ag-04-calistir");
      // Gercek "Hemen calistir" (Claude kotasi kullanir): yalniz ATOLYE_SMOKE_RUN=1 ile
      if (process.env.ATOLYE_SMOKE_RUN === "1") {
        await js(`(() => { const s = document.querySelector('.ag-new select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'github'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await js(`document.querySelector('.ag-new textarea').focus()`);
        await type("Reply with the single word TAMAM. Do not read or change any file.");
        await js(`[...document.querySelectorAll('.ag-new .btn.primary')].find(b => b.textContent.includes('Hemen'))?.click()`);
        let ended = "";
        for (let i = 0; i < 90 && !ended; i++) {
          await wait(2000);
          ended = await js(`[...document.querySelectorAll('.ag-log-line.k-end')].map(e => e.textContent).join(' ')`);
        }
        const logText: string = await js(`[...document.querySelectorAll('.ag-log-line')].map(e => e.textContent).join(' | ')`);
        check("ajanlar: hemen çalıştır (gerçek claude -p)", /bitti/.test(ended) && /TAMAM/i.test(logText), logText.slice(-300));
        await shot("ag-05-calisti");
      }
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Obsidian benzeri ozellikler: yer imi, dosya gecmisi, ozellikler, baglantisiz anmalar, baglanti onizlemesi
  if (phase === "features") {
    try {
      // KaTeX ve highlight.js acilista yuklenmez: arka plan yuklemesinden ONCE acilan notta yer tutucu cizilip
      // parca gelince gercek formule / renkli koda donusmeli
      await wait(900);
      await fs.writeFile(path.join(vault, "Formul testi.md"), "# Formul testi\n\nSatir ici $E=mc^2$ formul.\n\n$$\n\\int_0^1 x\\,dx\n$$\n\n```js\nconst x = 42;\nfunction f() { return x; }\n```\n", "utf8");
      await wait(700);
      await openQuick("Formul testi");
      if (await js(`!!document.querySelector('.editor .cm-content')`)) await key("E", ["control"]);
      await wait(2500);
      const mathState = await js(`(() => { const p = document.querySelector('.preview-scroll .markdown'); return p ? { katex: p.querySelectorAll('.katex').length, pending: p.querySelectorAll('.math-pending, .hl-pending').length, kw: p.querySelectorAll('.hljs-keyword').length } : null; })()`);
      check("özellik: formül (KaTeX) ve renkli kod sonradan yüklenip çizildi", !!mathState && mathState.katex >= 2 && mathState.pending === 0 && mathState.kw >= 1, JSON.stringify(mathState));
      await shot("ft-00-formul-kod");
      await fs.writeFile(path.join(vault, "Ozellik testi.md"), "---\ndurum: taslak\netiketler: [fikir, is]\n---\n# Ozellik testi\n\nSistem mimarisi burada geciyor.\n", "utf8");
      await wait(1500);
      // yer imi
      await openQuick("Sistem mimarisi");
      await key("M", ["control", "alt"]);
      await wait(800);
      check("özellik: yer imi kenar çubuğunda", await js(`[...document.querySelectorAll('.bookmark-row')].some(r => r.textContent.includes('Sistem mimarisi'))`));
      await shot("ft-01-yer-imi");
      // dosya gecmisi: degistir, kaydedilsin, gecmisi ac
      await key("End", ["control"]);
      await type(" GECMIS1");
      await wait(2500);
      await key("Y", ["control", "alt"]);
      await wait(1200);
      const rows = await js(`document.querySelectorAll('.history-row').length`);
      check("özellik: dosya geçmişinde eski sürüm", rows >= 1, `${rows} sürüm`);
      await shot("ft-02-gecmis");
      await js(`[...document.querySelectorAll('.dialog .btn')].find(b => b.textContent.includes('Kapat'))?.click()`);
      await wait(400);
      // baglantisiz anmalar (Sistem mimarisi acik): sag panel baglantilar
      if (!(await js(`!!document.querySelector('.sidebar.right')`))) await key("R", ["control", "shift"]);
      await wait(400);
      await js(`[...document.querySelectorAll('.sidebar.right .seg button')].find(b => b.textContent.includes('Bağlantılar'))?.click()`);
      await wait(600);
      check("özellik: bağlantısız anmalar", await js(`[...document.querySelectorAll('.sidebar.right .backlink-title')].some(b => b.textContent.includes('Ozellik testi'))`));
      await shot("ft-03-anmalar");
      // ozellikler
      await openQuick("Ozellik testi");
      await js(`[...document.querySelectorAll('.sidebar.right .seg button')].find(b => b.textContent.includes('Özellikler'))?.click()`);
      await wait(600);
      const props = await js(`document.querySelectorAll('.prop-row').length`);
      check("özellik: özellikler paneli", props === 2, `${props} satır`);
      await shot("ft-04-ozellikler");
      // baglanti onizlemesi: hos geldin notunu okuma modunda ac, baglantinin ustune gel
      await openQuick("hoş geldin");
      await key("E", ["control"]);
      await wait(900);
      await js(`(() => { const a = document.querySelector('.preview-scroll a.wikilink'); a && a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); })()`);
      await wait(900);
      check("özellik: bağlantı önizlemesi", await js(`!!document.querySelector('.hover-preview .markdown')`));
      await shot("ft-05-onizleme");
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Kapanip acilinca duzen ayni gelmeli: acik klasorler, sag/sol panel bolumu, renk temasi
  if (phase === "session1" || phase === "session2") {
    try {
      await wait(2500);
      if (phase === "session1") {
        await openQuick("Sistem mimarisi");
        if (!(await js(`!!document.querySelector('.sidebar.right')`))) await key("R", ["control", "shift"]);
        await wait(400);
        await js(`[...document.querySelectorAll('.sidebar.right .seg button')].find(b => b.textContent.includes('Özellikler'))?.click()`);
        await wait(300);
        await js(`document.querySelector('.ribbon button[title^="Ayarlar"]')?.click()`);
        await wait(600);
        await js(`[...document.querySelectorAll('.palette-card')].find(b => b.textContent.includes('Orman'))?.click()`);
        await wait(600);
        check("oturum: tema değişti", (await js(`document.documentElement.dataset.palette`)) === "orman");
        await shot("ss-01-orman-ayarlar");
        await key("Escape");
        await wait(1500);
      } else {
        check("oturum: renk teması hatırlandı", (await js(`document.documentElement.dataset.palette`)) === "orman");
        check("oturum: açık klasör hatırlandı", await js(`[...document.querySelectorAll('.tree-row')].some(r => r.textContent.trim() === 'Sistem mimarisi')`));
        check("oturum: sağ panel bölümü hatırlandı", await js(`[...document.querySelectorAll('.sidebar.right .seg button.on')].some(b => b.textContent.includes('Özellikler'))`));
        await shot("ss-02-yeniden-acildi");
      }
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, `log-${phase}.txt`), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Performans olcumu: acilis, bellek, bosta CPU, uzun gorevler (>50 ms), yazma gecikmesi. perf.json'a yazar.
  if (phase === "perf") {
    const procStart = Date.now() - process.uptime() * 1000;
    const loadedAt = Date.now() - procStart;
    const res: Record<string, unknown> = { didFinishLoadMs: Math.round(loadedAt) };
    try {
      let ready = 0;
      for (let i = 0; i < 400 && !ready; i++) {
        if (await js(`document.querySelectorAll('.tree-row').length > 0 && !!document.querySelector('.editor, .markdown')`)) ready = Date.now() - procStart;
        else await wait(25);
      }
      res.firstContentMs = Math.round(ready);
      if (process.env.ATOLYE_PERF_PROFILE === "start") {
        await wait(500);
        const { profile } = (await wc.debugger.sendCommand("Profiler.stop")) as { profile: unknown };
        await fs.writeFile(path.join(outDir, "startup.cpuprofile"), JSON.stringify(profile), "utf8");
        wc.debugger.detach();
      }
      res.nav = await js(`(() => { const n = performance.getEntriesByType('navigation')[0]; return { domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) }; })()`);
      res.scripts = await js(`performance.getEntriesByType('resource').filter(r => /\\.js$/.test(r.name)).map(r => r.name.split('/').pop() + ' ' + Math.round(r.encodedBodySize / 1024) + 'KB').join(', ')`);
      await js(`window.__lt = 0; window.__ltN = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) { window.__lt += e.duration; window.__ltN++; } }).observe({ type: 'longtask', buffered: true });`);
      await wait(300);
      res.startupLongTasks = await js(`({ ms: Math.round(window.__lt), n: window.__ltN })`);
      const measure = async (name: string, ms = 5000) => {
        await js(`window.__lt = 0; window.__ltN = 0;`);
        app.getAppMetrics();
        await wait(ms);
        const m = app.getAppMetrics();
        const cpu = m.reduce((s, p) => s + p.cpu.percentCPUUsage, 0);
        const mem = m.reduce((s, p) => s + p.memory.workingSetSize, 0) / 1024;
        const byType = Object.fromEntries(m.map((p) => [`${p.type}${p.name ? ":" + p.name : ""}#${p.pid}`, `${p.cpu.percentCPUUsage.toFixed(1)}% ${Math.round(p.memory.workingSetSize / 1024)}MB`]));
        const heap = await js(`Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576)`);
        const lt = await js(`({ ms: Math.round(window.__lt), n: window.__ltN })`);
        res[name] = { cpuPct: +cpu.toFixed(1), memMB: Math.round(mem), heapMB: heap, longTasks: lt, procs: byType };
      };
      await wait(1500);
      await measure("idleNote");
      // yazma: 300 karakter, her tus ayri olay; toplam sure ve uzun gorevler
      if (!(await js(`!!document.querySelector('.editor .cm-content')`))) {
        await key("E", ["control"]);
        await wait(600);
      }
      res.editorFound = await js(`!!document.querySelector('.editor .cm-content')`);
      await js(`document.querySelector('.editor .cm-content')?.focus()`);
      await js(`window.__lt = 0; window.__ltN = 0;`);
      const prof = process.env.ATOLYE_PERF_PROFILE === "1";
      if (prof) {
        wc.debugger.attach("1.3");
        await wc.debugger.sendCommand("Profiler.enable");
        await wc.debugger.sendCommand("Profiler.setSamplingInterval", { interval: 200 });
        await wc.debugger.sendCommand("Profiler.start");
      }
      const t0 = Date.now();
      const text = "Performans testi satiri, hizli yazma denemesi. ".repeat(6).slice(0, 300);
      for (const ch of text) wc.sendInputEvent({ type: "char", keyCode: ch });
      for (let i = 0; i < 200; i++) {
        if (await js(`(document.querySelector('.cm-content')?.textContent || '').includes(${JSON.stringify(text.slice(-20))})`)) break;
        await wait(20);
      }
      res.typing300 = { ms: Date.now() - t0, longTasks: await js(`({ ms: Math.round(window.__lt), n: window.__ltN })`) };
      // yazma durunca (300 ms sonra) indeks yenilenir: o anki donma
      await js(`window.__lt = 0; window.__ltN = 0;`);
      await wait(1500);
      res.afterTypingLongTasks = await js(`({ ms: Math.round(window.__lt), n: window.__ltN })`);
      if (prof) {
        const { profile } = (await wc.debugger.sendCommand("Profiler.stop")) as { profile: unknown };
        await fs.writeFile(path.join(outDir, "typing.cpuprofile"), JSON.stringify(profile), "utf8");
        wc.debugger.detach();
      }
      // karsilastirma: ayni yazma duz bir textarea'ya (olay gonderme hizinin tabani)
      await js(`(() => { const t = document.createElement('textarea'); t.id = '__perfta'; t.style.cssText = 'position:fixed;left:0;top:0;width:200px;height:50px;z-index:9999'; document.body.appendChild(t); t.focus(); })()`);
      const t1 = Date.now();
      for (const ch of text) wc.sendInputEvent({ type: "char", keyCode: ch });
      for (let i = 0; i < 200; i++) {
        if (await js(`(document.getElementById('__perfta')?.value || '').length >= ${text.length}`)) break;
        await wait(20);
      }
      res.typing300textarea = { ms: Date.now() - t1 };
      await js(`document.getElementById('__perfta')?.remove()`);
      await key("Z", ["control"]);
      // 3B ofis acik
      await key("J", ["control", "alt"]);
      const tOff = Date.now();
      for (let i = 0; i < 200; i++) {
        // Merkez varsayilan sekme: Ofis'e gec
        await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Ofis') && !b.classList.contains('on'))?.click()`);
        if (await js(`(() => { const c = document.querySelector('.office-stage canvas'); return !!c && c.width > 0; })()`)) break;
        await wait(25);
      }
      res.officeOpenMs = Date.now() - tOff;
      await wait(2000);
      await measure("officeVisible");
      // ofis sekmesi arkada, not onde
      await key("Tab", ["control"]);
      await wait(1000);
      await measure("officeInBackground");
      // 30 sn gizli kalan ofis 3B sahneyi kapatir; bellek geri gelmeli
      await wait(28000);
      await measure("officeReleased", 4000);
      res.officeCanvasAfterRelease = await js(`document.querySelectorAll('.office-stage canvas').length`);
      // pencere simge durumunda
      win.minimize();
      await wait(800);
      await measure("minimized");
      win.restore();
      await wait(800);
      // terminal acik, bosta
      await key("J", ["control"]);
      await wait(3500);
      await measure("terminalIdle");
      await key("J", ["control"]);
      // grafik gorunumu
      await key("G", ["control", "shift"]);
      await wait(2500);
      await measure("graphOpen");
    } catch (e) {
      res.error = String(e);
    }
    await fs.writeFile(path.join(outDir, "perf.json"), JSON.stringify(res, null, 2), "utf8");
    await fs.writeFile(path.join(outDir, "log.txt"), `PERF ${JSON.stringify(res)}\nyakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`, "utf8");
    app.quit();
    return;
  }

  // Merkez gercek verilerle (salt okunur goruntu; ATOLYE_AGENTS ve ATOLYE_APP gercek repolar)
  // Denetim: gercek verilerle (salt okunur) her ajan sekmesinin ekran goruntusu + Merkez/Ofis verisinin dokumu.
  if (phase === "audit") {
    try {
      await wait(3000);
      await key("J", ["control", "alt"]);
      await wait(6000);
      const dump: Record<string, unknown> = {};
      dump.robots = await js(`window.atolye.hub.robots()`);
      dump.status = await js(`window.atolye.hub.status()`);
      dump.day = await js(`window.atolye.hub.day(new Date().toLocaleDateString('en-CA'))`);
      dump.yesterday = await js(`window.atolye.hub.day(new Date(Date.now()-864e5).toLocaleDateString('en-CA'))`);
      dump.snapshot = await js(`window.atolye.agents.snapshot()`);
      dump.manager = await js(`window.atolye.manager.status()`);
      dump.bridge = await js(`window.atolye.hub.bridgeStatus()`);
      for (const t of ["Merkez", "Ofis", "Onaylar", "Pano", "Raporlar", "Notlar", "Çalıştır"]) {
        await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.trim() === ${JSON.stringify(t)})?.click()`);
        await wait(2500);
        await shot(`audit-${t}`);
        dump[`text:${t}`] = await js(`(document.querySelector('.ag-body') || document.querySelector('.agents') || document.body).innerText.slice(0, 6000)`);
        if (t === "Ofis") {
          await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.trim() === 'Kartlar')?.click()`);
          await wait(2000);
          await shot("audit-Ofis-kartlar");
          dump["text:Ofis-kartlar"] = await js(`(document.querySelector('.ag-body') || document.body).innerText.slice(0, 8000)`);
        }
      }
      writeFileSync(path.join(outDir, "audit.json"), JSON.stringify(dump, null, 2));
      check("denetim: döküm yazıldı", true);
    } catch (e) {
      check("denetim", false, String(e));
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  if (phase === "hub") {
    try {
      await wait(2500);
      await key("J", ["control", "alt"]);
      for (let i = 0; i < 40 && !(await js(`document.querySelectorAll('.hub-gh .hub-list li').length > 0 || !!document.querySelector('.hub-gh .ag-error')`)); i++) await wait(500);
      check("merkez (gerçek): robotlar", (await js(`document.querySelectorAll('.hub-robots tbody tr').length`)) >= 5);
      check("merkez (gerçek): GitHub issue ve CI", await js(`document.querySelectorAll('.hub-gh .hub-list li').length > 0`));
      check("merkez (gerçek): eşitleme durumu", !/bekleniyor/.test(await js(`document.querySelector('.hub-strip')?.textContent || ''`)), await js(`document.querySelector('.hub-sync')?.textContent || ''`));
      // sahte Antigravity kaydi (ATOLYE_AGY_HOME): eleştirmen + haberler calisiyor, gorev alici internetsiz kaldi
      if (process.env.ATOLYE_AGY_HOME && process.env.ATOLYE_AGY_EXPECT) {
        await wait(1500);
        const agy = await js(`(async () => { const s = await window.atolye.agents.snapshot(); return { live: [...document.querySelectorAll('.hub-robots .hub-tag.live')].map(e => e.closest('tr').querySelector('b').textContent).filter(t => t.startsWith('Antigravity')).join('|'), bad: [...document.querySelectorAll('.hub-robots .hub-tag.bad')].map(e => e.textContent).join('|'), pill: document.querySelector('.hub-strip')?.textContent || '', news: s.roles.find(r => r.id === 'news')?.live?.state }; })()`);
        check("antigravity: çalışan otomasyonlar Merkez'de", agy.live === process.env.ATOLYE_AGY_EXPECT, agy.live);
        check("antigravity: internetsiz kalan iş hata olarak", /İnternet/.test(agy.bad), agy.bad);
        // gercek repoda Claude ajanlari da o an calisiyor olabilir: en az 2 (eleştirmen + haberler)
        check("antigravity: üst şeritte çalışan ajan sayısı", Number(/(\d+) ajan çalışıyor/.exec(agy.pill)?.[1] ?? 0) >= 2, agy.pill);
        check("antigravity: haberler rolü ofiste çalışıyor", agy.news === "working", String(agy.news));
        // köprü: kurulu değil -> Kur -> Antigravity'de açılmayı bekler -> açık: çalışmayan işlerde "Şimdi" düğmesi
        const bridgeText = () => js(`document.querySelector('.hub-bridge')?.textContent || ''`) as Promise<string>;
        check("köprü: başta 'kurulu değil' + Köprüyü kur", /kurulu değil/.test(await bridgeText()), await bridgeText());
        await js(`[...document.querySelectorAll('.hub-bridge button')].find(b => b.textContent.includes('Köprüyü kur')).click()`);
        await wait(1200);
        const sc = JSON.parse(readFileSync(path.join(process.env.ATOLYE_AGY_HOME!, "config", "sidecars", "atolye-now", "sidecar.json"), "utf8"));
        check("köprü: kurulunca Antigravity'de açılmayı bekler (kendisi açmaz)", /açılmayı bekliyor/.test(await bridgeText()) && sc.builtin === "schedule", (await bridgeText()).slice(0, 120));
        const cfgFile = path.join(process.env.ATOLYE_AGY_HOME!, "config", "config.json");
        writeFileSync(cfgFile, JSON.stringify({ sidecars: { "atolye-now": { enabled: true } } }));
        await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Pano')).click()`);
        await wait(600);
        await js(`[...document.querySelectorAll('.ag-tab')].find(b => b.textContent.includes('Merkez')).click()`);
        await wait(2000);
        const nowRows = await js(`[...document.querySelectorAll('.hub-robots tbody tr')].filter(tr => tr.querySelector('.hub-now')).map(tr => tr.querySelector('b').textContent).join('|')`);
        check("köprü: açıkken yalnız çalışmayan Antigravity işlerinde 'Şimdi'", nowRows === "Antigravity medya|Antigravity görev alıcı", nowRows);
        // gercek repoda sahibin onceki istegi olabilir: "yazilmadi" = dosya degismedi
        const reqFile = path.join(process.env.ATOLYE_AGENTS || "", ".atolye", "agy-now.json");
        const before = existsSync(reqFile) ? readFileSync(reqFile, "utf8") : "";
        await js(`[...document.querySelectorAll('.hub-robots .hub-now')][0].click()`);
        await wait(500);
        const after = existsSync(reqFile) ? readFileSync(reqFile, "utf8") : "";
        check("köprü: 'Şimdi' önce onay sorar (istek yazılmaz)", await js(`!!document.querySelector('.hub-now-ask')`) && before === after);
        await js(`[...document.querySelectorAll('.hub-now-ask button')].find(b => b.textContent.includes('Hayır')).click()`);
      }
      await shot("hub-1");
      // v2: 4 departman seridi, aktif repolar (ANA rozeti, "Aktif Yap"), kota cubuklari
      const v2 = await js(`({ depts: document.querySelectorAll('.hub-depts .hub-dept').length, briefs: document.querySelectorAll('.hub-dept .hub-dept-brief').length, ana: !!document.querySelector('.hub-repos .hub-badge-ana'), setApp: [...document.querySelectorAll('.hub-repos button')].filter(b => b.textContent.includes('Aktif Yap')).length, quotas: document.querySelectorAll('.hub-quotas .hub-quota').length, strip: document.querySelector('.hub-strip')?.textContent || '' })`);
      check("merkez v2: 4 departman kartı + özet düğmesi", v2.depts === 4 && v2.briefs === 4, JSON.stringify(v2));
      check("merkez v2: kotalar (5 servis)", v2.quotas === 5, String(v2.quotas));
      check("merkez v2: üst şeritte gate durumu", /gate: /.test(v2.strip), v2.strip.slice(0, 200));
      if (v2.ana) check("merkez v2: diğer uygulama repolarında 'Aktif Yap'", v2.setApp >= 1, String(v2.setApp));
      await js(`document.querySelector('.hub-truth')?.scrollIntoView({ block: 'start' })`);
      await wait(400);
      await shot("hub-repos");
      await js(`document.querySelector('.hub')?.scrollTo(0, 99999)`);
      await wait(500);
      await shot("hub-2");
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  // Terminal paneli ve Not Asistani
  if (phase === "tools") {
    try {
      await wait(2500);
      await key("J", ["control"]);
      await wait(4500);
      check("terminal: panel açıldı ve sekme var", await js(`!!document.querySelector('.term-panel') && document.querySelectorAll('.term-tab').length >= 1`));
      await js(`document.querySelector('.term-view:not([style*="none"]) .xterm-helper-textarea')?.focus()`);
      await type("echo ATOLYE-TERM-$((6*7))");
      await key("Return");
      await wait(2500);
      const rows: string = await js(`[...document.querySelectorAll('.term-view .xterm-rows')].map(r => r.textContent).join(' ')`);
      check("terminal: PowerShell komutu çalıştı", /ATOLYE-TERM-42/.test(rows), rows.slice(-160));
      const projBtn: string = await js(`document.querySelector('.term-proj-btn')?.textContent || ''`);
      const appDir = /\(([^)]+)\)/.exec(projBtn)?.[1] || path.basename(process.env.ATOLYE_APP || "");
      check("terminal: varsayılan klasör uygulama projesi", /Uygulama/.test(projBtn) && !!appDir && rows.replace(/\s+/g, "").includes(`${appDir}>`), projBtn);
      await js(`document.querySelector('.term-new button[title="Terminal türü seç"]')?.click()`);
      await wait(400);
      const menu: string = await js(`[...document.querySelectorAll('.term-menu button')].map(b => b.textContent + (b.disabled ? '(yok)' : '')).join(' | ')`);
      check("terminal: profil menüsü (Claude Code, Antigravity, Codex)", /Claude Code/.test(menu) && /Antigravity/.test(menu) && /Codex/.test(menu), menu);
      await shot("tl-01-terminal");
      await js(`document.querySelector('.term-new button[title="Terminal türü seç"]')?.click()`);
      // hizli proje secimi: menu gruplari + "Kasa" satirindan dogrudan PowerShell
      await js(`document.querySelector('.term-proj-btn')?.click()`);
      await wait(400);
      const heads: string = await js(`[...document.querySelectorAll('.term-proj-head')].map(h => h.textContent).join(' | ')`);
      const rowsN: number = await js(`document.querySelectorAll('.term-proj-row').length`);
      check("terminal: proje menüsü (projelerim + masaüstü repoları)", /Projelerim/.test(heads) && /Masaüstündeki repolar/.test(heads) && rowsN >= 4, `${heads} (${rowsN} klasör)`);
      await shot("tl-01b-proje-menu");
      await js(`[...document.querySelectorAll('.term-proj-row')].find(r => /Kasa/.test(r.textContent))?.querySelector('button[title="Burada PowerShell aç"]')?.click()`);
      await wait(4000);
      const tabTitles: string = await js(`[...document.querySelectorAll('.term-tab')].map(t => t.textContent).join(' | ')`);
      check("terminal: menüden başka klasörde terminal açıldı", /PowerShell · Kasa/.test(tabTitles) && /Kasa/.test(await js(`document.querySelector('.term-proj-btn')?.textContent || ''`)), tabTitles);
      // not asistani
      await key("K", ["control", "alt"]);
      await wait(1200);
      await js(`document.querySelector('.asst-quick')?.focus()`);
      await type("Kadikoy sahasinda cekim planlandi");
      await js(`[...document.querySelectorAll('.asst .btn.primary')].find(b => b.textContent.includes('Kaydet'))?.click()`);
      await wait(1500);
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, "0");
      const noteRel = `Notlarım/${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.md`;
      check("asistan: hızlı not kaydedildi", read(noteRel).includes("Kadikoy sahasinda cekim planlandi"), noteRel);
      check("asistan: not listede görünüyor", await js(`document.querySelectorAll('.asst-note').length >= 1`));
      await shot("tl-02-asistan");
      if (process.env.ATOLYE_SMOKE_RUN === "1") {
        await js(`(() => { const s = [...document.querySelectorAll('.asst select')][1]; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'haiku'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await js(`document.querySelector('.asst-ai textarea')?.focus()`);
        await type("Hangi sahada cekim planlandi? Tek kelimeyle yaz.");
        await js(`[...document.querySelectorAll('.asst-ai .btn.primary')].find(b => b.textContent.includes('Sor'))?.click()`);
        let ans = "";
        for (let i = 0; i < 60 && !ans; i++) {
          await wait(2000);
          ans = await js(`document.querySelector('.asst-answer .markdown')?.textContent || document.querySelector('.asst-ai .ag-error')?.textContent || ''`);
        }
        check("asistan: model notu okuyup yanıtladı (Haiku)", /kad[ıi]k[öo]y/i.test(ans), ans.slice(0, 160));
        await shot("tl-03-asistan-yanit");
      }
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");
    app.quit();
    return;
  }

  if (phase === "savefail") {
    try {
      await wait(2500);
      await openQuick("Kilitli");
      await key("End", ["control"]);
      await type(" ENGELLI-YAZI");
      await wait(2000);
      const status = await statusText();
      check("yazılamayınca uyarı gösterilir", /Kaydedilemedi/.test(status), status);
      check("yazılamayınca taslak yedeklenir", draftTexts().some((t) => t.includes("ENGELLI-YAZI")), JSON.stringify(draftTexts()));
      check("dosya değişmedi (gerçekten engellendi)", !read("Kilitli.md").includes("ENGELLI-YAZI"));
      await shot("savefail-uyari");
      // Engeli kaldir: yeniden deneme kendiliginden kaydetmeli
      await fs.chmod(path.join(vault, "Kilitli.md"), 0o666);
      await wait(7000);
      check("engel kalkınca kendiliğinden kaydedilir", read("Kilitli.md").includes("ENGELLI-YAZI"), read("Kilitli.md").slice(-60));
      check("kayıttan sonra taslak silinir", draftTexts().length === 0, JSON.stringify(draftTexts()));
      check("durum çubuğu Kaydedildi gösterir", /Kaydedildi/.test(await statusText()), await statusText());
      // Tekrar kilitle, yaz ve hemen kapat: yedek diskte kalmali (restore asamasi bunu acar)
      await fs.chmod(path.join(vault, "Kilitli.md"), 0o444);
      await key("End", ["control"]);
      await type(" KAPANIRKEN-ENGELLI");
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    win.on("closed", () => {
      check("kapanırken yazılamayan not yedekte kalır", draftTexts().some((t) => t.includes("KAPANIRKEN-ENGELLI")), JSON.stringify(draftTexts()));
      writeFileSync(path.join(outDir, `log-${phase}.txt`), log.join("\n"), "utf8");
    });
    win.close();
    return;
  }
  if (phase === "restore") {
    try {
      await wait(4000);
      check("açılışta yedek geri yüklenir ve kaydedilir", read("Kilitli.md").includes("KAPANIRKEN-ENGELLI"), read("Kilitli.md").slice(-60));
      check("geri yüklemeden sonra taslak silinir", draftTexts().length === 0, JSON.stringify(draftTexts()));
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, `log-${phase}.txt`), log.join("\n"), "utf8");
    win.close();
    return;
  }
  if (phase !== "full") {
    try {
      await wait(2500);
      const groups = await groupTabs();
      const focused = await js(`[...document.querySelectorAll('.group-bar')].findIndex(b => b.classList.contains('focused'))`);
      if (phase === "legacy") {
        check("eski oturum biçimi tek bölmede açılır", groups.length === 1 && groups[0].length === 2, JSON.stringify(groups));
      } else {
        check("bölmeler yeniden açılınca geri gelir", groups.length === 2 && groups[1].includes("Görevler"), JSON.stringify(groups));
        check("odaktaki bölme hatırlanır", focused === 1, `odak: ${focused}`);
      }
      await shot(`${phase}-oturum`);
      log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
    } catch (e) {
      log.push(`SMOKE HATA: ${String(e)}`);
    }
    await fs.writeFile(path.join(outDir, `log-${phase}.txt`), log.join("\n"), "utf8");
    win.close();
    return;
  }

  try {
    win.focus();
    await wait(2500);
    await shot("01-hosgeldin");
    await key("E", ["control"]);
    await wait(2000);
    await shot("02-hosgeldin-okuma");

    // --- gorev panosu
    await key("B", ["control", "alt"]);
    await wait(1200);
    await shot("03-pano");
    const added = await js(`(() => { const b = document.querySelector('.board-col .board-add'); b?.click(); return !!b; })()`);
    await wait(300);
    await type("Smoke testi kartı #test");
    await key("Return");
    await key("Escape");
    await wait(1200);
    check("panoya kart ekleme", added && read("Görevler.md").includes("- [ ] Smoke testi kartı #test"));
    // ilk sutundaki ilk karti surukle-birak ile "Bitti" sutununa tasi
    const moved = await js(`(() => {
      const cols = [...document.querySelectorAll('.board-col')];
      const card = cols[0]?.querySelector('.card');
      const done = cols.find(c => /Bitti/.test(c.querySelector('.board-col-title')?.textContent || ''));
      if (!card || !done) return false;
      const dt = new DataTransfer();
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      const r = done.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.bottom - 10 };
      done.dispatchEvent(new DragEvent('dragover', opts));
      done.dispatchEvent(new DragEvent('drop', opts));
      return true;
    })()`);
    await waitFor(() => /- \[x\] Giriş ekranı için/.test(read("Görevler.md").split("## Bitti")[1] ?? ""));
    const board = read("Görevler.md");
    const bitti = board.slice(board.indexOf("## Bitti"));
    check("kartı sürükleyip Bitti'ye taşıma", moved && /- \[x\] Giriş ekranı için/.test(bitti), "taşınan kart işaretlendi mi");
    await shot("04-pano-sonra");

    // satir ekle: pano sutun x satir izgarasina gecer, eski kartlar "Satirsiz" satirinda kalir
    await js(`document.querySelector('.board-head-actions .btn')?.click()`);
    await wait(400);
    await type("Marketing");
    await key("Return");
    await wait(1200);
    const lanes = await js(`[...document.querySelectorAll('.board-row-title')].map(r => r.textContent)`);
    check("panoya satır ekleme", /### Marketing/.test(read("Görevler.md")) && JSON.stringify(lanes) === '["Satırsız","Marketing"]', JSON.stringify(lanes));
    const addedRow = await js(`(() => { const b = document.querySelector('.board-cell[data-row="Marketing"] .board-add'); b?.click(); return !!b; })()`);
    await wait(300);
    await type("Satır kartı");
    await key("Return");
    await key("Escape");
    await wait(1200);
    const yapilacak = read("Görevler.md").split("## Yapılıyor")[0];
    check("satırdaki hücreye kart ekleme", addedRow && /### Marketing\n- \[ \] Satır kartı/.test(yapilacak), yapilacak.slice(-120));
    // satirsiz bir karti Bitti sutununun Marketing hucresine surukle
    const movedRow = await js(`(() => {
      const card = document.querySelector('.board-cell[data-row=""] .card');
      const cells = [...document.querySelectorAll('.board-cell[data-row="Marketing"]')];
      const target = cells[cells.length - 1];
      if (!card || !target) return false;
      const dt = new DataTransfer();
      card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      const r = target.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.bottom - 10 };
      target.dispatchEvent(new DragEvent('dragover', opts));
      target.dispatchEvent(new DragEvent('drop', opts));
      return true;
    })()`);
    await waitFor(() => /### Marketing\n- \[x\] /.test(read("Görevler.md").split("## Bitti")[1] ?? ""));
    const bittiRow = read("Görevler.md").split("## Bitti")[1] ?? "";
    check("kartı başka satır + sütuna sürükleme", movedRow && /### Marketing\n- \[x\] /.test(bittiRow), bittiRow.slice(0, 200));
    await shot("04b-pano-satirlar");

    // --- kod parcalari
    await key("S", ["control", "alt"]);
    await wait(1500);
    await shot("05-parcalar");
    await clipboard.writeText("");
    await js(`document.querySelector('.snip-detail .btn.primary')?.click()`);
    await wait(500);
    const clip = await clipboard.readText();
    check("parçayı panoya kopyalama", clip.length > 20, `${clip.length} karakter`);

    // --- kod dosyasi duzenleme
    await openQuick("debounce");
    await key("End", ["control"]);
    await type("// smoke");
    await wait(1500);
    check("kod dosyası otomatik kaydetme", read("Parçalar/debounce.ts").includes("// smoke"));
    await shot("06-kod-dosyasi");

    // --- HTTP
    await key("H", ["control", "alt"]);
    await wait(1200);
    await js(`document.querySelector('.btn.send')?.click()`);
    let status = "";
    for (let i = 0; i < 30 && !status; i++) {
      await wait(500);
      status = await js(`document.querySelector('.response .status')?.textContent || document.querySelector('.response-error')?.textContent || ''`);
    }
    check("HTTP isteği gönderme (httpbin.org)", /^200/.test(status.trim()), status.trim() || "yanıt yok");
    await shot("07-http");

    // --- araclar
    await key("A", ["control", "alt"]);
    await wait(1000);
    await js(`document.querySelector('.tool .btn.primary')?.click()`);
    await wait(600);
    const json = await js(`document.querySelectorAll('.tool .cm-content')[1]?.textContent || ''`);
    check("JSON biçimlendirme", json.includes('"ad": "Atölye"'));
    await shot("08-araclar-json");
    await js(`[...document.querySelectorAll('.tool-item')].find(b => b.textContent.includes('Regex'))?.click()`);
    await wait(500);
    const regexCount = await js(`document.querySelectorAll('.regex-preview mark').length`);
    check("regex eşleşmeleri", regexCount === 2, `${regexCount} eşleşme`);
    await shot("09-araclar-regex");
    await js(`[...document.querySelectorAll('.tool-item')].find(b => b.textContent.includes('Karşılaştır'))?.click()`);
    await wait(500);
    const diffParts = await js(`document.querySelectorAll('.diff-out .d-add, .diff-out .d-del').length`);
    check("metin karşılaştırma", diffParts >= 2, `${diffParts} fark parçası`);
    await shot("10-araclar-diff");

    // --- grafik ve komut paleti
    await key("G", ["control", "shift"]);
    await wait(2500);
    await shot("11-grafik");
    await key("P", ["control"]);
    await type("http");
    await wait(400);
    await shot("12-komut-paleti");
    await key("Escape");

    // --- yan yana bolmeler
    const DRAWING = "Mimari taslak.excalidraw";
    await openQuick("Sistem mimarisi");
    await js(`document.querySelector('.group-actions .icon-btn')?.click()`);
    await wait(900);
    let groups = await groupTabs();
    check("sağa bölme: iki bölmede aynı not", groups.length === 2 && groups[1].includes("Sistem mimarisi"), JSON.stringify(groups));
    await key("End", ["control"]);
    await type(" BOLME");
    await wait(1500);
    const synced = await js(
      `[...document.querySelectorAll('.view')].filter(v => v.style.display !== 'none').filter(v => (v.querySelector('.cm-content')?.textContent || '').includes('BOLME')).length`,
    );
    check("bir bölmede yazılan diğerinde görünür ve kaydedilir", synced === 2 && read("Mimari/Sistem mimarisi.md").includes("BOLME"), `${synced} editör`);
    await shot("13-bolmeler");

    // cizimi sag bolmede yeni sekmede ac, sonra sekmesini sol bolmeye surukle: cizim yeniden yuklenmemeli
    await key("O", ["control"]);
    await type("Mimari taslak");
    await key("Return", ["control"]);
    await wait(3000);
    const marked = await js(`(() => {
      const v = [...document.querySelectorAll('.view')].find(v => v.style.display !== 'none' && v.querySelector('.excalidraw'));
      window.__drawingView = v;
      return !!v;
    })()`);
    await js(`(() => {
      const bars = document.querySelectorAll('.group-bar .tabbar');
      const tab = [...bars[1].querySelectorAll('.tab')].find(t => t.textContent.includes('Mimari taslak'));
      const dt = new DataTransfer();
      tab.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      const o = { bubbles: true, cancelable: true, dataTransfer: dt };
      bars[0].dispatchEvent(new DragEvent('dragover', o));
      bars[0].dispatchEvent(new DragEvent('drop', o));
      tab.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    })()`);
    await wait(1200);
    groups = await groupTabs();
    const sameDrawing = await js(`(() => {
      const v = window.__drawingView;
      return !!v && v.isConnected && v.style.display !== 'none' && !!v.querySelector('.excalidraw canvas')
        && v.style.gridColumn.startsWith('1');
    })()`);
    check(
      "sekmeyi sürükleyip diğer bölmeye taşıma (çizim yeniden yüklenmez)",
      marked && sameDrawing && groups.length === 2 && groups[0].includes(DRAWING) && !groups[1].includes(DRAWING),
      `${JSON.stringify(groups)} işaretli=${marked} aynı-görünüm=${sameDrawing}`,
    );
    await shot("14-cizim-tasindi");

    // ayiriciyi gercek fareyle sola surukle
    const sp = await js(`(() => { const r = document.querySelector('.group-splitter').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top + r.height / 2) }; })()`);
    const w0 = await js(`document.querySelectorAll('.group-bar')[0].getBoundingClientRect().width`);
    wc.sendInputEvent({ type: "mouseDown", x: sp.x, y: sp.y, button: "left", clickCount: 1 });
    for (let i = 1; i <= 10; i++) {
      wc.sendInputEvent({ type: "mouseMove", x: sp.x - i * 15, y: sp.y, modifiers: ["leftbuttondown"] });
      await wait(30);
    }
    wc.sendInputEvent({ type: "mouseUp", x: sp.x - 150, y: sp.y, button: "left", clickCount: 1 });
    await wait(600);
    const w1 = await js(`document.querySelectorAll('.group-bar')[0].getBoundingClientRect().width`);
    check("ayırıcıyla bölme genişliği değiştirme", Math.abs(w0 - 150 - w1) < 25, `${Math.round(w0)} → ${Math.round(w1)} px`);

    // klavye: Ctrl+1 sol bolmeye gec, Ctrl+Alt+Sag etkin sekmeyi saga tasi
    await key("1", ["control"]);
    const focus1 = await js(`[...document.querySelectorAll('.group-bar')].findIndex(b => b.classList.contains('focused'))`);
    await key("Right", ["control", "alt"]);
    await wait(800);
    groups = await groupTabs();
    check("Ctrl+1 ve Ctrl+Alt+Sağ", focus1 === 0 && groups[1].includes(DRAWING) && !groups[0].includes(DRAWING), `${JSON.stringify(groups)} odak=${focus1}`);

    // kenar cubugundan dosyayi en sagdaki bolmenin sag kenarina birak: yeni bolme
    await js(`(() => {
      const row = [...document.querySelectorAll('.tree-row')].find(r => r.title === 'Görevler.md');
      const dt = new DataTransfer();
      window.__fileDt = dt;
      window.__fileRow = row;
      row.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: dt }));
    })()`);
    await wait(400);
    await js(`(() => {
      const zones = document.querySelectorAll('.drop-zone');
      const z = zones[zones.length - 1];
      const r = z.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, dataTransfer: window.__fileDt, clientX: r.right - 8, clientY: r.top + r.height / 2 };
      z.dispatchEvent(new DragEvent('dragover', o));
      z.dispatchEvent(new DragEvent('drop', o));
      window.__fileRow.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: window.__fileDt }));
    })()`);
    await wait(1200);
    groups = await groupTabs();
    const zonesLeft = await js(`document.querySelectorAll('.drop-zone').length`);
    check("dosyayı sürükleyip bölmenin sağına bırakma", groups.length === 3 && groups[2].includes("Görevler") && zonesLeft === 0, JSON.stringify(groups));
    await shot("15-uc-bolme");

    // ortadaki bolmeyi kapat: iki bolme kalir, odak komsuya gecer
    await js(`document.querySelectorAll('.group-bar')[1].querySelector('.group-actions .icon-btn:last-child').click()`);
    await wait(800);
    groups = await groupTabs();
    check("bölmeyi kapatma", groups.length === 2 && groups[1].includes("Görevler"), JSON.stringify(groups));
    // kapanan bolmenin yeri bos kalmamali: kalan bolmeler tum genisligi doldurur
    const [usedW, fullW] = await js(`(() => {
      const g = document.querySelector('.groups');
      const used = [...g.querySelectorAll(':scope > .group-bar, :scope > .group-splitter')].reduce((n, b) => n + b.getBoundingClientRect().width, 0);
      return [Math.round(used), Math.round(g.getBoundingClientRect().width)];
    })()`);
    check("bölme kapanınca kalanlar alanı doldurur", usedW >= fullW - 4, `${usedW} / ${fullW} px`);
    await js(`document.querySelectorAll('.group-bar')[1].querySelector('.tab').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`);
    await wait(300);

    // uygulamadan yeni gorev panosu olustur
    await key("N", ["control", "alt"]);
    await wait(400);
    await type("Proje panosu");
    await key("Return");
    await wait(1500);
    // dosya odaktaki notun klasorune olusur
    const newBoardRel = (readdirSync(vault, { recursive: true }) as string[]).find((f) => path.basename(f) === "Proje panosu.md") ?? "Proje panosu.md";
    const newBoardFile = read(newBoardRel);
    const boardShown = await js(`[...document.querySelectorAll('.view')].some(v => v.style.display !== 'none' && v.querySelector('.board .board-col'))`);
    check("yeni görev panosu oluşturma", /atolye: board/.test(newBoardFile) && /## Yapılacak/.test(newBoardFile) && boardShown, newBoardFile.slice(0, 60));
    await shot("16-yeni-pano");
    await key("W", ["control"]);
    await wait(500);

    log.push(`yakalanmamış hatalar: ${JSON.stringify(await js("window.__errors || []"))}`);
  } catch (e) {
    log.push(`SMOKE HATA: ${String(e)}`);
  }
  await fs.writeFile(path.join(outDir, "log.txt"), log.join("\n"), "utf8");

  // --- kapanirken kaydetme: yaz ve hemen kapat
  try {
    // odaktaki (sag) bolmede yeni sekmede ac: Gorevler sekmesi bolmede kalsin (geri yukleme asamasi bunu denetler)
    await key("O", ["control"]);
    await type("Sistem mimarisi");
    await key("Return", ["control"]);
    await wait(800);
    await key("End", ["control"]);
    await type(" KAPANIS");
    win.on("closed", () => {
      const ok = read("Mimari/Sistem mimarisi.md").includes("KAPANIS");
      writeFileSync(path.join(outDir, "log.txt"), `${log.join("\n")}\n${ok ? "GEÇTİ" : "KALDI"}  kapanırken kaydetme`, "utf8");
    });
    win.close();
  } catch {
    app.quit();
  }
}
