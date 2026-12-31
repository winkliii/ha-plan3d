// plan3d-card: planul 3D al casei, scanat cu LiDAR-ul iPhone-ului (aplicația Plan 3D, Apple RoomPlan) și trimis în Home Assistant
// prin integrarea plan3d. Etajele vin din integrare (ws plan3d/etaje, plan3d/plan, plan3d/subscribe); butonul „📱 Scanează” cere un cod
// de o singură folosință (plan3d/cod) și deschide aplicația pe telefon. Merge și cu un fișier GLB / OBJ (config modele: [{nume, url}]).
// Config: type: custom:plan3d-card, id: casa, titlu, inaltime: 560, taietura: 80, doar_iconite, fara_comutare, puncte: [{e, m, p:[x,y,z], n}].
// Punctele se pun din card: „✎ Pune entități” → clic pe plan → alegi entitatea → „Salvează” (scrie în configul tabloului).
const P3_VER = "0.2.20";
const P3_COMUTA = ["light", "switch", "input_boolean", "fan"];
const P3_DOMENII = ["light", "switch", "input_boolean", "fan", "sensor", "binary_sensor", "climate", "cover", "lock", "media_player", "camera", "valve"];
const P3_ICON = { light: "mdi:lightbulb", switch: "mdi:toggle-switch-variant", input_boolean: "mdi:toggle-switch-variant", fan: "mdi:fan",
  sensor: "mdi:gauge", binary_sensor: "mdi:checkbox-blank-circle-outline", climate: "mdi:thermostat", cover: "mdi:window-shutter",
  lock: "mdi:lock", media_player: "mdi:speaker", camera: "mdi:cctv", valve: "mdi:valve" };
const P3_ICON_CLASA = { temperature: "mdi:thermometer", humidity: "mdi:water-percent", power: "mdi:flash", energy: "mdi:lightning-bolt",
  illuminance: "mdi:brightness-5", door: "mdi:door", window: "mdi:window-closed-variant", opening: "mdi:window-closed-variant",
  motion: "mdi:motion-sensor", occupancy: "mdi:account", presence: "mdi:account", smoke: "mdi:smoke-detector", moisture: "mdi:water-alert",
  carbon_dioxide: "mdi:molecule-co2" };
const P3_CSS = `:host{display:block}
[hidden]{display:none!important}
.nota-co{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:rgba(30,30,40,.85);color:#fff;padding:7px 14px;border-radius:999px;font-size:13px;z-index:5;pointer-events:none;max-width:90%;text-align:center}
.ed .ls div.on{background:var(--secondary-background-color);font-weight:600}
ha-card{overflow:hidden;position:relative}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--divider-color)}
.bar .tit{font-weight:500;font-size:16px;margin-right:auto;display:flex;align-items:center;gap:6px}
.bar button,.ed button{font:inherit;font-size:13px;padding:6px 13px;border-radius:999px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer}
.bar button.on{background:#534AB7;border-color:#534AB7;color:#fff}
.bar button.ed-on{background:#EF9F27;border-color:#EF9F27;color:#412402}
.sc{position:relative;width:100%;touch-action:none;background:var(--secondary-background-color,#1c1c1c)}
.sc canvas{display:block;width:100%;height:100%}
.lay{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.pt{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;display:flex;align-items:center;gap:4px;padding:4px 9px 4px 6px;border-radius:999px;
 font-size:12px;font-weight:500;white-space:nowrap;cursor:pointer;background:rgba(30,30,40,.78);color:#fff;border:1px solid rgba(255,255,255,.25);
 box-shadow:0 2px 6px rgba(0,0,0,.35);user-select:none;-webkit-user-select:none}
.pt ha-icon{--mdc-icon-size:17px}
.pt.a{background:#EF9F27;color:#412402;border-color:#EF9F27}
.pt.o{background:#E24B4A;border-color:#E24B4A}
.pt.x{opacity:.5}
.pt.edm{outline:2px dashed #EF9F27;outline-offset:2px}
.pt.mic span{display:none}
.msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;color:var(--secondary-text-color);font-size:14px;line-height:1.5;pointer-events:none}
.ft{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:8px 12px;font-size:13px;color:var(--secondary-text-color)}
.ft input[type=range]{flex:1;min-width:120px;accent-color:#534AB7}
.ed{position:absolute;z-index:3;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,92%);max-height:80%;display:flex;flex-direction:column;gap:8px;
 background:var(--card-background-color);color:var(--primary-text-color);border:1px solid var(--divider-color);border-radius:16px;padding:12px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
.ed input{font:inherit;font-size:16px;padding:8px 10px;border-radius:10px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color)}
.ed .ls{overflow:auto;display:flex;flex-direction:column;gap:2px;min-height:60px}
.ed .ls div{padding:7px 8px;border-radius:8px;cursor:pointer;display:flex;gap:8px;align-items:center;font-size:14px}
.ed .ls div:hover,.ed .ls div.sel{background:rgba(83,74,183,.18)}
.ed .ls small{color:var(--secondary-text-color);font-size:11px;margin-left:auto}
.ed .bt{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.ed .bt .rosu{color:#E24B4A;border-color:#E24B4A}
.nota{font-size:12px;color:var(--secondary-text-color)}
.cam{position:absolute;transform:translate(-50%,-50%);pointer-events:none;font-size:13px;font-weight:600;color:var(--primary-text-color);
 text-shadow:0 0 4px var(--card-background-color,#fff),0 0 8px var(--card-background-color,#fff);white-space:nowrap;letter-spacing:.2px}
.ed select{font:inherit;font-size:16px;padding:8px 10px;border-radius:10px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color)}
.ed a.mare{display:block;text-align:center;text-decoration:none;font-size:16px;font-weight:600;padding:13px;border-radius:12px;background:#534AB7;color:#fff}
.ed ol{margin:0;padding-left:20px;font-size:13px;line-height:1.5}`;

class Plan3dCard extends HTMLElement {
  setConfig(c) {
    if (!c) throw new Error("Lipsește configurarea");
    const vechi = this._c;
    this._c = c;
    if (!this._edit) this._puncte = JSON.parse(JSON.stringify(c.puncte || []));
    this._glb = ((c.modele && c.modele.length) ? c.modele : (c.model ? [{ nume: "Casa", url: c.model }] : []))
      .map((m, i) => ({ k: "glb:" + i, nume: m.nume || ("Model " + (i + 1)), url: m.url }));
    this._refaEtajele();
    if (this._root && vechi && JSON.stringify(vechi.modele || vechi.model) !== JSON.stringify(c.modele || c.model)) { this._incarcaModelul(); }
    if (this._root) this._facPunctele();
  }
  getCardSize() { return 10; }
  set hass(h) {
    this._h = h;
    if (!this._root) this._build();
    this._upd();
  }
  connectedCallback() { if (this._ro && this._sc) this._ro.observe(this._sc); if (this._h && this._root && !this._abonat) this._aboneaza(); this._cere(); }
  disconnectedCallback() { if (this._ro) this._ro.disconnect(); if (this._abonat) { this._abonat.then(u => u && u()).catch(() => {}); this._abonat = null; } }

