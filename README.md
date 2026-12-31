# Plan 3D (LiDAR) for Home Assistant

Scan your home with the LiDAR of an iPhone Pro (Apple RoomPlan), floor by floor, and get a 3D plan in a dashboard card,
with your lights, sensors and climate entities placed on it. Works fully locally.

* **Integration** `plan3d`: keeps the floors, serves the card and the 3D library, receives the plan from the phone.
* **Card** `custom:plan3d-card`: walls, doors, windows, furniture and room names; a slider cuts the walls (doll-house view);
  tap a light to toggle it, sensors show their value. `✎ Place entities` → tap the plan → pick the entity → Save.
* **iPhone app** Plan 3D (`ios/`): the card's `📱 Scan` button gives a one-time code (valid one hour) and opens the app on the
  chosen floor; scan room after room, name each one, then “Send”. No token is stored on the phone.

Needs an iPhone 12 Pro or newer Pro, or an iPad Pro (2020+), with iOS 17.

```yaml
type: custom:plan3d-card
id: casa
titlu: Casa
```

Optional: `inaltime` (px, default 560), `taietura` (0–100, default 55), `doar_iconite: true`, `fara_comutare: true`,
`modele: [{nume, url}]` for GLB / OBJ files exported from other scanner apps.

Romanian: vezi [README.ro.md](README.ro.md).

## Aplicația iOS / iOS app

- Politica de confidențialitate / Privacy policy: [docs/privacy.md](docs/privacy.md)
- Recunoașterea obiectelor (Beta) folosește YOLOv3 (domeniul public), în varianta Core ML de la Apple; se descarcă cu `scripts/aduce-modelul.sh` (nu e în git).
