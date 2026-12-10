# Ajan Ofisi v4 — Ana ekip / Yan ekip (2026-12-10)

Sahip geri bildirimi: mevcut ofis (v3, `src/lib/dogOffice.ts`) çirkin, animasyonlar kötü.
Hedef: sıcak, izometrik bir masa maketi (diorama) ofis; **ana ekip** kendi odalarında, **yan ekip** ortak salonda.
Referans görsel (sahibin ekran görüntüsü) yalnız tarz içindir: o projenin kodu, modeli, dokusu, metni KOPYALANMAZ
(lisansı ticari kullanıma kapalı). Her şey sıfırdan yazılır; maskot bizim köpeğimiz kalır.

## 1. Veri sözleşmesi

- `basketball-agents/roster.json` her rolde artık `"tier": "main" | "side"` var (sahip belirledi):
  - **main (9):** manager, auditor · shoot, coach, quality · social, sponsor, store · tech
  - **side (15):** reporter, design, data, build, github, drive, colab, marketing, budget, ads, audience, news,
    feedback (planned), info (ajan değil), bridge (ajan değil)
- `src/api.ts` `AgentRole` tipine `tier?: "main" | "side"` ekle. `electron/agents.ts` roster alanlarını rol nesnesine
  taşıdığını doğrula (taşımıyorsa `tier` ekle).
- `src/lib/departments.ts` → `tierOf(role)`: `role.tier` geçerliyse onu, yoksa yedek küme
  `MAIN_IDS = [yukarıdaki 9 id]` ile karar ver. Kartlar, Merkez ve 3B ofis hep bunu kullanır.
- Canlı durum değişmez: `roller/<id>/durum.json` + "Hemen çalıştır" olayları + Antigravity koşuları (mevcut snapshot).
  Uydurma veri yok; bilinmeyen değer "—".

## 2. Yerleşim (maket)

Krem renkli, kalın kenarlı tek masa maketi. Ortografik izometrik kamera (azimut 45°, yükseklik ~35°).

```
                 [ Shoot Motoru ] [  Coach  ] [ Kalite Kontrol ]      ← Mühendislik (mavi ailesi)
 [ Denetçi ]     [        YÖNETİCİ ATRİYUMU (duvarsız)      ]  [ Sosyal Medya ]
 [ Yeni Tekn. ]  [ Sponsorluk & Mail ]        [ Yayın·Telif·Mağaza ]   ← Büyüme (sarı-turuncu ailesi)
 ─────────────────────────────────────────────────────────────────────
 [            YAN EKİP SALONU (açık ofis, alçak cam bölmeler)            ]  ← ön kanat, maketin alt basamağı
```

- **Ana oda:** iki renkli duvar (arka + sol), desenli halı, masa + laptop (mühendislikte çift ekran), köpek yatağı,
  bitki, duvar çerçevesi; oda adı zeminin ön kenarına yazılı. Odaya özel eşya:
  Shoot = basket potası + top sepeti · Coach = taktik tahtası · Kalite = büyüteçli test masası ·
  Sosyal = halka ışık + telefon tripodu · Sponsor = zarf rafı · Mağaza = mağaza vitrini/rozet duvarı ·
  Tech = teleskop + kitaplık · Denetçi = dosya dolabı + saat.