  _refaEtajele() {
    this._modele = [...(this._rp || []).map(f => ({ k: "rp:" + f.id, id: f.id, nume: f.nume, rp: true, act: f.actualizat })), ...(this._glb || [])];
    if (this._mk && !this._modele.some(m => m.k === this._mk)) this._mk = null;
    if (!this._mk && this._modele.length) this._mk = this._modele[0].k;
    this._m = this._mk;
  }

  async _cereEtajele() {
    try { const r = await this._h.callWS({ type: "plan3d/etaje" }); this._rp = r.etaje || []; this._areInt = true; }
    catch (e) { this._rp = []; this._areInt = false; }
    this._refaEtajele();
  }

  _aboneaza() {
    if (!this._h || !this._h.connection) return;
    this._abonat = this._h.connection.subscribeMessage(async ev => {
      const inainte = JSON.stringify((this._rp || []).map(f => [f.id, f.actualizat]));
      this._rp = ev.etaje || []; this._refaEtajele();
      if (ev.etaj && (this._mk === "rp:" + ev.etaj || inainte !== JSON.stringify(this._rp.map(f => [f.id, f.actualizat])))) {
        if (!this._modele.some(m => m.k === this._mk) || this._mk === "rp:" + ev.etaj) this._mk = this._m = this._modele.some(m => m.k === "rp:" + ev.etaj) ? "rp:" + ev.etaj : this._mk;
        this._incarcaModelul();
      } else this._facEtajele();
    }, { type: "plan3d/subscribe" }).catch(() => null);
  }

  _build() {
    const r = this.attachShadow({ mode: "open" });
    this._root = r;
    const h = this._c.inaltime || 560;
    r.innerHTML = `<style>${P3_CSS}</style><ha-card>
      <div class="bar"><div class="tit"><ha-icon icon="mdi:floor-plan"></ha-icon>${this._esc(this._c.titlu || "Plan 3D")}</div>
        <span class="et"></span>
        <button data-v="sus" title="Privire de sus">⬒ Sus</button><button data-v="3d" title="Privire din colț">◈ 3D</button>
        <button class="b-ru" title="Arată lungimea pereților și lățimea ușilor și ferestrelor, măsurate de LiDAR">📏 Ruletă</button><button class="b-ap" title="Pune pe plan și ce a recunoscut telefonul în imagine (monitoare, plante, termostate, gaura scării, geamuri de acoperiș). Poate greși.">✨ Recunoaștere (Beta)</button><button class="b-sc" hidden>📱 Scanează</button><button class="b-co" hidden>🛠 Corectează planul</button><button class="b-ed">✎ Pune entități</button></div>
      <div class="sc" style="height:${h}px"><div class="lay"></div><div class="msg">Se încarcă planul…</div></div>
      <div class="ft"><span>Tăietură pereți</span><input type="range" class="taie" min="0" max="100" value="${this._c.taietura ?? 55}"><span class="tv"></span>
        <span class="nota edn" hidden>Clic pe plan unde e aparatul, apoi alege entitatea. Clic pe o etichetă = o scoți.</span>
        <button class="b-au" hidden title="Termostatele și luminile din zonele Home Assistant cu același nume ca o cameră scanată">⚡ Pune automat din zone</button>
        <button class="b-sv" hidden>💾 Salvează</button><button class="b-rn" hidden>Renunță</button></div>
    </ha-card>`;
    this._sc = r.querySelector(".sc");
    this._lay = r.querySelector(".lay");
    this._msg = r.querySelector(".msg");
    r.querySelectorAll("[data-v]").forEach(b => b.onclick = () => this._vedere(b.dataset.v));
    r.querySelector(".b-ed").onclick = () => this._comutaEditarea();
    r.querySelector(".b-sc").onclick = () => this._fereastraScanare();
    r.querySelector(".b-co").onclick = () => this._comutaCorectarea();
    // implicit doar planul măsurat de Apple; recunoașterea din imagine se pornește de mână (Beta)
    this._doarApple = this._c.recunoastere !== true && localStorage.getItem("plan3d_recunoastere") !== "1";
    // ruleta pornită de la început (cerut 31.12); oprită de mână rămâne oprită
    this._ruleta = this._c.ruleta !== false && localStorage.getItem("plan3d_ruleta") !== "0";
    const bRu = r.querySelector(".b-ru");
    bRu.classList.toggle("on", this._ruleta);
    bRu.onclick = () => { this._ruleta = !this._ruleta; localStorage.setItem("plan3d_ruleta", this._ruleta ? "1" : "0"); bRu.classList.toggle("on", this._ruleta); this._redesenRp && this._redesenRp(); };
    const bAp = r.querySelector(".b-ap");
    const arataAp = () => bAp.classList.toggle("on", !this._doarApple);
    arataAp();
    bAp.onclick = () => { this._doarApple = !this._doarApple; localStorage.setItem("plan3d_recunoastere", this._doarApple ? "0" : "1"); arataAp(); this._redesenRp && this._redesenRp(); };
    r.querySelector(".b-au").onclick = () => this._puneAutomat();
    r.querySelector(".b-sv").onclick = () => this._salveaza();
    r.querySelector(".b-rn").onclick = () => { this._puncte = JSON.parse(JSON.stringify(this._c.puncte || [])); this._comutaEditarea(false); };
    const taie = r.querySelector(".taie");
    taie.oninput = () => {
      this._taie = +taie.value; this._aplicaTaietura();
      if (this._planRp) { clearTimeout(this._tRp); this._tRp = setTimeout(() => this._redesenRp(), 60); }
      this._cere();
    };
    this._taie = +taie.value;
    this._pornesteThree();
  }

  _esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  _abs(u) { return new URL(u, location.origin).href; }

  async _pornesteThree() {
    try {
      const lib = this._c.lib || "/plan3d_static/plan3d-three.js";
      const T = await import(this._abs(lib) + (lib.includes("?") ? "" : "?v=" + P3_VER));
      this._T = T;
      const modDesen = await import(this._abs("/plan3d_static/plan3d-desen.js") + "?v=" + P3_VER);
      this._desen = modDesen.deseneazaPlan; this._MARIMI = modDesen.MARIMI_NOI;
    } catch (e) {
      this._msg.innerHTML = "<div>" + (`Nu găsesc biblioteca 3D (<code>${this._esc(this._c.lib || "/plan3d_static/plan3d-three.js")}</code>).<br>${this._esc(e.message || e)}`) + "</div>";
      return;
    }
    const T = this._T;
    const ren = new T.WebGLRenderer({ antialias: true, alpha: true });
    ren.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    ren.outputColorSpace = T.SRGBColorSpace;
    ren.localClippingEnabled = true;
    ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
    ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
    this._ren = ren;
    this._sc.insertBefore(ren.domElement, this._lay);
    const scena = new T.Scene();
    this._scena = scena;
    const pm = new T.PMREMGenerator(ren);
    scena.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    scena.environmentIntensity = 0.55;
    scena.add(new T.HemisphereLight(0xffffff, 0x8a8070, 0.9));
    const soare = new T.DirectionalLight(0xfff4e6, 2.2); soare.position.set(7, 14, 5);
    soare.castShadow = true; soare.shadow.mapSize.set(2048, 2048); soare.shadow.bias = -0.0004; soare.shadow.normalBias = 0.02;
    scena.add(soare); scena.add(soare.target); this._soare = soare;
    this._cam = new T.PerspectiveCamera(45, 1, 0.05, 500);
    this._ctl = new T.OrbitControls(this._cam, ren.domElement);
    this._ctl.enableDamping = false;
    this._ctl.addEventListener("change", () => this._cere());
    this._plan = new T.Plane(new T.Vector3(0, -1, 0), 2);
    // becurile: un set fix de lumini (numarul nu se schimba → fara recompilare), aprinse cand e entitatea aprinsa
    this._becuri = [];
    for (let i = 0; i < 12; i++) { const l = new T.PointLight(0xffc46b, 0, 5, 1.6); scena.add(l); this._becuri.push(l); }
    this._ro = new ResizeObserver(() => this._dim());
    this._ro.observe(this._sc);
    this._leagaClicul();
    this._dim();
    await this._cereEtajele();
    this._root.querySelector(".b-sc").hidden = !(this._areInt && this._h.user && this._h.user.is_admin);
    if (this.isConnected) this._aboneaza();
    this._incarcaModelul();
  }

