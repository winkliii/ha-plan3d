# Plan 3D (LiDAR) pentru Home Assistant

Scanezi casa cu LiDAR-ul unui iPhone Pro (Apple RoomPlan), etaj cu etaj, și primești planul 3D într-un card, cu luminile,
senzorii și termostatele puse pe el. Totul merge local.

1. Adaugi integrarea **Plan 3D** (Setări → Dispozitive și servicii → Adaugă integrare). Nu cere nimic.
2. Pui cardul în tablou:
   ```yaml
   type: custom:plan3d-card
   id: casa
   titlu: Casa
   ```
3. Din aplicația Home Assistant de pe iPhone: cardul → **📱 Scanează** → alegi etajul → **Deschide aplicația Plan 3D**.
4. Scanezi cameră cu cameră și dai fiecăreia un nume, apoi apeși **Gata, trimite**. Planul apare singur pe card.
5. **✎ Pune entități** → atingi locul de pe plan → alegi entitatea → **Salvează**.

Codul din legătură e valabil o oră și merge o singură dată, numai pentru etajul ales. Pe telefon nu rămâne niciun token.