- **Yönetici atriyumu:** maketin ortası, duvarsız; büyük masa, duvar ekranı (çalışan ajan sayısı, bekleyen onay sayısı),
  köşede sunucu dolabı = `bridge` (ajan değil, LED'leri yanıp söner), kitaplık = `info` (ajan değil). Bu ikisi
  karakter değil, eşyadır.
- **Yan Ekip Salonu:** bir basamak alçak ön kanat. 13 küçük paylaşılan masa (2 sıra, InstancedMesh), bir köşede
  "dinlenme minderleri". Boştaki yan ajan minderinde uyur; iş gelince masasına yürür. `feedback` (planned) = boş masa,
  "yakında" etiketi. Yan karakterler 0.8 ölçek, kartları küçük (yalnız ad + durum noktası; hover'da genişler).
- Renk aileleri mevcut departman renklerinden türetilir (`DEPTS`), pastel, siyah yok. Açık (Gündüz) ve koyu (Gece)
  tema korunur.

## 3. Animasyon (asıl şikâyet)

Tek saat (`THREE.Clock`), her karakterde bir durum makinesi. Hiçbir şey anında atlamaz.

| Durum | Davranış |
|---|---|
| idle | yatağında/minderinde kıvrık, nefes (ölçek 1→1.03, 3 sn), arada kulak oynatma, göz kırpma (3–6 sn rastgele) |
| idle→working | kalkar, gerinme (0.4 sn), yol noktalarıyla sandalyeye yürür (~1.2 sn, adım sallanması), oturur |
| working | patiler dönüşümlü yazar, ekran emissive titrer + kayan kod satırı dokusu, başın üstünde "…" balonu; yöneticiden iş paketleri akar |
| done | kuyruk hızlı sallanır, bir kez zıplar, kartta yeşil ✓ ; 20 sn sonra yatağına yürüyüp yatar |
| blocked | kafa eğik, üstünde zıplayan turuncu "!" balonu |
| failed | kulaklar düşük, kart kenarı kırmızı nabız |
| planned | oda/masa soluk, karakter yok |

- Geçişler: poz parametreleri kritik sönümlü yay (spring) ile 250–400 ms'de karışır; yürüme `easeInOutCubic`.
- **İş paketleri:** yönetici masasından çalışan ajanın masasına, yükseltilmiş ikinci derece Bezier yayı üzerinde
  3 parlak küre, kademeli, iz bırakarak; yalnız çalışırken.
- **Etkileşim:** hover = oda 0.08 birim yükselir + duvarlar aydınlanır + kart genişler (did / next);
  tık = kamera 700 ms tween ile odaya + sağ çekmece açılır. Boşluğa tık = genel görünüm.
- Ortam: bitkiler hafif salınır; ışık rengi gerçek saate göre sabah/akşam tonuna döner.
- `prefers-reduced-motion`: yürüme ve paketler kapalı, durum renkleri ve rozetler kalır.

## 4. Ekran düzeni (AgentsOffice3D)

- Üst şerit: **Hepsi / Ana ekip / Yan ekip** filtresi (kamera presetine de gider), "N ajan çalışıyor" canlı rozet, saat.
- Sol üst: selamlama kartı — "Bugün ana ekip X iş, yan ekip Y iş yaptı. Şu an N çalışıyor, M bekliyor; K onay var."
- Sağ: onay listesi (Onayla / Sonra) + canlı akış (mevcut veri). Ana ekip olayları önce.
- Alt: departman odak çubuğu (mevcut) + "Yan Ekip" düğmesi.
- Kartlar HTML (CSS2DRenderer), buzlu cam: ad · "uyuyor · son iş 3 sa önce" ya da "● çalışıyor: <did>"
  (kırmızı nokta nabız atar). Ana kart büyük, yan kart küçük.

## 5. Kod mimarisi

Yeni klasör `src/lib/office/`, vanilla Three.js (mevcut bağımlılık). **Yeni npm paketi ekleme.**

```
office/types.ts        OfficeAgent (+ tier), OfficeState, OfficeHit, OfficeOptions
office/layout.ts       SAF veri: oda slotları, koordinatlar, yol noktaları; tier+id -> slot (testlenebilir)
office/palette.ts      tema paletleri, departman renk aileleri
office/build/          room.ts, atrium.ts, sideHall.ts, furniture.ts, props.ts (oda eşyaları), diorama.ts
office/actor/          dog.ts (model, paylaşılan geometri/malzeme), brain.ts (durum makinesi + yürüme), poses.ts
office/fx/             packets.ts (Bezier küreleri), bubbles.ts ("…", "!", ✓)
office/camera.ts       presetler (overview / main / side / room), tween
office/cards.ts        CSS2D kartlar
office/Office.ts       sınıf; DogOffice ile AYNI açık API: constructor(host, opts), setAgents(agents, pendingApprovals),
                       focusDepartment(id) + focus(target), setTheme, pause/resume, dispose
```

- `AgentsOffice3D.tsx` tek import değişimiyle yeni sınıfa geçer. Eski `dogOffice.ts` sahip onaylayana kadar
  Ayarlar'daki "Ofis v4 (deneysel)" anahtarının arkasında yedek kalır; onaydan sonra silinir.
- Görsel kalite: `MeshStandardMaterial` (roughness 0.8–0.9), `HemisphereLight` + yumuşak gölgeli ana ışık
  (PCFSoftShadowMap), `ACESFilmicToneMapping`, sRGB çıkış, yuvarlatılmış kutular (`RoundedBoxGeometry`).
  Duvar-zemin birleşimlerinde sahte AO (koyu degrade doku). Karakter gölgeleri gerçek gölge değil, yumuşak
  "blob" decal (ucuz).
- Performans: piksel oranı ≤ 1.5; gölge haritası yalnız yerleşim değişince güncellenir; ortak geometri/malzeme;
  yan masalar InstancedMesh; etkileşim yokken 30 fps, varken 60; görünüm gizliyken çizim durur, 30 sn sonra sahne
  bırakılır (mevcut davranış); `dispose` tüm GPU kaynaklarını temizler.

## 6. Bitti testi

1. `npm run typecheck` ve `npm run build` hatasız.
2. `layout.ts` için küçük test: 9 ana rol kendi odasında, 15 yan rol salonda, çakışan slot yok, bilinmeyen id
   yan salona düşer.
3. Duman testi: `roller/coach/durum.json` içinde `state` → `working` yap; ≤ 60 sn içinde Coach köpeği masasına
   yürüyor, paketler akıyor. `done` yap → zıplıyor, ✓. Geri al.
4. Gündüz ve Gece temasında, Hepsi/Ana/Yan filtrelerinde ekran görüntüsü al, sahibe göster.
5. Görünüm 30 sn gizli → GPU belleği bırakılıyor (mevcut duman testi gibi).

## 7. Sıra

1. Veri (`tier`, `tierOf`) + `layout.ts` + testi.
2. Statik maket: odalar, atriyum, yan salon, eşyalar, kartlar → ekran görüntüsü, sahip onayı.
3. Karakter + durum makinesi + yürüme + paketler.
4. Ekran düzeni (filtre, selamlama, onay, akış) + kamera.
5. Performans, reduced-motion, tema cilası, eski ofisi anahtar arkasına al, sürüm notu (`1.14.0`).