  _dim() {
    if (!this._ren) return;
    const w = this._sc.clientWidth || 300, h = this._sc.clientHeight || 300;
    this._ren.setSize(w, h, false);
    this._cam.aspect = w / h; this._cam.updateProjectionMatrix();
    this._cere();
  }

  _facEtajele() {
    const el = this._root.querySelector(".et");
    if (this._modele.length < 2) { el.innerHTML = ""; return; }
    el.innerHTML = this._modele.map(m => `<button data-m="${this._esc(m.k)}" class="${m.k === this._m ? "on" : ""}">${this._esc(m.nume)}</button>`).join(" ");
    el.style.display = "flex"; el.style.gap = "6px"; el.style.flexWrap = "wrap";
    el.querySelectorAll("button").forEach(b => b.onclick = () => { this._mk = this._m = b.dataset.m; this._incarcaModelul(); });
  }

  async _incarcaModelul() {
    if (!this._T) return;
    this._facEtajele();
    const T = this._T;
    if (this._obiect) { this._scena.remove(this._obiect); this._obiect = null; }
    const m = this._modele.find(x => x.k === this._m);
    if (!m) {
      this._msg.innerHTML = "<div>" + (this._areInt
        ? (this._h.user && this._h.user.is_admin ? "Încă nu e scanat niciun etaj.<br>Apasă <b>📱 Scanează</b> de pe iPhone." : "Încă nu e scanat niciun etaj.")
        : "Nu găsesc integrarea Plan 3D și nici un fișier la <code>modele</code>.") + "</div>";
      this._msg.hidden = false; this._box = null; this._camere = []; this._facPunctele(); return;
    }
    this._msg.textContent = "Se încarcă planul…"; this._msg.hidden = false;
    const nr = this._nrIncarcare = (this._nrIncarcare || 0) + 1;
    try {
      let obj;
      if (m.rp) {
        const r = await this._h.callWS({ type: "plan3d/plan", etaj: m.id });
        if (nr !== this._nrIncarcare) return;
        this._planRp = r.plan || {};
        obj = this._desenRp();
        this._camere = this._planRp.camere || [];
      } else {
        const url = this._abs(m.url);
        const fel = m.url.toLowerCase().split("?")[0].endsWith(".obj") ? "obj" : "glb";
        obj = await new Promise((da, nu) => {
          const L = fel === "obj" ? new T.OBJLoader() : new T.GLTFLoader();
          L.load(url, r => da(fel === "obj" ? r : r.scene), undefined, nu);
        });
        this._camere = []; this._planRp = null; this._loc = null;
      }
      if (nr !== this._nrIncarcare) return;
      if (!m.rp) obj.traverse(o => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(mt => { if (!mt) return; mt.side = T.DoubleSide; mt.clippingPlanes = [this._plan]; mt.clipShadows = true; mt.needsUpdate = true; });
      });
      obj.traverse(o => { if (o.isLineSegments && o.material) o.material.clippingPlanes = [this._plan]; });
      this._obiect = obj;
      this._scena.add(obj);
      obj.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(obj, true);
      this._box = box;
      this._potrivesteUmbra();
      this._msg.hidden = true;
      this._aplicaTaietura();
      if (this._ultimulM !== m.k) this._vedere("3d");
      this._ultimulM = m.k;
      this._arataCorectarea();
      this._facPunctele();
    } catch (e) {
      if (nr !== this._nrIncarcare) return;
      this._msg.innerHTML = "<div>" + (`Nu pot încărca <code>${this._esc(m.url || m.nume)}</code>.<br>${this._esc(e.message || e)}`) + "</div>";
      this._msg.hidden = false;
    }
  }

  _aplicaTaietura() {
    const tv = this._root.querySelector(".tv");
    if (!this._box) { tv.textContent = ""; return; }
    if (this._planRp) {
      // planul scanat se taie în geometrie (pereți cu capac), nu cu planul de tăiere: mobila rămâne întreagă
      const y = this._hRp * (this._taie / 100);
      this._plan.constant = 1e6; this._taieY = this._taie >= 100 ? 1e6 : y;
      tv.textContent = this._taie >= 100 ? "fără" : y.toFixed(2).replace(".", ",") + " m";
      return;
    }
    const y0 = this._box.min.y, y1 = this._box.max.y;
    const y = y0 + (y1 - y0) * (this._taie / 100);
    this._plan.constant = this._taie >= 100 ? 1e6 : y; this._taieY = this._plan.constant;
    tv.textContent = this._taie >= 100 ? "fără" : (y - y0).toFixed(2).replace(".", ",") + " m";
  }

  _vedere(v) {
    if (!this._box || !this._T) return;
    const T = this._T, c = this._box.getCenter(new T.Vector3()), s = this._box.getSize(new T.Vector3());
    const d = Math.max(s.x, s.z, 3) * 0.95;
    this._ctl.target.copy(c);
    if (v === "sus") this._cam.position.set(c.x, c.y + d * 1.35, c.z + 0.001);
    else this._cam.position.set(c.x + d * 0.75, c.y + d * 0.9, c.z + d * 0.9);
    this._cam.near = d / 200; this._cam.far = d * 20; this._cam.updateProjectionMatrix();
    this._ctl.update();
    this._root.querySelectorAll("[data-v]").forEach(b => b.classList.toggle("on", b.dataset.v === v));
    this._cere();
  }

  _cere() {
    if (this._cerut || !this._ren) return;
    this._cerut = true;
    requestAnimationFrame(() => { this._cerut = false; if (this.isConnected) this._deseneaza(); });
  }

  _deseneaza() {
    this._ren.render(this._scena, this._cam);
    this._pozitioneaza();
  }

  // --- planul RoomPlan: desenat de plan3d-desen.js (pereți cu goluri, uși, ferestre, mobilă pe categorii) ---
  _desenRp() {
    const pl = this._planRp || {};
    this._hRp = Math.max(1, ...(pl.pereti || []).map(w => (w.d && w.d[1]) || 0));
    const taie = this._taie >= 100 ? null : this._hRp * (this._taie / 100);
    const r = this._desen(this._T, this._doarApple ? Object.assign({}, pl, { __doarApple: true }) : pl, { taie, cote: this._ruleta });
    this._loc = r.continut;
    return r.grup;
  }

  _redesenRp() {
    if (!this._planRp || !this._obiect) return;
    const vechi = this._obiect;
    const nou = this._desenRp();
    this._scena.remove(vechi);
    vechi.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this._obiect = nou; this._scena.add(nou); nou.updateMatrixWorld(true);
    this._cere();
  }

  _potrivesteUmbra() {
    if (!this._soare || !this._box) return;
    const T = this._T, c = this._box.getCenter(new T.Vector3()), s = this._box.getSize(new T.Vector3());
    const r = Math.max(s.x, s.z) * 0.75 + 1;
    this._soare.target.position.copy(c);
    this._soare.position.set(c.x + r * 0.6, c.y + r * 1.6, c.z + r * 0.35);
    const cam = this._soare.shadow.camera;
    cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0.5; cam.far = r * 4;
    cam.updateProjectionMatrix();
  }

  // punctele salvate sunt în coordonatele planului scanat; pe ecran planul e rotit și centrat
  _inLume(p, v) {
    v.set(p[0], p[1], p[2]);
    return this._loc ? this._loc.localToWorld(v) : v;
  }

  // --- scanarea: cod de o singură folosință + legătura care deschide aplicația pe iPhone ---
  _fereastraScanare() {
    this._inchideFereastra();
    const f = document.createElement("div");
    f.className = "ed";
    const opt = (this._rp || []).map(e => `<option value="${this._esc(e.id)}">${this._esc(e.nume)} (scanat din nou)</option>`).join("");
    f.innerHTML = `<b>📱 Scanează un etaj</b>
      <select class="et-al"><option value="">＋ Etaj nou…</option>${opt}</select>
      <input class="et-nume" placeholder="Numele etajului (Parter, Etaj, Pod…)">
      <div class="zona"></div>
      <div class="bt"><button class="rosu sterge" hidden>🗑 Șterge etajul</button><button class="nu">Închide</button><button class="da">Mai departe</button></div>`;
    this._sc.appendChild(f);
    const al = f.querySelector(".et-al"), nume = f.querySelector(".et-nume"), zona = f.querySelector(".zona"), da = f.querySelector(".da"), st = f.querySelector(".sterge");
    const pune = () => { const e = (this._rp || []).find(x => x.id === al.value); nume.value = e ? e.nume : ""; nume.hidden = !!e; st.hidden = !e; };
    if (this._m && String(this._m).startsWith("rp:")) al.value = String(this._m).slice(3);
    al.onchange = pune; pune();
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    st.onclick = async () => {
      const e = (this._rp || []).find(x => x.id === al.value);
      if (!e || !confirm(`Ștergi planul „${e.nume}”? Entitățile puse pe el rămân în card, dar nu se mai văd.`)) return;
      try { await this._h.callWS({ type: "plan3d/sterge", etaj: e.id }); this._inchideFereastra(); }
      catch (err) { zona.innerHTML = `<span class="nota">✗ ${this._esc(err.message || err.code || err)}</span>`; }
    };
    da.onclick = async () => {
      const n = nume.value.trim();
      if (!n) { nume.focus(); return; }
      da.disabled = true;
      try {
        const r = await this._h.callWS(Object.assign({ type: "plan3d/cod", nume: n }, al.value ? { etaj: al.value } : {}));
        const q = new URLSearchParams({ ha: location.origin, cod: r.cod, etaj: r.etaj, nume: r.nume });
        const link = `${r.schema || "plan3d"}://scan?${q.toString()}`;
        const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        // Aplicația Home Assistant de pe iPhone nu deschide direct plan3d://: trecem printr-o pagină deschisă în Safari.
        const pagina = `${location.origin}/plan3d_static/deschide.html?${q.toString()}`;
        zona.innerHTML = `<a class="mare" href="${this._esc(pagina)}" target="_blank" rel="noopener">Deschide aplicația Plan 3D</a>
          <span class="nota">Se deschide Safari; la întrebare apasă „Deschide”. <a href="${this._esc(link)}">Direct</a></span>
          <ol><li>Scanezi cameră cu cameră (mergi încet, telefonul spre pereți).</li><li>După fiecare cameră îi dai numele.</li>
          <li>La „Gata, trimite”, planul vine singur aici.</li></ol>
          <span class="nota">Codul e valabil o oră, pentru „${this._esc(r.nume)}”.${ios ? "" : " Deschide cardul de pe iPhone-ul cu LiDAR (Pro)."}</span>`;
        da.hidden = true; al.disabled = true; nume.disabled = true;
      } catch (err) {
        zona.innerHTML = `<span class="nota">✗ ${this._esc(err.message || err.code || err)}</span>`;
        da.disabled = false;
      }
    };
  }

  // --- punctele (entitatile) ---
  _puncteleModelului() { return (this._puncte || []).map((p, i) => ({ p, i })).filter(x => String(x.p.m ?? "") === String(this._m)); }

  _facPunctele() {
    if (!this._lay) return;
    this._lay.innerHTML = "";
    this._el = [];
    this._elCam = (this._camere || []).map(c => { const d = document.createElement("div"); d.className = "cam"; d.textContent = c.nume; this._lay.appendChild(d); return { d, p: { p: c.c } }; });
    for (const { p, i } of this._puncteleModelului()) {
      const d = document.createElement("div");
      d.className = "pt";
      d.innerHTML = `<ha-icon></ha-icon><span></span>`;
      d.onclick = ev => { ev.stopPropagation(); this._apasaPunct(i); };
      this._lay.appendChild(d);
      this._el.push({ d, p, i });
    }
    this._upd();
  }

  _stare(e) { return this._h && e ? this._h.states[e] : null; }

  _textPunct(p, st) {
    const nume = p.n || (st && st.attributes.friendly_name) || p.e;
    if (!st) return { t: nume + " ?", ic: "mdi:help-circle-outline", cls: "x" };
    const dom = p.e.split(".")[0], dc = st.attributes.device_class;
    let ic = st.attributes.icon || P3_ICON_CLASA[dc] || P3_ICON[dom] || "mdi:circle";
    if (st.state === "unavailable" || st.state === "unknown") return { t: nume, ic, cls: "x" };
    if (dom === "sensor") {
      const v = parseFloat(st.state), u = st.attributes.unit_of_measurement || "";
      const val = isNaN(v) ? st.state : v.toLocaleString("ro-RO", { maximumFractionDigits: u === "°C" || u === "%" ? 1 : 2 });
      return { t: (p.n ? p.n + " " : "") + val + (u ? (u === "°C" || u === "%" ? u : " " + u) : ""), ic, cls: "" };
    }
    if (dom === "climate") {
      const a = st.attributes, t = a.current_temperature;
      return { t: (p.n ? p.n + " " : "") + (t != null ? (+t).toLocaleString("ro-RO", { maximumFractionDigits: 1 }) + "°" : "") + (a.temperature != null ? " → " + a.temperature + "°" : ""), ic, cls: st.state === "heat" && a.hvac_action === "heating" ? "a" : "" };
    }
    if (dom === "binary_sensor") return { t: nume, ic, cls: st.state === "on" ? "o" : "" };
    if (dom === "cover" || dom === "lock" || dom === "valve") return { t: nume, ic, cls: (st.state === "open" || st.state === "unlocked") ? "o" : "" };
    const on = st.state === "on" || st.state === "playing";
    return { t: nume, ic, cls: on ? "a" : "" };
  }

  _upd() {
    if (!this._el) return;
    const T = this._T;
    let b = 0;
    for (const x of this._el) {
      const st = this._stare(x.p.e), r = this._textPunct(x.p, st);
      const ic = x.d.firstChild; if (ic.icon !== r.ic) ic.icon = r.ic;
      x.d.lastChild.textContent = r.t;
      x.d.className = "pt " + r.cls + (this._edit ? " edm" : "") + (this._c.doar_iconite ? " mic" : "");
      x.d.title = (st && st.attributes.friendly_name || x.p.e) + (st ? " — " + st.state : "");
      if (T && this._becuri && b < this._becuri.length && x.p.e.startsWith("light.") && st && st.state === "on" && x.p.p) {
        const l = this._becuri[b++];
        this._inLume(x.p.p, l.position);
        const rgb = st.attributes.rgb_color;
        l.color.set(rgb ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : "#ffc46b");
        l.intensity = 1.2 + 2.2 * ((st.attributes.brightness ?? 255) / 255);
      }
    }
    if (this._becuri) for (; b < this._becuri.length; b++) this._becuri[b].intensity = 0;
    this._cere();
  }

  _pozitioneaza() {
    if (!this._el || !this._T) return;
    const T = this._T, w = this._sc.clientWidth, h = this._sc.clientHeight, v = new T.Vector3();
    for (const x of [...(this._elCam || []), ...this._el]) {
      if (!x.p.p) { x.d.style.display = "none"; continue; }
      // ce e deasupra tăieturii (becuri pe tavan) coboară la tăietură, ca să se vadă
      this._inLume(x.p.p, v);
      if (this._taie < 100) v.y = Math.min(v.y, this._taieY);
      const taiat = false;
      v.project(this._cam);
      const vizibil = v.z < 1 && v.z > -1 && !taiat;
      x.d.style.display = vizibil ? "" : "none";
      x.d.style.left = ((v.x + 1) / 2 * w) + "px";
      x.d.style.top = ((1 - v.y) / 2 * h) + "px";
    }
  }

  _apasaPunct(i) {
    const p = this._puncte[i];
    if (this._edit) { this._fereastraPunct(i); return; }
    const dom = p.e.split(".")[0];
    if (P3_COMUTA.includes(dom) && !this._c.fara_comutare) {
      this._h.callService(dom === "input_boolean" ? "input_boolean" : dom, "toggle", { entity_id: p.e });
    } else {
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: p.e }, bubbles: true, composed: true }));
    }
  }

  // --- editarea ---
  _comutaEditarea(pe) {
    this._edit = pe ?? !this._edit;
    if (this._edit && this._corect) this._comutaCorectarea(false);
    const r = this._root;
    r.querySelector(".b-ed").classList.toggle("ed-on", this._edit);
    r.querySelector(".b-ed").textContent = this._edit ? "✎ Pun entități…" : "✎ Pune entități";
    ["b-sv", "b-rn", "edn"].forEach(k => r.querySelector("." + k).hidden = !this._edit);
    r.querySelector(".b-au").hidden = !(this._edit && this._planRp && (this._camere || []).length);
    this._inchideFereastra();
    this._facPunctele();
  }

  _leagaClicul() {
    const el = this._ren.domElement;
    let jos = null;
    el.addEventListener("pointerdown", e => { jos = { x: e.clientX, y: e.clientY }; });
    el.addEventListener("pointerup", e => {
      if (!jos || !(this._edit || this._corect) || !this._obiect) return;
      const mutat = Math.hypot(e.clientX - jos.x, e.clientY - jos.y) > 6; jos = null;
      if (mutat) return;
      const T = this._T, rc = el.getBoundingClientRect();
      const m = new T.Vector2(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      const ray = new T.Raycaster(); ray.setFromCamera(m, this._cam);
      const hit = ray.intersectObject(this._obiect, true).find(x => this._planRp || this._taie >= 100 || x.point.y <= this._plan.constant + 0.001);
      if (this._corect) {
        if (hit && this._asteaptaLoc) { const f = this._asteaptaLoc; this._asteaptaLoc = null; f(hit.point); return; }
        if (hit) this._fereastraCorectura(hit.object, hit.point); else this._inchideFereastra();
        return;
      }
      if (!hit) return;
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new T.Vector3(0, 1, 0);
      const pt = hit.point.clone().addScaledVector(n, 0.08);
      if (this._loc) this._loc.worldToLocal(pt);
      this._fereastraNoua([+pt.x.toFixed(3), +pt.y.toFixed(3), +pt.z.toFixed(3)]);
    });
  }

  // --- punerea automată: camera scanată „Dormitor” ↔ zona Home Assistant „Dormitor” → termostatele pe perete, luminile pe tavan ---
  _puneAutomat() {
    const h = this._h, pl = this._planRp;
    if (!h || !pl) return;
    const norm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const lipit = t => norm(t).replace(/ /g, "");
    const zone = Object.values(h.areas || {}).map(a => ({ id: a.area_id, n: lipit(a.name) }));
    const areDispozitiv = id => !!((h.entities || {})[id] || {}).device_id;
    const zonaEnt = id => {
      const e = (h.entities || {})[id];
      if (!e || e.hidden || e.entity_category) return null;
      return e.area_id || (e.device_id && h.devices && h.devices[e.device_id] && h.devices[e.device_id].area_id) || null;
    };
    const puse = new Set((this._puncte || []).map(p => p.e));
    const pereti = (pl.pereti || []).filter(w => w.t && w.d && w.d[1] > 1.6);
    const hTavan = this._hRp || 2.4;
    let n = 0; const camereFara = [];
    for (const cam of this._camere || []) {
      const cn = lipit(cam.nume);
      if (!cn) continue;
      const z = zone.find(a => a.n === cn);
      // în zona camerei, sau fără zonă dar cu numele camerei în nume (climate.dormitor, light.pereteerika_l1)
      const alCamerei = id => {
        if (puse.has(id) || !(id.startsWith("climate.") || id.startsWith("light."))) return false;
        if (!(h.entities || {})[id] || h.entities[id].hidden || h.entities[id].entity_category) return false;
        const za = zonaEnt(id);
        if (za) return !!z && za === z.id;
        const st = h.states[id];
        return lipit(id.split(".")[1]).includes(cn) || lipit(st && st.attributes.friendly_name).includes(cn);
      };
      const ent = Object.keys(h.states).filter(alCamerei);
      // doar aparatele (cu dispozitiv), nu termostatele / grupurile făcute din automatizări, dacă există aparate
      const fizice = l => l.some(areDispozitiv) ? l.filter(areDispozitiv) : l;
      const term = fizice(ent.filter(id => id.startsWith("climate.")));
      const lum = fizice(ent.filter(id => id.startsWith("light.")));
      if (!term.length && !lum.length) { camereFara.push(cam.nume); continue; }
      const [cx, cy, cz] = cam.c;
      // peretele cel mai apropiat de mijlocul camerei
      let bp = null, bd = Infinity;
      for (const w of pereti) {
        const ax = [w.t[0], w.t[2]], c = [w.t[12], w.t[14]], d = [cx - c[0], cz - c[1]];
        const s = d[0] * ax[0] + d[1] * ax[1];
        if (Math.abs(s) > w.d[0] / 2 - 0.3) continue;
        const pe = [c[0] + ax[0] * s, c[1] + ax[1] * s], dist = Math.hypot(cx - pe[0], cz - pe[1]);
        if (dist < bd && dist > 0.3) { bd = dist; bp = { pe, ax, spre: [(cx - pe[0]) / dist, (cz - pe[1]) / dist] }; }
      }
      term.forEach((id, i) => {
        const o = bp ? [bp.pe[0] + bp.spre[0] * 0.08 + bp.ax[0] * (i - (term.length - 1) / 2) * 0.45, bp.pe[1] + bp.spre[1] * 0.08 + bp.ax[1] * (i - (term.length - 1) / 2) * 0.45] : [cx, cz];
        this._puncte.push({ e: id, m: this._m, p: [+o[0].toFixed(3), +(cy + 1.5).toFixed(3), +o[1].toFixed(3)] }); puse.add(id); n++;
      });
      lum.forEach((id, i) => {
        const u = (i - (lum.length - 1) / 2) * 0.6;
        this._puncte.push({ e: id, m: this._m, p: [+(cx + u).toFixed(3), +(cy + hTavan - 0.1).toFixed(3), +cz.toFixed(3)] }); puse.add(id); n++;
      });
    }
    this._facPunctele();
    this._spune(n ? `Am pus ${n} entități (termostate pe perete, lumini pe tavan). Mută / scoate ce nu e bine, apoi 💾 Salvează.`
      : "N-am găsit nimic nou pentru " + (camereFara.join(", ") || "camere") + ". Pune termostatele / luminile în zona cu același nume ca încăperea scanată.");
  }

  // --- corectarea planului scanat: clic pe un element → ce e de fapt (grindă, ușă, geam, gol) sau „scoate” ---
  _arataCorectarea() {
    const b = this._root.querySelector(".b-co");
    const poate = !!(this._planRp && this._h && this._h.user && this._h.user.is_admin);
    b.hidden = !poate;
    if (!poate && this._corect) this._comutaCorectarea(false);
  }

  _comutaCorectarea(pe) {
    this._corect = pe ?? !this._corect;
    if (this._corect && this._edit) this._comutaEditarea(false);
    const b = this._root.querySelector(".b-co");
    b.classList.toggle("ed-on", this._corect);
    b.textContent = this._corect ? "🛠 Atinge ce e greșit… (gata)" : "🛠 Corectează planul";
    this._inchideFereastra();
    this._asteaptaLoc = null;
    if (this._corect) this._spune("Atinge ce e greșit — sau podeaua / peretele ca să pui un calorifer, un dulap în perete, un birou…");
  }

  _spune(t) {
    let n = this._root.querySelector(".nota-co");
    if (!n) { n = document.createElement("div"); n.className = "nota-co"; this._sc.appendChild(n); }
    n.textContent = t; n.hidden = false;
    clearTimeout(this._tNota); this._tNota = setTimeout(() => { n.hidden = true; }, 3500);
  }

  // punctul atins, în coordonatele planului; jos = podeaua
  _inPlan(punct) {
    const p = this._loc ? this._loc.worldToLocal(punct.clone()) : punct.clone();
    const ps = (this._planRp.pereti || []).filter(w => w.t && w.d);
    const jos = ps.length ? Math.min(...ps.map(w => w.t[13] - w.d[1] / 2)) : 0;
    return { p, jos };
  }

  // obiect pus de mână: lipit cu spatele de cel mai apropiat perete (dacă e la sub 1 m), cu fața spre cameră
  _valoareObiectNou(fel, punct, unghiVechi) {
    const T = this._T, { p, jos } = this._inPlan(punct);
    const LIPIT = ["radiator", "storage", "builtin", "sink", "toilet", "washerDryer", "television", "desk", "bed", "sofa", "basket", "refrigerator", "stove", "bathtub"];
    const d = (this._MARIMI || {})[fel] || [0.8, 0.8, 0.5];
    let x = p.x, z = p.z, a = unghiVechi ?? 0, best = Infinity;
    for (const w of this._planRp.pereti || []) {
      if (!w.t || !w.d) continue;
      const m = new T.Matrix4().fromArray(w.t), c = new T.Vector3().setFromMatrixPosition(m);
      const ax = new T.Vector3().setFromMatrixColumn(m, 0).normalize(), n = new T.Vector3().setFromMatrixColumn(m, 2).normalize();
      const v = new T.Vector3(p.x - c.x, 0, p.z - c.z), al = v.dot(ax), dist = v.dot(n);
      if (Math.abs(al) > w.d[0] / 2 + 0.2 || Math.abs(dist) >= best) continue;
      best = Math.abs(dist);
      const sg = dist >= 0 ? 1 : -1, nn = n.clone().multiplyScalar(sg);
      if (unghiVechi == null) a = Math.atan2(nn.x, nn.z) * 180 / Math.PI;
      if (LIPIT.includes(fel) && best < 1.0) {
        const q = c.clone().addScaledVector(ax, al).addScaledVector(nn, (w.d[2] || 0.1) / 2 + d[2] / 2 + 0.01);
        x = q.x; z = q.z;
      }
    }
    // pe podea, afară de monitor / plantă puse pe ceva (atunci la înălțimea atinsă)
    const y = ["monitor", "plant"].includes(fel) && p.y - jos > 0.3 ? p.y : jos;
    return `o:${fel}:${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)},${Math.round(((a % 360) + 360) % 360)}`;
  }

  _fereastraAdauga(punct) {
    this._inchideFereastra();
    const FELURI = { radiator: "Calorifer", builtin: "Dulap încorporat în perete", storage: "Dulap / comodă", sink: "Chiuvetă", desk: "Birou",
      monitor: "Monitor", chair: "Scaun", table: "Masă", bed: "Pat", sofa: "Canapea", television: "Televizor", toilet: "WC", bathtub: "Cadă / duș",
      washerDryer: "Mașină de spălat", basket: "Coș de rufe", refrigerator: "Frigider", stove: "Aragaz", plant: "Plantă", golscara: "Gol scară (coborâre la parter)", shower: "Cabină de duș", thermostat: "Termostat", railing: "Balustradă", lamp: "Lampă" };
    const f = document.createElement("div");
    f.className = "ed";
    f.innerHTML = `<b>＋ Ce pun aici?</b><div class="ls">${Object.entries(FELURI).map(([k, t]) => `<div data-k="${k}">• ${this._esc(t)}</div>`).join("")}</div>
      <div class="bt"><button class="nu">Închide</button></div>`;
    this._sc.appendChild(f);
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    f.querySelectorAll("[data-k]").forEach(d => d.onclick = async () => {
      const cor = Object.assign({}, this._planRp.corectii || {});
      let i = 0; while (cor["nou:" + i]) i++;
      cor["nou:" + i] = this._valoareObiectNou(d.dataset.k, punct);
      this._inchideFereastra();
      await this._salveazaCorecturile(cor);
    });
  }

  _fereastraCorectura(obj, punct) {
    let o = obj; while (o && !o.userData.el) o = o.parent;
    const el = o && o.userData.el;
    if (!el) { this._fereastraAdauga(punct); return; }
    if (el.startsWith("nou:")) { this._fereastraNouPus(el); return; }
    const [lista] = el.split(":");
    const cor = (this._planRp && this._planRp.corectii) || {};
    const acum = cor[el];
    const NUME = { pereti: "Perete", usi: "Ușă", ferestre: "Geam", deschideri: "Gol (trecere)", obiecte: "Mobilă",
      geamuri_acoperis: "Geam de acoperiș", dulapuri: "Dulap în perete" };
    const OPT = {
      pereti: [["adauga", "＋ Pune aici un obiect (calorifer, dulap în perete…)"], ["grinda", "E doar o grindă (sus)"], ["velux", "Deasupra, aici, e un geam de acoperiș (Velux)"], ["sters", "Nu e perete — scoate-l"]],
      usi: [["f:geam", "Ușă cu geam"], ["f:inv", "Se deschide în partea cealaltă"], ["f:bal", "Balamaua e pe partea cealaltă"],
        ["fereastra", "E geam (fereastră)"], ["gol", "E gol, fără ușă"], ["sters", "Scoate-o"]],
      ferestre: [["usa", "E ușă"], ["gol", "E gol, fără geam"], ["sters", "Scoate-l"]],
      deschideri: [["usa", "E ușă"], ["fereastra", "E geam"], ["sters", "Scoate-l"]],
      geamuri_acoperis: [["sters", "Nu e acolo — scoate-l"]],
      dulapuri: [["sters", "Nu e acolo — scoate-l"]],
      obiecte: [["muta", "✥ Mută — atinge apoi locul unde e de fapt"], ["sters", "Nu e acolo — scoate-o"], ["intors", "E întors (fața / ușile pe partea cealaltă)"], ...Object.entries({ storage: "dulap / raft", bed: "pat", table: "masă", chair: "scaun", sofa: "canapea",
        television: "televizor", toilet: "WC", sink: "chiuvetă", bathtub: "cadă / duș", washerDryer: "mașină de spălat", refrigerator: "frigider",
        stove: "aragaz", radiator: "calorifer", basket: "coș de rufe", plant: "plantă", desk: "birou", monitor: "monitor" }).map(([k, t]) => ["c:" + k, "E de fapt: " + t])],
    }[lista] || [];
    // corecturile vechi (deschide_invers / balama_invers / ambele_invers) citite ca bife
    const steaguri = typeof acum === "string" && acum.startsWith("u:") ? acum.slice(2).split(",")
      : acum === "deschide_invers" ? ["inv"] : acum === "balama_invers" ? ["bal"] : acum === "ambele_invers" ? ["inv", "bal"] : [];
    let fel = "";
    if ((lista === "obiecte" || lista === "recunoscute")) {
      const i = +el.split(":")[1], c = ((this._planRp.obiecte || [])[i] || {}).c;
      const RO = { storage: "dulap / raft", bed: "pat", table: "masă", chair: "scaun", sofa: "canapea", television: "televizor", toilet: "WC", sink: "chiuvetă",
        bathtub: "cadă", refrigerator: "frigider", stove: "aragaz", oven: "cuptor", washerDryer: "mașină de spălat", dishwasher: "mașină de vase", stairs: "scări", golscara: "gol scară", shower: "cabină de duș", thermostat: "termostat", railing: "balustradă", lamp: "lampă", desk: "birou", builtin: "dulap încorporat",
        fireplace: "șemineu", radiator: "calorifer", basket: "coș de rufe", plant: "plantă", desk: "birou", monitor: "monitor" };
      const pc = typeof cor[el] === "string" ? cor[el].split(";").find(p => p.startsWith("c:")) : null;
      const cc = pc ? pc.slice(2) : c;
      fel = RO[cc] || cc || "";
    }
    this._inchideFereastra();
    const f = document.createElement("div");
    f.className = "ed";
    f.innerHTML = `<b>🛠 ${NUME[lista] || "Element"}${fel ? " (" + this._esc(fel) + ")" : ""}</b>
      <div class="ls">${OPT.map(([k, t]) => {
        // la uși: bifele (cu geam, sens, balama) se pot combina — valoarea „u:geam,inv”
        const pus = k.startsWith("f:") ? steaguri.includes(k.slice(2))
          : (lista === "obiecte" || lista === "recunoscute") && typeof acum === "string" && k !== "sters" ? acum.split(";").includes(k) : acum === k;
        return `<div data-k="${k}" class="${pus ? "on" : ""}">${k.startsWith("f:") ? (pus ? "☑" : "☐") : (pus ? "✔" : "•")} ${this._esc(t)}</div>`;
      }).join("")}
      ${acum ? `<div data-k="">↺ ${String(acum).startsWith("v:") ? "Scoate geamul de acoperiș" : "Cum a fost scanat"}</div>` : ""}</div>
      <div class="bt"><button class="nu">Închide</button></div>`;
    this._sc.appendChild(f);
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    f.querySelectorAll("[data-k]").forEach(d => d.onclick = async () => {
      const nou = Object.assign({}, cor);
      let k = d.dataset.k;
      if (k.startsWith("f:")) {
        const s = new Set(steaguri), x = k.slice(2);
        s.has(x) ? s.delete(x) : s.add(x);
        k = s.size ? "u:" + ["geam", "inv", "bal"].filter(y => s.has(y)).join(",") : "";
      }
      if (k === "adauga") { this._inchideFereastra(); this._fereastraAdauga(punct); return; }
      if ((lista === "obiecte" || lista === "recunoscute") && k && k !== "sters") {
        // părțile mobilei se adună: c:<fel>; m:<x>,<z>; intors
        const parti = new Map(String(acum && acum !== "sters" ? acum : "").split(";").filter(Boolean).map(p => [p === "intors" ? "intors" : p.slice(0, 2), p]));
        if (k === "muta") {
          this._inchideFereastra();
          this._spune("Atinge pe plan locul unde e de fapt.");
          this._asteaptaLoc = async pt => {
            const { p } = this._inPlan(pt);
            parti.set("m:", `m:${Math.round(p.x * 100)},${Math.round(p.z * 100)}`);
            await this._salveazaCorecturile(Object.assign({}, cor, { [el]: [...parti.values()].join(";") }));
          };
          return;
        }
        if (k === "intors") parti.has("intors") ? parti.delete("intors") : parti.set("intors", "intors");
        else parti.set("c:", k);
        k = [...parti.values()].join(";");
      }
      if (k === "velux") {
        // locul atins pe perete: cât de departe de mijlocul peretelui și din ce parte (în coordonatele planului)
        const T = this._T, i = +el.split(":")[1], w = (this._planRp.pereti || [])[i];
        if (!w || !punct || !this._loc) return;
        const p = this._loc.worldToLocal(punct.clone());
        const m = new T.Matrix4().fromArray(w.t), c = new T.Vector3().setFromMatrixPosition(m);
        const ax = new T.Vector3().setFromMatrixColumn(m, 0).normalize(), z = new T.Vector3().setFromMatrixColumn(m, 2).normalize();
        const o = Math.max(-w.d[0] / 2 + 0.4, Math.min(w.d[0] / 2 - 0.4, p.clone().sub(c).dot(ax)));
        k = `v:${Math.round(o * 100)}:${p.clone().sub(c).dot(z) >= 0 ? 1 : -1}`;
      }
      if (k) nou[el] = k; else delete nou[el];
      this._inchideFereastra();
      await this._salveazaCorecturile(nou);
    });
  }

  // obiect pus de mână: scoate, mută, întoarce
  _fereastraNouPus(el) {
    this._inchideFereastra();
    const cor = this._planRp.corectii || {}, v = cor[el] || "", [, fel, nr] = v.split(":"), a = +(nr || "").split(",")[3] || 0;
    const f = document.createElement("div");
    f.className = "ed";
    f.innerHTML = `<b>🛠 Pus de tine (${this._esc(fel || "")})</b><div class="ls">
      <div data-k="muta">✥ Mută — atinge apoi locul nou</div><div data-k="intors">↻ Întoarce-l</div><div data-k="sters">• Scoate-l</div></div>
      <div class="bt"><button class="nu">Închide</button></div>`;
    this._sc.appendChild(f);
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    f.querySelectorAll("[data-k]").forEach(d => d.onclick = async () => {
      const nou = Object.assign({}, cor), k = d.dataset.k;
      this._inchideFereastra();
      if (k === "sters") delete nou[el];
      if (k === "intors") { const p = nr.split(","); p[3] = String((a + 180) % 360); nou[el] = `o:${fel}:${p.join(",")}`; }
      if (k === "muta") {
        this._spune("Atinge pe plan locul nou.");
        this._asteaptaLoc = async pt => { await this._salveazaCorecturile(Object.assign({}, cor, { [el]: this._valoareObiectNou(fel, pt) })); };
        return;
      }
      await this._salveazaCorecturile(nou);
    });
  }

  async _salveazaCorecturile(nou) {
    const m = this._modele.find(x => x.k === this._m);
    if (!m || !m.rp) return;
    const vechi = this._planRp.corectii;
    this._planRp.corectii = nou; this._redesenRp();
    try {
      await this._h.callWS({ type: "plan3d/corectii", etaj: m.id, corectii: nou });
      this._spune("✓ Salvat. Atinge altceva sau apasă din nou butonul ca să termini.");
    } catch (e) {
      this._planRp.corectii = vechi; this._redesenRp();
      this._spune("✗ Nu s-a salvat: " + (e.message || e));
    }
  }

  _inchideFereastra() { const f = this._root.querySelector(".ed"); if (f) f.remove(); }

  _fereastraNoua(poz) {
    this._inchideFereastra();
    const f = document.createElement("div");
    f.className = "ed";
    f.innerHTML = `<b>Ce e aici?</b><input class="cauta" placeholder="Caută: living, temperatură, lampă…"><div class="ls"></div>
      <input class="nume" placeholder="Nume afișat (opțional)"><div class="bt"><button class="nu">Renunță</button><button class="da" disabled>Pune</button></div>`;
    this._sc.appendChild(f);
    const cauta = f.querySelector(".cauta"), ls = f.querySelector(".ls"), da = f.querySelector(".da");
    let ales = null;
    const toate = Object.values(this._h.states).filter(s => P3_DOMENII.includes(s.entity_id.split(".")[0]))
      .map(s => ({ e: s.entity_id, n: s.attributes.friendly_name || s.entity_id }));
    const fara = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const arata = () => {
      const cuv = fara(cauta.value).split(/\s+/).filter(Boolean);
      const r = toate.filter(x => { const t = fara(x.n + " " + x.e); return cuv.every(c => t.includes(c)); }).slice(0, 60);
      ls.innerHTML = r.map(x => `<div data-e="${this._esc(x.e)}" class="${x.e === ales ? "sel" : ""}"><ha-icon icon="${P3_ICON[x.e.split(".")[0]] || "mdi:circle"}" style="--mdc-icon-size:18px"></ha-icon>${this._esc(x.n)}<small>${this._esc(x.e)}</small></div>`).join("") || `<span class="nota">Nimic găsit.</span>`;
      ls.querySelectorAll("[data-e]").forEach(d => d.onclick = () => { ales = d.dataset.e; da.disabled = false; arata(); });
    };
    cauta.oninput = arata; arata(); setTimeout(() => cauta.focus(), 30);
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    da.onclick = () => {
      const o = { e: ales, m: this._m, p: poz }; const n = f.querySelector(".nume").value.trim(); if (n) o.n = n;
      this._puncte.push(o); this._inchideFereastra(); this._facPunctele();
    };
  }

  _fereastraPunct(i) {
    this._inchideFereastra();
    const p = this._puncte[i], st = this._stare(p.e);
    const f = document.createElement("div");
    f.className = "ed";
    f.innerHTML = `<b>${this._esc(st ? st.attributes.friendly_name || p.e : p.e)}</b><span class="nota">${this._esc(p.e)}</span>
      <input class="nume" placeholder="Nume afișat (opțional)" value="${this._esc(p.n || "")}">
      <div class="bt"><button class="rosu sc1">🗑 Scoate</button><button class="nu">Închide</button><button class="da">Păstrează</button></div>`;
    this._sc.appendChild(f);
    f.querySelector(".nu").onclick = () => this._inchideFereastra();
    f.querySelector(".sc1").onclick = () => { this._puncte.splice(i, 1); this._inchideFereastra(); this._facPunctele(); };
    f.querySelector(".da").onclick = () => { const n = f.querySelector(".nume").value.trim(); if (n) p.n = n; else delete p.n; this._inchideFereastra(); this._facPunctele(); };
  }

  _gasesteCardul(n) {
    if (!n || typeof n !== "object") return null;
    if (Array.isArray(n)) { for (const x of n) { const r = this._gasesteCardul(x); if (r) return r; } return null; }
    if (n.type === "custom:plan3d-card" && (n.id || "") === (this._c.id || "")) return n;
    for (const k of Object.keys(n)) { const v = n[k]; if (v && typeof v === "object") { const r = this._gasesteCardul(v); if (r) return r; } }
    return null;
  }

  async _salveaza() {
    const sv = this._root.querySelector(".b-sv");
    sv.disabled = true; sv.textContent = "Se salvează…";
    try {
      const seg = location.pathname.split("/").filter(Boolean)[0];
      const url_path = (!seg || seg === "lovelace") ? null : seg;
      const cfg = await this._h.callWS({ type: "lovelace/config", url_path });
      const card = this._gasesteCardul(cfg);
      if (!card) throw new Error("nu găsesc cardul în tablou" + (this._c.id ? " (id: " + this._c.id + ")" : ""));
      card.puncte = this._puncte;
      await this._h.callWS({ type: "lovelace/config/save", url_path, config: cfg });
      this._c = Object.assign({}, this._c, { puncte: JSON.parse(JSON.stringify(this._puncte)) });
      this._comutaEditarea(false);
      sv.textContent = "💾 Salvează";
    } catch (e) {
      sv.textContent = "✗ " + (e.message || e.code || e);
    } finally { sv.disabled = false; }
  }
}
customElements.define("plan3d-card", Plan3dCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "plan3d-card", name: "Plan 3D", description: "Planul 3D al casei (scanare LiDAR) cu lumini și senzori pe el" });
