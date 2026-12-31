# Plan 3D — texte pentru App Store Connect

De copiat în App Store Connect (nu se publică singur nimic de aici).

- **Politica de confidențialitate (URL):** https://github.com/winkliii/ha-plan3d/blob/main/docs/privacy.md
- **Confidențialitatea aplicației (App Privacy):** „Data Not Collected” (nu colectează date).
- **Categoria:** Utilities (sau Productivity). **Vârsta:** 4+.
- **Dispozitive:** iPhone / iPad cu LiDAR (Pro). La „Pricing and Availability” se debifează Apple Vision Pro
  (avertismentul ITMS-90984 venea de la `arkit`).
- **Mențiuni:** YOLOv3 (domeniul public, darknet) — apare în aplicație la Setări și despre.

## Română

**Subtitlu (30):** Planul 3D al casei, cu LiDAR

**Text promoțional (170):** Scanează casa cameră cu cameră și vezi-o în 3D, pune-o în cameră cu AR, trimite-o ca model 3D sau în Home Assistant. Totul pe telefon, fără cont.

**Descriere:**
Plan 3D face planul 3D al casei tale cu LiDAR-ul telefonului.

• Scanezi camerele pe rând, mergând încet pe lângă pereți. Aplicația le leagă singură într-un plan al etajului.
• Pereții, ușile, ferestrele și mobila sunt măsurate cu tehnologia RoomPlan de la Apple.
• Vezi planul în 3D, îl rotești cu degetul și îl pui în mărime reală în cameră (AR).
• Îl salvezi pe telefon și îl trimiți ca model 3D (USDZ) prin AirDrop, e-mail sau Fișiere — se deschide în programele 3D.
• Ai Home Assistant? Cu integrarea gratuită Plan 3D, planul apare într-un card, cu luminile și termostatele puse pe el.
• Recunoaștere de obiecte (Beta, opțională): monitoare, plante, termostate, gaura scării.

Confidențialitate: totul se face pe telefon. Fără cont, fără reclame, fără statistici. Imaginile camerei nu se salvează.

Necesită un iPhone sau iPad cu LiDAR (modelele Pro).

**Cuvinte cheie (100):** plan,casa,3D,LiDAR,scanare,camera,RoomPlan,etaj,AR,USDZ,Home Assistant,masurare,apartament

**Ce e nou:** Scanare fără Home Assistant, vizualizare 3D și AR, planurile salvate pe telefon, export USDZ. Recunoașterea de obiecte e acum opțională (Beta).

## English

**Subtitle:** 3D home floor plan with LiDAR

**Promotional text:** Scan your home room by room and see it in 3D, place it in AR, share it as a 3D model or send it to Home Assistant. All on the phone, no account.

**Description:**
Plan 3D makes a 3D floor plan of your home with your phone's LiDAR.

• Scan rooms one after another by walking slowly along the walls. The app joins them into one floor plan.
• Walls, doors, windows and furniture are measured with Apple's RoomPlan technology.
• View the plan in 3D, spin it with your finger and place it at real size in your room (AR).
• Save it on the phone and share it as a 3D model (USDZ) via AirDrop, Mail or Files — it opens in 3D software.
• Using Home Assistant? With the free Plan 3D integration the plan shows in a dashboard card, with your lights and thermostats on it.
• Object recognition (Beta, optional): monitors, plants, thermostats, the stair opening.

Privacy: everything happens on the phone. No account, no ads, no analytics. Camera pictures are not stored.

Requires an iPhone or iPad with LiDAR (Pro models).

**Keywords:** floor plan,home,3D,LiDAR,scan,room,RoomPlan,AR,USDZ,Home Assistant,measure,apartment

## Note pentru recenzorul Apple (App Review notes)

The app works without any account or server. To test: tap "Scanează o casă sau un etaj", enter a name, tap "Scanează prima cameră",
scan a room by walking along its walls (LiDAR device needed), tap "Gata camera", name the room, then tap "Vezi planul 3D" to see the
3D model (QuickLook, with AR and share). Saved plans are under "Planurile mele". Sending to Home Assistant is optional and only used
when the app is opened from the user's own Home Assistant dashboard (plan3d:// link); it needs no login in the app.

## Capturi de ecran (de făcut pe telefon)

1. Ecranul de start („Planul 3D al casei tale”). 2. Scanarea unei camere (ecranul RoomPlan). 3. Lista camerelor scanate.
4. Planul 3D deschis. 5. Planul pus în cameră (AR). 6. Cardul din Home Assistant (opțional).
Mărimea cerută: iPhone 6,9" (1320 × 2868) — de pe un iPhone Pro Max; sau 6,5" (1284 × 2778).
