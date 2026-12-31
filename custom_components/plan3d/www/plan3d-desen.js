// plan3d-desen.js: desenează un plan RoomPlan (formatul v1 din integrarea plan3d) ca o machetă:
// pereți groși cu goluri pentru uși / ferestre, tăiați la înălțimea aleasă (capac închis la culoare), podea de parchet,
// mobilă modelată pe categorii (pat, canapea, scaun, masă, dulap, WC, chiuvetă, cadă, TV, frigider, aragaz, mașină de spălat, scări).
// deseneazaPlan(T, plan, { taie: înălțimea tăieturii în m de la podea, sau null }) → { grup, continut, podea }
//   grup: rădăcina (rotită ca pereții să stea drept pe ecran, centrată); continut: coordonatele planului (cele salvate la puncte).

const C = {
  perete: "#f4f2ee", capac: "#3f444c", capacIntreg: "#d8d4cc", podea: "#c9a77c", podeaMargine: "#8d7a64",
  usa: "#a27a55", toc: "#ffffff", sticla: "#9fd6f5", lemn: "#b98a5e", lemnDeschis: "#d9b98f", alb: "#fbfbf9",
  textil: "#7d8fb3", patura: "#a9b9d6", perna: "#ffffff", canapea: "#8a96a8", ceramica: "#ffffff", inox: "#c9ced4",
  negru: "#1d1f23", ecran: "#2b3a55", dulap: "#e9e4dc", maner: "#9a9ea6", gri: "#b9b9b9",
};

export function deseneazaPlan(T, plan, opt = {}) {
  plan = aplicaCorectiile(plan);
  if (opt.regleaza !== false) plan = regleazaPlanul(plan);
  const mats = {};
  const M = (cul, extra = {}) => {
    const k = cul + JSON.stringify(extra);
    return mats[k] || (mats[k] = new T.MeshStandardMaterial(Object.assign({ color: cul, roughness: 0.8, metalness: 0 }, extra)));
  };
  const grup = new T.Group(), continut = new T.Group();
  grup.add(continut);
  const mat4 = t => { const m = new T.Matrix4(); if (Array.isArray(t) && t.length === 16) m.fromArray(t); return m; };
  const umbre = o => { o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = true; } }); return o; };

  // --- podeaua: înălțimea ei e baza tuturor celorlalte ---
  const pod = (plan.podele || []).filter(p => p.pc && p.pc.length >= 3);
  const yPodea = pod.length ? Math.min(...pod.map(p => Math.min(...p.pc.map(v => v[1]))))
    : Math.min(0, ...(plan.pereti || []).map(w => mat4(w.t).elements[13] - (w.d ? w.d[1] / 2 : 0)));
  const taieY = opt.taie == null ? Infinity : yPodea + opt.taie;

  const parchet = texturaParchet(T);
  // golul scării spre parter: tăiat din podea, ca treptele să se vadă prin el (scara plată de la Apple sau gaura găsită)
  const golMasurat = (plan.obiecte || []).filter(o => o.c === "golscara" && o.t);
  const langaGol = o => golMasurat.some(g => Math.hypot(g.t[12] - o.t[12], g.t[14] - o.t[14]) < 2);
  const goluriPodea = (plan.obiecte || []).filter(o => o.t && o.d && (o.c === "golscara" || (o.c === "stairs" && !o.felAles && o.d[1] < 0.25 && !langaGol(o))))
    .map(o => {
      const t = o.t, hw = Math.max(o.d[0], 0.8) / 2, hl = Math.max(o.d[2], 0.8) / 2;
      const ux = [t[0], t[2]], uz = [t[8], t[10]], nx = Math.hypot(...ux) || 1, nz = Math.hypot(...uz) || 1;
      const c = (a, b) => new T.Vector2(t[12] + (ux[0] / nx) * a + (uz[0] / nz) * b, -(t[14] + (ux[1] / nx) * a + (uz[1] / nz) * b));
      return { c: [t[12], -t[14]], pts: [c(-hw, -hl), c(hw, -hl), c(hw, hl), c(-hw, hl)] };
    });
  const inPoligon = (pt, poli) => {
    let in_ = false;
    for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
      const [xi, yi] = poli[i], [xj, yj] = poli[j];
      if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) in_ = !in_;
    }
    return in_;
  };
  for (const p of pod) {
    const sh = new T.Shape(p.pc.map(v => new T.Vector2(v[0], -v[2])));
    const poli = p.pc.map(v => [v[0], -v[2]]);
    for (const g of goluriPodea) if (inPoligon(g.c, poli)) sh.holes.push(new T.Shape(g.pts));
    const geo = new T.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false });
    const me = new T.Mesh(geo, [M("#ffffff", { map: parchet, roughness: 0.6 }), M(C.podeaMargine)]);
    me.rotation.x = -Math.PI / 2;
    me.position.y = yPodea - 0.12;
    me.receiveShadow = true;
    continut.add(me);
  }

  // --- pereții, cu golurile ușilor, ferestrelor și deschiderilor ---
  const goluri = [
    ...(plan.usi || []).map(x => ({ ...x, fel: "usa" })),
    ...(plan.ferestre || []).map(x => ({ ...x, fel: "fereastra" })),
    ...(plan.deschideri || []).map(x => ({ ...x, fel: "gol" })),
  ].map(g => ({ ...g, m: mat4(g.t) }));
  const folosite = new Set();
  // cât loc liber e de la ușă, pe direcția dir, până la primul perete (alt perete decât al ușii); Infinity = afară
  const liber = (c, dir) => {
    let best = Infinity;
    for (const w of pereti) {
      const wc = new T.Vector3().setFromMatrixPosition(w.m), ax = new T.Vector3().setFromMatrixColumn(w.m, 0).normalize();
      const n = new T.Vector3(-ax.z, 0, ax.x), den = dir.x * n.x + dir.z * n.z;
      if (Math.abs(den) < 1e-3) continue;
      const t = ((wc.x - c.x) * n.x + (wc.z - c.z) * n.z) / den;
      if (t < 0.2 || t >= best) continue;
      const hx = c.x + dir.x * t - wc.x, hz = c.z + dir.z * t - wc.z;
      if (Math.abs(hx * ax.x + hz * ax.z) <= w.d[0] / 2 + 0.05) best = t;
    }
    return best;
  };
  // ușile de cameră se deschid spre cameră = partea cu mai mult loc (holul e îngust); ușa spre afară (balcon) = spre interior
  const parteaUsii = u => {
    if (!u.m) return { S: 1, afara: false };
    const c = new T.Vector3().setFromMatrixPosition(u.m), z = new T.Vector3().setFromMatrixColumn(u.m, 2).setY(0).normalize();
    const plus = liber(c, z), minus = liber(c, z.clone().negate());
    if (!isFinite(plus) && !isFinite(minus)) return { S: 1, afara: false };
    if (!isFinite(plus) || plus > 8) return { S: -1, afara: true };
    if (!isFinite(minus) || minus > 8) return { S: 1, afara: true };
    // holul: ușa se deschide mereu spre camera de cealaltă parte (camera = cel mai apropiat centru, la 0,7 m de ușă)
    const camLa = v => {
      let best = null, bd = Infinity;
      for (const k of plan.camere || []) {
        if (!Array.isArray(k.c)) continue;
        const d = Math.hypot(k.c[0] - v.x, k.c[2] - v.z);
        if (d < bd) { bd = d; best = k; }
      }
      return best;
    };
    const eHol = k => !!k && /hol|coridor|hall|antreu|culoar/i.test(k.nume || "");
    const kp = camLa(c.clone().addScaledVector(z, 0.7)), km = camLa(c.clone().addScaledVector(z, -0.7));
    if (kp !== km && eHol(kp) !== eHol(km)) return { S: eHol(kp) ? -1 : 1, afara: false };
    // ambele părți „văd” aceeași cameră (holul lung are centrul departe): ușa se deschide spre centrul ei
    if (kp && kp === km && !eHol(kp)) {
      const dp = Math.hypot(kp.c[0] - (c.x + z.x * 0.7), kp.c[2] - (c.z + z.z * 0.7)), dm = Math.hypot(kp.c[0] - (c.x - z.x * 0.7), kp.c[2] - (c.z - z.z * 0.7));
      return { S: dp <= dm ? 1 : -1, afara: false };
    }
    return { S: plus >= minus ? 1 : -1, afara: false };
  };
  const spreCamera = u => parteaUsii(u).S;
  const pereti = (plan.pereti || []).map(w => ({ ...w, m: mat4(w.t) }));
  const eticheta = (me, el) => { if (el) me.traverse(x => { x.userData.el = el; }); return me; };
  for (const w of pereti) {
    const L = w.d[0], H = w.d[1], gros = Math.max(w.d[2] || 0, 0.12);
    const inv = w.m.clone().invert();
    const ax = new T.Vector3().setFromMatrixColumn(w.m, 0).normalize();
    const pe = [];
    goluri.forEach((g, i) => {
      const gx = new T.Vector3().setFromMatrixColumn(g.m, 0).normalize();
      if (Math.abs(gx.dot(ax)) < 0.95) return;
      const c = new T.Vector3().setFromMatrixPosition(g.m).applyMatrix4(inv);
      if (Math.abs(c.z) > gros / 2 + 0.2 || Math.abs(c.x) > L / 2 + 0.05) return;
      const a = Math.max(-L / 2, c.x - g.d[0] / 2), b = Math.min(L / 2, c.x + g.d[0] / 2);
      if (b - a < 0.05) return;
      pe.push({ a, b, jos: Math.max(-H / 2, c.y - g.d[1] / 2), sus: Math.min(H / 2, c.y + g.d[1] / 2), g, cx: c.x, cy: c.y });
      folosite.add(i);
    });
    pe.sort((p, q) => p.a - q.a);
    const yc = w.m.elements[13];
    const susTaiat = Math.min(H / 2, taieY - yc);
    // grindă: golul pornește de la podea și ia aproape tot peretele (RoomPlan pune un „perete” sub grindă) → rămâne doar partea de sus
    const grinda = w.fel === "grinda" || pe.some(o => o.g.fel === "gol" && o.jos < -H / 2 + 0.12 && o.b - o.a >= 0.55 * L);
    if (grinda) {
      const sus = w.fel === "grinda" ? Math.min(H / 2 - 0.25, H / 2) : Math.min(...pe.filter(o => o.g.fel === "gol").map(o => o.sus));
      if (sus < susTaiat) {
        const me = new T.Mesh(new T.BoxGeometry(L, H / 2 - sus, Math.max(gros, 0.18)), M("#e6dccd", { roughness: 0.85 }));
        me.matrixAutoUpdate = false;
        me.matrix.copy(w.m).multiply(new T.Matrix4().makeTranslation(0, (sus + H / 2) / 2, 0));
        continut.add(eticheta(umbre(me), w.el));
      }
      continue;
    }
    const bucata = (x0, x1, y0, y1) => {
      y1 = Math.min(y1, susTaiat);
      if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return;
      const taiat = y1 < H / 2 - 0.01;
      const cap = M(taiat ? C.capac : C.capacIntreg), side = M(C.perete, { roughness: 0.9 });
      const me = new T.Mesh(new T.BoxGeometry(x1 - x0, y1 - y0, gros), [side, side, cap, side, side, side]);
      me.matrixAutoUpdate = false;
      me.matrix.copy(w.m).multiply(new T.Matrix4().makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, 0));
      continut.add(eticheta(umbre(me), w.el));
    };
    // peretele cu forma lui reală (mansardă: marginea de sus înclinată), cu golurile ușilor / ferestrelor tăiate în el
    const contur = Array.isArray(w.pc) && w.pc.length >= 3 ? taieSus(w.pc, susTaiat) : null;
    if (contur && contur.length >= 3) {
      const sh = new T.Shape(contur.map(p => new T.Vector2(p[0], p[1])));
      for (const o of pe) {
        const y1 = Math.min(o.sus, susTaiat - 0.005);
        if (y1 - o.jos < 0.02) continue;
        sh.holes.push(new T.Shape([new T.Vector2(o.a, o.jos), new T.Vector2(o.b, o.jos), new T.Vector2(o.b, y1), new T.Vector2(o.a, y1)]));
      }
      const geo = new T.ExtrudeGeometry(sh, { depth: gros, bevelEnabled: false });
      geo.translate(0, 0, -gros / 2);
      const me = new T.Mesh(geo, [M(C.perete, { roughness: 0.9 }), M(C.capac)]);
      me.matrixAutoUpdate = false; me.matrix.copy(w.m);
      continut.add(eticheta(umbre(me), w.el));
    }
    let x = -L / 2;
    for (const o of pe) {
      if (!contur) {
        if (o.a > x) bucata(x, o.a, -H / 2, H / 2);
        bucata(Math.max(o.a, x), o.b, -H / 2, o.jos);
        bucata(Math.max(o.a, x), o.b, o.sus, H / 2);
      }
      x = Math.max(x, o.b);
      // ușa / fereastra în golul ei, în cadrul peretelui
      const loc = new T.Matrix4().copy(w.m).multiply(new T.Matrix4().makeTranslation((o.a + o.b) / 2, 0, 0));
      const n0 = continut.children.length;
      if (o.g.fel === "fereastra") fereastra(T, continut, M, loc, o.b - o.a, o.jos, Math.min(o.sus, susTaiat), gros);
      if (o.g.fel === "usa") {
        // ușa față de perete: axele ei pot fi întoarse față de ale peretelui
        const semnZ = new T.Vector3().setFromMatrixColumn(o.g.m, 2).dot(new T.Vector3().setFromMatrixColumn(w.m, 2)) < 0 ? -1 : 1;
        const semnX = new T.Vector3().setFromMatrixColumn(o.g.m, 0).dot(new T.Vector3().setFromMatrixColumn(w.m, 0)) < 0 ? -1 : 1;
        // văzută de LiDAR (foaia deschisă) bate regulile; corectura din card (inv / bal) o întoarce oricum
        const S = (o.g.sens ? o.g.sens : spreCamera(o.g)) * semnZ * (o.g.inv ? -1 : 1);
        const bal = (o.g.balama ? o.g.balama * semnX > 0 : false) !== !!o.g.bal;
        usa(T, continut, M, loc, o.b - o.a, o.jos, Math.min(o.sus, susTaiat), gros, o.g.deschisa, S, bal, o.g.geam ?? parteaUsii(o.g).afara, o.g.foaie);
      }
      continut.children.slice(n0).forEach(ch => eticheta(ch, o.g.el));
    }
    if (x < L / 2 && !contur) bucata(x, L / 2, -H / 2, H / 2);
  }

  // --- mobila ---
  const planeP = pereti.map(w => {
    const n = new T.Vector3().setFromMatrixColumn(w.m, 2).normalize();
    const p = new T.Vector3().setFromMatrixPosition(w.m);
    const ax = new T.Vector3().setFromMatrixColumn(w.m, 0).normalize();
    return { n, p, ax, L: w.d[0] };
  });
  const laPerete = v => {
    let best = Infinity;
    for (const w of planeP) {
      const d = v.clone().sub(w.p);
      if (Math.abs(d.dot(w.ax)) > w.L / 2 + 0.3) continue;
      best = Math.min(best, Math.abs(d.dot(w.n)));
    }
    return best;
  };
  // biroul: Apple îl dă drept „dulap” jos; dulap de 60–90 cm, lat, cu scaun lângă → birou.
  // scaunul băgat în masă / birou: scos în fața ei, cât să stea lipit de margine
  let obiecte = (plan.obiecte || []).map(o => ({ ...o, t: o.t && o.t.slice() }));
  // scara văzută de Apple doar ca o placă plată la nivelul podelei = capătul de sus al scării (golul spre parter);
  // desenată ca gol în podea cu balustradă, la locul și pe direcția măsurate de Apple
  // golul măsurat din LiDAR are mărimea reală: placa Apple de lângă el e doar prima treaptă → se scoate
  obiecte = obiecte.filter(o => !(o.c === "stairs" && !o.felAles && o.d && o.d[1] < 0.25 && o.t &&
    obiecte.some(g => g.c === "golscara" && g.t && Math.hypot(g.t[12] - o.t[12], g.t[14] - o.t[14]) < 2)));
  for (const o of obiecte) if (o.c === "stairs" && !o.felAles && o.d && o.d[1] < 0.25) {
    // placa avea 1 cm grosime cu centrul la podea; golul are 0,9 m (balustrada) cu baza la podea
    if (o.t) o.t[13] += 0.45 - o.d[1] / 2;
    o.c = "golscara"; o.d = [Math.max(o.d[0], 0.8), 0.9, Math.max(o.d[2], 0.8)];
    // Apple dă uneori scara „cu capul în jos” (axa verticală spre podea): treptele care coboară ieșeau în sus.
    // Întoarsă 180° în jurul axei ei X: verticala în sus, direcția de coborâre păstrată pe aceeași linie.
    if (o.t && o.t[5] < 0) for (const i of [4, 5, 6, 8, 9, 10]) o.t[i] = -o.t[i];
  }
  // „masa” îngustă (≤ 0,7 m) de lângă golul scării = balustrada scării văzută de Apple ca masă (hol etaj, 31.12)
  for (const o of obiecte) if (o.c === "table" && !o.felAles && o.d && o.d[2] <= 0.7 && o.t &&
      obiecte.some(s => s.c === "golscara" && s.t && Math.hypot(s.t[12] - o.t[12], s.t[14] - o.t[14]) < 2.2)) {
    o.c = "railing"; o.d = [o.d[0], 0.95, 0.05];
  }
  // ce a recunoscut telefonul din imagine (Apple Vision): îmbină cu ce a dat RoomPlan
  {
    const dist = (a, b) => Math.hypot(a.t[12] - b.t[12], a.t[14] - b.t[14]);
    const rp = obiecte.filter(o => !o.ai && !o.nou && o.t);
    const scoase = new Set();
    for (const a of obiecte.filter(o => o.ai && o.t)) {
      if (a.felAles) continue;
      if (a.c === "desk") {
        // biroul recunoscut peste un „dulap” jos al lui RoomPlan: dulapul devine birou
        const s = rp.find(o => o.c === "storage" && o.d[1] > 0.55 && o.d[1] < 0.95 && dist(o, a) < Math.max(o.d[0], o.d[2]) / 2 + 0.6);
        const tabel = rp.find(o => ["table", "desk"].includes(o.c) && dist(o, a) < Math.max(o.d[0], o.d[2]) / 2 + 0.5);
        if (s && !s.felAles) { s.c = "desk"; s.felAles = true; }
        if (s || tabel) scoase.add(a);
      }
      if (a.c === "builtin" && rp.some(o => o.c === "storage" && o.d[1] > 1.4 && dist(o, a) < Math.max(o.d[0], o.d[2]) / 2 + 0.6)) scoase.add(a);
      if (a.c === "stairs" && obiecte.some(o => o.c === "golscara" && dist(o, a) < 2)) scoase.add(a);
      if (a.c === "plant" && rp.some(o => dist(o, a) < 0.3)) scoase.add(a);
      // YOLO: ce are deja RoomPlan (măsurat mai bine) rămâne al lui; masa peste un „dulap” jos îl face birou
      const acelasi = { chair: ["chair"], sofa: ["sofa"], bed: ["bed"], toilet: ["toilet"], sink: ["sink"], refrigerator: ["refrigerator"],
        oven: ["oven", "stove"], table: ["table", "desk", "storage"], laptop: [], keyboard: [] }[a.c];
      if (a.det && acelasi) {
        const lang = rp.find(o => acelasi.includes(o.c) && dist(o, a) < Math.max(o.d[0], o.d[2]) / 2 + 0.6);
        if (a.c === "table" && lang && lang.c === "storage" && lang.d[1] > 0.55 && lang.d[1] < 0.95 && !lang.felAles) { lang.c = "desk"; lang.felAles = true; }
        if (lang || a.c === "keyboard") scoase.add(a);
      if (a.det && a.c === "table") scoase.add(a);  // masa YOLO doar transformă dulapul jos în birou, nu se desenează
      }
      // laptopul / monitorul stau pe masa de sub ele
      if (a.c === "laptop") a.c = "monitor";
      if (a.c === "monitor") {
        // pe biroul / masa de sub el
        const sub = obiecte.find(o => !o.ai && ["desk", "table", "storage"].includes(o.c) && o.t && (() => {
          const q = new T.Vector3(a.t[12], a.t[13], a.t[14]).applyMatrix4(mat4(o.t).invert());
          return Math.abs(q.x) < o.d[0] / 2 + 0.1 && Math.abs(q.z) < o.d[2] / 2 + 0.1;
        })());
        if (sub) a.t[13] = sub.t[13] + sub.d[1] / 2 + a.d[1] / 2;
        else {
          // fără nimic sub el: lângă perete = ecran prins pe perete (televizor, fără picior); altfel ar pluti → nu se desenează
          const p = new T.Vector3(a.t[12], a.t[13], a.t[14]);
          // doar ce a măsurat detectorul YOLO lângă perete poate fi ecran pe perete; restul ar pluti → nu se desenează
          if (a.det && laPerete(p) < 0.35 && !obiecte.some(o => o !== a && o.c === "television" && o.t && dist(o, a) < 0.8)) a.c = "television";
          else scoase.add(a);
        }
      }
      // aceeași lampă / același monitor văzut de două ori puțin mutat = unul (rămâne cel văzut de mai multe ori)
      const razaDubla = { monitor: 0.35, lamp: 1.2, plant: 0.6, thermostat: 0.5 }[a.c];
      if (razaDubla && obiecte.some(o => o !== a && o.ai && o.c === a.c && !scoase.has(o) && o.t && dist(o, a) < razaDubla && ((o.n || 0) > (a.n || 0) || ((o.n || 0) === (a.n || 0) && obiecte.indexOf(o) < obiecte.indexOf(a))))) scoase.add(a);
    }
    obiecte = obiecte.filter(o => !scoase.has(o));
  }
  const centru = o => new T.Vector3(o.t[12], o.t[13], o.t[14]);
  const scaune = obiecte.filter(o => o.c === "chair" && o.t);
  for (const o of obiecte) {
    if (o.felAles || o.c !== "storage" || !o.t || (o.a || []).includes("shelf")) continue;
    const [w, h, l] = o.d;
    if (h < 0.6 || h > 0.9 || Math.max(w, l) < 0.9) continue;
    // cu televizorul pus pe el rămâne dulap (comoda televizorului)
    const inv = mat4(o.t).invert();
    const subTv = obiecte.some(tv => tv.c === "television" && tv.t && (() => {
      const q = centru(tv).applyMatrix4(inv);
      return Math.abs(q.x) < w / 2 + 0.1 && Math.abs(q.z) < l / 2 + 0.3 && q.y > h / 2 - 0.1;
    })());
    if (subTv) {
      const tv = obiecte.find(t => t.c === "television" && t.t && (() => { const q = centru(t).applyMatrix4(inv); return Math.abs(q.x) < w / 2 + 0.1 && Math.abs(q.z) < l / 2 + 0.3 && q.y > h / 2 - 0.1; })());
      const tx = centru(tv).applyMatrix4(inv).x, tw = tv.d[0] + 0.2;
      const st = Math.max(-w / 2, tx - tw / 2), dr = Math.min(w / 2, tx + tw / 2);
      // partea liberă cea mai mare, cu un scaun în fața ei
      const [a, b] = (st + w / 2) > (w / 2 - dr) ? [-w / 2, st] : [dr, w / 2];
      if (b - a < 0.7) continue;
      const mx = (a + b) / 2;
      const m0 = mat4(o.t), cDesk = new T.Vector3(mx, 0, 0).applyMatrix4(m0);
      if (!scaune.some(sc => centru(sc).setY(0).distanceTo(cDesk.clone().setY(0)) < (b - a) / 2 + 0.8)) continue;
      const cDul = new T.Vector3((st + dr) / 2, 0, 0).applyMatrix4(m0);
      const birou = { ...o, c: "desk", t: o.t.slice(), d: [b - a, h, l], el: undefined };
      birou.t[12] = cDesk.x; birou.t[14] = cDesk.z;
      o.t[12] = cDul.x; o.t[14] = cDul.z; o.d = [dr - st, h, l];
      obiecte.push(birou);
      continue;
    }
    if (scaune.some(sc => centru(sc).setY(0).distanceTo(centru(o).setY(0)) < Math.max(w, l) / 2 + 0.7)) o.c = "desk";
  }
  for (const sc of scaune) {
    for (const tb of obiecte) {
      if (!tb.t || !["table", "desk", "storage"].includes(tb.c)) continue;
      const m = mat4(tb.t), inv = m.clone().invert(), q = centru(sc).applyMatrix4(inv);
      const [w, , l] = tb.d;
      if (Math.abs(q.x) > w / 2 || Math.abs(q.z) > l / 2) continue;
      // fața mesei = partea mai departe de perete; scaunul acolo, pe jumătate sub blat
      const pz = new T.Vector3(0, 0, l / 2).applyMatrix4(m), nz = new T.Vector3(0, 0, -l / 2).applyMatrix4(m);
      const fata = laPerete(nz) <= laPerete(pz) ? 1 : -1;
      const nou = new T.Vector3(q.x, q.y, fata * (l / 2 + Math.min(sc.d[0], sc.d[2]) / 2 + 0.05)).applyMatrix4(m);
      sc.t[12] = nou.x; sc.t[14] = nou.z;
      break;
    }
  }
  for (const o of obiecte) {
    const m = mat4(o.t), d = o.d;
    // spatele obiectului = capătul (pe z) mai aproape de un perete
    const fata = (() => {
      const pz = new T.Vector3(0, 0, d[2] / 2).applyMatrix4(m), nz = new T.Vector3(0, 0, -d[2] / 2).applyMatrix4(m);
      return laPerete(nz) <= laPerete(pz) ? 1 : -1;
    })();
    if (m.elements[13] - d[1] / 2 > taieY - 0.05) continue; // tot deasupra tăieturii
    const g = mobila(T, M, o.c, d, o.intors ? -fata : fata, o.a || [], o);
    g.matrixAutoUpdate = false; g.matrix.copy(m);
    continut.add(eticheta(umbre(g), o.el));
  }

  // --- găsite de LiDAR în aplicație: geamuri de acoperiș (pe suprafața înclinată) și uși de dulap încastrat ---
  const veluxuri = [...(plan.geamuri_acoperis || [])];
  for (const w of pereti) {
    if (!w.velux) continue;
    // geam de acoperiș pus din card deasupra peretelui: înclinat 45°, spre camera din partea atinsă
    const ax = new T.Vector3().setFromMatrixColumn(w.m, 0).normalize(), z = new T.Vector3().setFromMatrixColumn(w.m, 2).normalize().multiplyScalar(w.velux.s);
    const n = z.clone().multiplyScalar(Math.SQRT1_2).add(new T.Vector3(0, -Math.SQRT1_2, 0)).normalize();
    const u = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), n).normalize(), v = new T.Vector3().crossVectors(n, u);
    const sus = new T.Vector3().setFromMatrixPosition(w.m).addScaledVector(ax, w.velux.o).add(new T.Vector3(0, w.d[1] / 2, 0));
    const c = sus.addScaledVector(v, 0.65).addScaledVector(n, -0.05);
    const t = new T.Matrix4().makeBasis(u, v, n).setPosition(c);
    veluxuri.push({ t: t.toArray(), d: [0.78, 1.18, 0.05], el: w.el });
  }
  // geamul „în picioare” găsit de LiDAR e bun doar dacă stă pe un perete (oglindă, ușă de sticlă de dulap, geam văzut afară = nu)
  const peUnPerete = mm => {
    const p = new T.Vector3().setFromMatrixPosition(mm), n = new T.Vector3().setFromMatrixColumn(mm, 2).normalize();
    if (Math.abs(n.y) > 0.35) return true;
    return planeP.some(w => Math.abs(w.n.dot(n)) > 0.9 && Math.abs(p.clone().sub(w.p).dot(w.n)) < 0.3 && Math.abs(p.clone().sub(w.p).dot(w.ax)) < w.L / 2);
  };
  for (const o of veluxuri) {
    if (!Array.isArray(o.t) || o.t.length !== 16) continue;
    if (!o.el?.startsWith?.("pereti") && !peUnPerete(mat4(o.t))) continue;
    const g = new T.Group(); g.matrixAutoUpdate = false; g.matrix.copy(mat4(o.t));
    const [w, h] = o.d, f = 0.06;
    piesa(T, g, new T.BoxGeometry(w - 2 * f, h - 2 * f, 0.02), M(C.sticla, { transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.1, side: T.DoubleSide }), 0, 0, 0);
    const rama = M("#4a4f57", { roughness: 0.5 });
    piesa(T, g, new T.BoxGeometry(w, f, 0.07), rama, 0, h / 2 - f / 2, 0);
    piesa(T, g, new T.BoxGeometry(w, f, 0.07), rama, 0, -h / 2 + f / 2, 0);
    piesa(T, g, new T.BoxGeometry(f, h, 0.07), rama, -w / 2 + f / 2, 0, 0);
    piesa(T, g, new T.BoxGeometry(f, h, 0.07), rama, w / 2 - f / 2, 0, 0);
    continut.add(eticheta(g, o.el));
  }
  for (const o of plan.dulapuri || []) {
    if (!Array.isArray(o.t) || o.t.length !== 16) continue;
    const m = mat4(o.t), y0 = m.elements[13] - o.d[1] / 2;
    const h = Math.max(0.2, Math.min(o.d[1], taieY - y0));
    const loc = m.clone().multiply(new T.Matrix4().makeTranslation(0, (h - o.d[1]) / 2, 0.02));
    const g = mobila(T, M, "storage", [o.d[0], h, 0.04], 1);
    g.matrixAutoUpdate = false; g.matrix.copy(loc);
    continut.add(eticheta(umbre(g), o.el));
  }

  // --- așezarea pe ecran: pereții drepți, planul în centru ---
  let ung = 0;
  if (pereti.length) {
    const lung = pereti.map(w => { const a = new T.Vector3().setFromMatrixColumn(w.m, 0); return { u: Math.atan2(a.z, a.x), L: w.d[0] }; });
    // unghiul cu cei mai mulți metri de perete, modulo 90°
    let bestS = -1;
    for (let i = 0; i < 90; i++) {
      const u = i * Math.PI / 180;
      const s = lung.reduce((acc, x) => acc + x.L * Math.pow(Math.cos(2 * (x.u - u)) * 0.5 + 0.5, 8), 0);
      if (s > bestS) { bestS = s; ung = u; }
    }
  }
  continut.rotation.y = ung;
  continut.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(continut, true);
  const c = box.getCenter(new T.Vector3());
  continut.position.set(-c.x, -yPodea, -c.z);
  // ruleta: lungimea fiecărui perete (și lățimea ușilor / ferestrelor), măsurată de LiDAR, scrisă deasupra lui
  if (opt.cote) {
    const eticheta = (text, mic) => {
      const cv = document.createElement("canvas"), cx = cv.getContext("2d"), px = mic ? 34 : 44;
      cx.font = `600 ${px}px -apple-system, system-ui, sans-serif`;
      const lw = Math.ceil(cx.measureText(text).width) + 28;
      cv.width = lw; cv.height = px + 22;
      cx.font = `600 ${px}px -apple-system, system-ui, sans-serif`;
      cx.fillStyle = mic ? "rgba(83,74,183,.92)" : "rgba(28,28,30,.88)";
      const r = cv.height / 2;
      cx.beginPath(); cx.roundRect(0, 0, lw, cv.height, r); cx.fill();
      cx.fillStyle = "#fff"; cx.textBaseline = "middle"; cx.textAlign = "center";
      cx.fillText(text, lw / 2, cv.height / 2 + 1);
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
      const inalt = mic ? 0.22 : 0.3;
      const pl = new T.Mesh(new T.PlaneGeometry(inalt * lw / cv.height, inalt),
        new T.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
      pl.renderOrder = 10;
      return pl;
    };
    // plăcuța culcată, de-a lungul peretelui (se citește de sus și din colț)
    const aseaza = (pl, t, y) => {
      pl.position.set(t[12], y, t[14]);
      let a = Math.atan2(-t[2], t[0]);
      if (Math.cos(a) < -0.01) a += Math.PI;
      pl.rotation.set(-Math.PI / 2, 0, a, "YXZ");
      pl.rotation.order = "YXZ"; pl.rotation.y = a; pl.rotation.x = -Math.PI / 2; pl.rotation.z = 0;
    };
    const m = v => v.toFixed(2).replace(".", ",") + " m";
    for (const w of plan.pereti || []) {
      if (!w.t || !w.d || w.fel === "grinda" || w.d[0] < 0.3) continue;
      const sus = Math.min(w.t[13] + w.d[1] / 2, taieY) + 0.12;
      const sp = eticheta(m(w.d[0]), false); aseaza(sp, w.t, sus); continut.add(sp);
    }
    // dimensiunea fiecărei camere: distanța dintre pereții opuși, măsurată din centrul ei (pereții lungi,
    // comuni mai multor camere, au pe cotă lungimea lor întreagă, nu a camerei)
    const pw = (plan.pereti || []).filter(w => w.t && w.d && w.fel !== "grinda" && w.d[0] >= 0.3).map(w => {
      const n = Math.hypot(w.t[0], w.t[2]) || 1;
      return { a: [w.t[0] / n, w.t[2] / n], c: [w.t[12], w.t[14]], L: w.d[0], g: (w.d[2] || 0) / 2 };
    });
    const dSeg = (q, w) => {
      const v = [q[0] - w.c[0], q[1] - w.c[1]];
      const s = Math.max(-w.L / 2, Math.min(w.L / 2, v[0] * w.a[0] + v[1] * w.a[1]));
      return Math.hypot(q[0] - w.c[0] - w.a[0] * s, q[1] - w.c[1] - w.a[1] * s);
    };
    const raza = (c, dir) => {
      let best = null;
      for (const w of pw) {
        if (Math.abs(w.a[0] * dir[0] + w.a[1] * dir[1]) > 0.2) continue;
        const nrm = [-w.a[1], w.a[0]], den = nrm[0] * dir[0] + nrm[1] * dir[1];
        if (Math.abs(den) < 0.5) continue;
        const t = ((w.c[0] - c[0]) * nrm[0] + (w.c[1] - c[1]) * nrm[1]) / den;
        if (t <= 0.1 || dSeg([c[0] + dir[0] * t, c[1] + dir[1] * t], w) > 0.05) continue;
        if (!best || t < best.t) best = { t: t - w.g, w };
      }
      return best;
    };
    for (const cm of plan.camere || []) {
      if (!cm.c) continue;
      const c = [cm.c[0], cm.c[2]];
      const lang = pw.filter(w => dSeg(c, w) < 4.5).sort((x, y) => y.L - x.L)[0];
      if (!lang) continue;
      const a = lang.a, b = [-a[1], a[0]];
      const r1 = raza(c, a), r2 = raza(c, [-a[0], -a[1]]), r3 = raza(c, b), r4 = raza(c, [-b[0], -b[1]]);
      if (!r1 || !r2 || !r3 || !r4) continue;
      const x = r1.t + r2.t, z = r3.t + r4.t;
      if (x > 15 || z > 15) continue;
      const sp = eticheta(m(Math.max(x, z)).replace(" m", "") + " × " + m(Math.min(x, z)), false);
      sp.material.map.image && (sp.material.color && sp.material.color.set(0xffffff));
      sp.position.set(cm.c[0], yPodea + 0.03, cm.c[2]);
      sp.position.addScaledVector(new T.Vector3(b[0], 0, b[1]), -0.7);
      let ang = Math.atan2(-a[1], a[0]);
      if (Math.cos(ang) < -0.01) ang += Math.PI;
      sp.rotation.order = "YXZ"; sp.rotation.y = ang; sp.rotation.x = -Math.PI / 2;
      continut.add(sp);
    }
    for (const u of [...(plan.usi || []), ...(plan.ferestre || [])]) {
      if (!u.t || !u.d) continue;
      const sp = eticheta(m(u.d[0]), true); aseaza(sp, u.t, Math.min(u.t[13] + u.d[1] / 2, taieY) + 0.3); continut.add(sp);
    }
  }
  grup.updateMatrixWorld(true);
  return { grup, continut, yPodea };
}

function texturaParchet(T) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 512;
  const g = cv.getContext("2d");
  g.fillStyle = "#c9a77c"; g.fillRect(0, 0, 512, 512);
  const lat = 64, lung = 256;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let r = 0; r < 512 / lat; r++) {
    const dec = (r % 2) * lung / 2;
    for (let x = -dec; x < 512; x += lung) {
      const v = 0.9 + rnd() * 0.2;
      g.fillStyle = `rgb(${Math.round(201 * v)},${Math.round(167 * v)},${Math.round(124 * v)})`;
      g.fillRect(x + 1, r * lat + 1, lung - 2, lat - 2);
      g.strokeStyle = "rgba(90,60,30,.10)";
      for (let k = 0; k < 4; k++) { g.beginPath(); const yy = r * lat + 8 + rnd() * (lat - 16); g.moveTo(x, yy); g.bezierCurveTo(x + 80, yy + 4, x + 160, yy - 4, x + lung, yy); g.stroke(); }
    }
  }
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(0.5, 0.5); // 2 m de parchet pe o textură
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function piesa(T, grup, geo, mat, x, y, z) {
  const me = new T.Mesh(geo, mat);
  me.position.set(x, y, z);
  grup.add(me);
  return me;
}

function fereastra(T, rad, M, loc, w, y0, y1, gros) {
  if (y1 - y0 < 0.02) return;
  const g = new T.Group(); g.matrixAutoUpdate = false; g.matrix.copy(loc);
  const h = y1 - y0, yc = (y0 + y1) / 2, f = 0.05, adanc = gros * 0.6;
  piesa(T, g, new T.BoxGeometry(w - 2 * f, h - 2 * f, 0.02), M(C.sticla, { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1 }), 0, yc, 0);
  const toc = M(C.toc, { roughness: 0.5 });
  piesa(T, g, new T.BoxGeometry(w, f, adanc), toc, 0, y0 + f / 2, 0);
  if (y1 >= y0 + h - 0.001) piesa(T, g, new T.BoxGeometry(w, f, adanc), toc, 0, y1 - f / 2, 0);
  piesa(T, g, new T.BoxGeometry(f, h, adanc), toc, -w / 2 + f / 2, yc, 0);
  piesa(T, g, new T.BoxGeometry(f, h, adanc), toc, w / 2 - f / 2, yc, 0);
  piesa(T, g, new T.BoxGeometry(0.03, h - 2 * f, adanc * 0.8), toc, 0, yc, 0);
  // pervaz
  piesa(T, g, new T.BoxGeometry(w + 0.08, 0.03, gros + 0.08), M(C.alb), 0, y0 - 0.015, 0);
  rad.add(g);
}

function usa(T, rad, M, loc, w, y0, y1, gros, deschisa, S, bal, geam, foaie) {
  if (y1 - y0 < 0.02) return;
  const g = new T.Group(); g.matrixAutoUpdate = false; g.matrix.copy(loc);
  const h = y1 - y0, f = 0.05, toc = M(C.toc, { roughness: 0.5 });
  piesa(T, g, new T.BoxGeometry(f, h, gros + 0.02), toc, -w / 2 + f / 2, (y0 + y1) / 2, 0);
  piesa(T, g, new T.BoxGeometry(f, h, gros + 0.02), toc, w / 2 - f / 2, (y0 + y1) / 2, 0);
  // foaia ușii: S = partea în care se deschide (±z în cadrul peretelui), balamaua în stânga (sx = 1) sau dreapta (-1).
  // Pivotul stă pe fața peretelui dinspre S; deschisă, foaia se rotește spre S (x → S·z).
  const sx = bal ? -1 : 1;
  // gol mai lat decât o ușă (RoomPlan unește uneori ușa cu ce e lângă ea): foaia are lățimea ei, restul rămâne perete
  const lat = Math.min(w - 2 * f, foaie || (w > 1.25 ? 0.9 : w - 2 * f));
  if (w - 2 * f - lat > 0.05) {
    const rest = w - 2 * f - lat;
    piesa(T, g, new T.BoxGeometry(rest, h, gros), M(C.perete, { roughness: 0.9 }), -sx * (w / 2 - f - rest / 2), (y0 + y1) / 2, 0);
    piesa(T, g, new T.BoxGeometry(f, h, gros + 0.02), toc, -sx * (w / 2 - f - rest - f / 2), (y0 + y1) / 2, 0);
  }
  const piv = new T.Group(); piv.position.set(sx * (-w / 2 + f), 0, S * gros / 2); g.add(piv);
  piv.rotation.y = deschisa ? -S * sx * Math.PI * 0.42 : 0;
  const zf = deschisa ? S * 0.02 : -S * gros / 2, hy = (y0 + y1) / 2;
  if (geam) {
    // ușă cu geam: ramă de lemn + panou de sticlă
    const lemn = M(C.usa, { roughness: 0.55 }), r = 0.09;
    piesa(T, piv, new T.BoxGeometry(lat, r, 0.04), lemn, sx * lat / 2, y1 - 0.01 - r / 2, zf);
    piesa(T, piv, new T.BoxGeometry(lat, 0.25, 0.04), lemn, sx * lat / 2, y0 + 0.125, zf);
    piesa(T, piv, new T.BoxGeometry(r, h - 0.02, 0.04), lemn, sx * r / 2, hy, zf);
    piesa(T, piv, new T.BoxGeometry(r, h - 0.02, 0.04), lemn, sx * (lat - r / 2), hy, zf);
    piesa(T, piv, new T.BoxGeometry(lat - 2 * r, h - 0.36 - r, 0.012), M(C.sticla, { transparent: true, opacity: 0.4, roughness: 0.05, metalness: 0.1 }),
      sx * lat / 2, y0 + 0.25 + (h - 0.36 - r) / 2, zf);
  } else {
    piesa(T, piv, new T.BoxGeometry(lat, h - 0.02, 0.04), M(C.usa, { roughness: 0.55 }), sx * lat / 2, hy, zf);
  }
  piesa(T, piv, new T.SphereGeometry(0.03, 12, 8), M(C.maner, { metalness: 0.7, roughness: 0.3 }), sx * (lat - 0.08), y0 + 1.0, zf + (deschisa ? S * 0.04 : S * 0.04));
  rad.add(g);
}

// Mobila: în coordonatele obiectului (centrul cutiei la 0, dimensiunile d = [lățime x, înălțime y, adâncime z]);
// fata = +1 dacă partea din față e spre +z (spatele lipit de perete la -z), -1 invers.
function mobila(T, M, cat, d, fata, a = [], o = {}) {
  const are = x => a.some(v => String(v).toLowerCase().includes(x.toLowerCase()));
  if (cat === "builtin") cat = "storage"; // dulap încorporat în perete
  const g = new T.Group();
  const [w, h, l] = [Math.max(d[0], 0.05), Math.max(d[1], 0.05), Math.max(d[2], 0.03)];
  const jos = -h / 2;
  const R = (x, y, z, r = 0.03) => new T.RoundedBoxGeometry(Math.max(x, 0.01), Math.max(y, 0.01), Math.max(z, 0.01), 3, Math.min(r, x / 2.2, y / 2.2, z / 2.2));
  const Z = z => z * fata; // spate = -l/2 * fata
  const spate = -l / 2 * fata;
  const picioare = (hp, gr, mat, inset = 0.05) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      piesa(T, g, new T.CylinderGeometry(gr, gr, hp, 10), mat, sx * (w / 2 - inset), jos + hp / 2, sz * (l / 2 - inset));
  };
  switch (cat) {
    case "bed": {
      const hb = Math.min(h * 0.55, 0.32);
      piesa(T, g, R(w, hb, l, 0.03), M(C.lemn), 0, jos + hb / 2, 0);
      const hs = Math.max(h - hb, 0.12);
      piesa(T, g, R(w * 0.97, hs, l * 0.97, 0.06), M(C.alb, { roughness: 0.95 }), 0, jos + hb + hs / 2, 0);
      piesa(T, g, R(w * 0.99, 0.06, l * 0.62, 0.03), M(C.patura, { roughness: 1 }), 0, jos + hb + hs + 0.01, Z(l / 2 - l * 0.31));
      const np = w > 1.2 ? 2 : 1;
      for (let i = 0; i < np; i++)
        piesa(T, g, R(w / np * 0.8, 0.12, 0.34, 0.06), M(C.perna, { roughness: 1 }), np === 1 ? 0 : (i ? 1 : -1) * w / 4, jos + hb + hs + 0.06, spate + Z(0.3));
      piesa(T, g, R(w, 1.0, 0.07, 0.03), M(C.lemn), 0, jos + 0.5, spate + Z(0.035));
      break;
    }
    case "sofa": {
      const hs = Math.min(h * 0.5, 0.45);
      piesa(T, g, R(w, hs, l, 0.06), M(C.canapea, { roughness: 1 }), 0, jos + hs / 2, 0);
      piesa(T, g, R(w, h, Math.min(0.25, l * 0.3), 0.08), M(C.canapea, { roughness: 1 }), 0, jos + h / 2, spate + Z(Math.min(0.25, l * 0.3) / 2));
      for (const s of [-1, 1]) piesa(T, g, R(0.18, h * 0.72, l, 0.07), M(C.canapea, { roughness: 1 }), s * (w / 2 - 0.09), jos + h * 0.36, 0);
      const n = Math.max(1, Math.round((w - 0.36) / 0.65));
      for (let i = 0; i < n; i++)
        piesa(T, g, R((w - 0.36) / n - 0.02, 0.1, l * 0.66, 0.05), M("#9aa6b8", { roughness: 1 }), -w / 2 + 0.18 + ((w - 0.36) / n) * (i + 0.5), jos + hs + 0.05, Z(l * 0.12));
      break;
    }
    case "chair": {
      const hs = Math.min(0.46, h * 0.55);
      const lemn = M(C.lemnDeschis, { roughness: 0.6 });
      if (are("stool")) {
        // taburet: șezut rotund, fără spătar
        const r = Math.min(w, l) * 0.45;
        picioare(h - 0.04, 0.015, M("#5b5f66", { metalness: 0.4 }), Math.min(w, l) * 0.2);
        piesa(T, g, new T.CylinderGeometry(r, r, 0.04, 20), M("#6f7f99", { roughness: 0.9 }), 0, jos + h - 0.02, 0);
        break;
      }
      if (are("swivel") || are("star")) {
        // scaun de birou: picior central pe stea cu 5 brațe, șezut, spătar, cotiere
        const neg = M("#2d3036", { roughness: 0.5, metalness: 0.3 });
        for (let i = 0; i < 5; i++) {
          const b = piesa(T, g, new T.BoxGeometry(Math.min(w, l) * 0.48, 0.03, 0.04), neg, 0, jos + 0.06, 0);
          b.rotation.y = i * Math.PI * 2 / 5; b.translateX(Math.min(w, l) * 0.22);
        }
        piesa(T, g, new T.CylinderGeometry(0.025, 0.025, hs - 0.08, 10), neg, 0, jos + 0.06 + (hs - 0.08) / 2, 0);
        piesa(T, g, R(w * 0.85, 0.07, l * 0.8, 0.03), M("#39404a", { roughness: 0.9 }), 0, jos + hs, Z(l * 0.05));
        if (h > hs + 0.15) piesa(T, g, R(w * 0.8, h - hs - 0.04, 0.07, 0.03), M("#39404a", { roughness: 0.9 }), 0, jos + hs + (h - hs) / 2, spate + Z(0.06));
        if (!are("armmissing")) for (const sx of [-1, 1]) piesa(T, g, R(0.05, 0.04, l * 0.45, 0.015), neg, sx * w * 0.42, jos + hs + 0.2, Z(l * 0.05));
        break;
      }
      picioare(hs, 0.02, lemn, 0.06);
      piesa(T, g, R(w * 0.92, 0.05, l * 0.92, 0.02), M("#6f7f99", { roughness: 0.9 }), 0, jos + hs, 0);
      if (h > hs + 0.15) piesa(T, g, R(w * 0.9, h - hs - 0.02, 0.05, 0.02), lemn, 0, jos + hs + (h - hs) / 2, spate + Z(0.04));
      break;
    }
    case "table": {
      const lemn = M(C.lemnDeschis, { roughness: 0.55 });
      if (are("circular")) {
        const top = piesa(T, g, new T.CylinderGeometry(0.5, 0.5, 0.04, 32), lemn, 0, jos + h - 0.02, 0);
        top.scale.set(w, 1, l);
        piesa(T, g, new T.CylinderGeometry(0.04, 0.05, h - 0.04, 12), M("#5b5f66", { metalness: 0.4 }), 0, jos + (h - 0.04) / 2, 0);
        piesa(T, g, new T.CylinderGeometry(Math.min(w, l) * 0.25, Math.min(w, l) * 0.28, 0.03, 20), M("#5b5f66", { metalness: 0.4 }), 0, jos + 0.015, 0);
        break;
      }
      piesa(T, g, R(w, 0.04, l, 0.015), lemn, 0, jos + h - 0.02, 0);
      picioare(h - 0.04, 0.025, M("#5b5f66", { metalness: 0.4, roughness: 0.4 }), 0.07);
      break;
    }
    case "storage": {
      if (are("shelf")) {
        // raft deschis: laterale, spate și polițe
        const lm = M(C.lemnDeschis, { roughness: 0.6 }), gr = 0.025;
        for (const sx of [-1, 1]) piesa(T, g, new T.BoxGeometry(gr, h, l), lm, sx * (w / 2 - gr / 2), 0, 0);
        piesa(T, g, new T.BoxGeometry(w, h, 0.01), lm, 0, 0, spate + Z(0.005));
        const n = Math.max(2, Math.round(h / 0.35));
        for (let i = 0; i <= n; i++) piesa(T, g, new T.BoxGeometry(w - 2 * gr, gr, l), lm, 0, jos + gr / 2 + (h - gr) * i / n, 0);
        break;
      }
      piesa(T, g, R(w, h, l, 0.015), M(C.dulap, { roughness: 0.6 }), 0, 0, 0);
      const n = Math.max(1, Math.round(w / 0.5)), fz = l / 2 * fata + 0.003 * fata;
      const linie = M("#a8a196");
      for (let i = 1; i < n; i++) piesa(T, g, new T.BoxGeometry(0.006, h * 0.96, 0.006), linie, -w / 2 + (w / n) * i, 0, fz);
      if (h > 1.2) piesa(T, g, new T.BoxGeometry(w * 0.98, 0.006, 0.006), linie, 0, jos + 0.12, fz);
      for (let i = 0; i < n; i++) {
        const xm = -w / 2 + (w / n) * (i + 0.5) + (i % 2 ? -1 : 1) * (w / n) * 0.36;
        piesa(T, g, R(0.02, Math.min(0.18, h * 0.3), 0.02, 0.008), M(C.maner, { metalness: 0.8, roughness: 0.3 }), xm, Math.min(0, jos + h * 0.7) + (h < 1.2 ? h * 0.3 : 0), fz);
      }
      break;
    }
    case "toilet": {
      const cer = M(C.ceramica, { roughness: 0.25 });
      const r = Math.min(w, l) * 0.42;
      const bowl = piesa(T, g, new T.CylinderGeometry(r, r * 0.75, Math.min(h, 0.42), 24), cer, 0, jos + Math.min(h, 0.42) / 2, Z(l * 0.1));
      bowl.scale.z = 1.25;
      piesa(T, g, new T.CylinderGeometry(r * 1.02, r * 1.02, 0.03, 24), M("#f2f2f2", { roughness: 0.3 }), 0, jos + Math.min(h, 0.42) + 0.015, Z(l * 0.1)).scale.z = 1.25;
      if (h > 0.5) piesa(T, g, R(w * 0.85, h - 0.4, Math.min(0.2, l * 0.3), 0.03), cer, 0, jos + 0.4 + (h - 0.4) / 2, spate + Z(Math.min(0.2, l * 0.3) / 2));
      break;
    }
    case "sink": {
      const cer = M(C.ceramica, { roughness: 0.25 });
      piesa(T, g, R(w, h, l, 0.04), cer, 0, 0, 0);
      piesa(T, g, R(w * 0.75, 0.02, l * 0.6, 0.04), M("#e3e8ec", { roughness: 0.2 }), 0, h / 2 + 0.001, Z(l * 0.05));
      piesa(T, g, new T.CylinderGeometry(0.015, 0.015, 0.18, 10), M(C.inox, { metalness: 0.9, roughness: 0.2 }), 0, h / 2 + 0.09, spate + Z(0.06));
      if (jos > -0.3) piesa(T, g, R(w * 0.95, 0.6, l * 0.9, 0.02), M(C.dulap), 0, jos - 0.3, 0);
      break;
    }
    case "bathtub": {
      piesa(T, g, R(w, h, l, 0.06), M(C.ceramica, { roughness: 0.25 }), 0, 0, 0);
      piesa(T, g, R(w * 0.86, 0.02, l * 0.82, 0.1), M("#dfe9ee", { roughness: 0.2 }), 0, h / 2 + 0.001, 0);
      break;
    }
    case "television": {
      const gr = Math.min(l, 0.05);
      piesa(T, g, R(w, h, gr, 0.01), M(C.negru, { roughness: 0.3, metalness: 0.2 }), 0, 0, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.96, h * 0.92, 0.004), M(C.ecran, { roughness: 0.15, metalness: 0.1, emissive: "#0d1626" }), 0, 0, (gr / 2 + 0.002) * fata);
      break;
    }
    case "refrigerator": {
      piesa(T, g, R(w, h, l, 0.03), M(C.inox, { metalness: 0.5, roughness: 0.35 }), 0, 0, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.98, 0.008, 0.006), M("#7c8189"), 0, jos + h * 0.62, l / 2 * fata);
      piesa(T, g, R(0.03, 0.4, 0.04, 0.012), M("#7c8189", { metalness: 0.8 }), w * 0.38, jos + h * 0.8, (l / 2 + 0.02) * fata);
      break;
    }
    case "stove": case "oven": {
      piesa(T, g, R(w, h, l, 0.02), M(C.inox, { metalness: 0.5, roughness: 0.35 }), 0, 0, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.96, 0.01, l * 0.9), M(C.negru, { roughness: 0.2 }), 0, h / 2 + 0.005, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        piesa(T, g, new T.CylinderGeometry(Math.min(w, l) * 0.12, Math.min(w, l) * 0.12, 0.005, 20), M("#55595f"), sx * w * 0.22, h / 2 + 0.011, sz * l * 0.2);
      break;
    }
    case "washerDryer": case "dishwasher": {
      piesa(T, g, R(w, h, l, 0.03), M(C.alb, { roughness: 0.4 }), 0, 0, 0);
      if (cat === "washerDryer") {
        const u = piesa(T, g, new T.CylinderGeometry(Math.min(w, h) * 0.3, Math.min(w, h) * 0.3, 0.02, 32), M("#9fb3c4", { roughness: 0.1, metalness: 0.3 }), 0, -h * 0.05, (l / 2 + 0.005) * fata);
        u.rotation.x = Math.PI / 2;
      }
      break;
    }
    case "golscara": {
      // golul din podea (tăiat din parchet), cu pereții golului închiși la culoare, trepte care coboară spre parter
      // și balustradă cu stinghii pe latura lungă
      // adâncimea rămâne în grosimea podelei desenate (12 cm): altfel golul ieșea pe sub casă ca un stâlp.
      // Treptele se întunecă spre capătul de jos: așa se vede că scara coboară.
      const ad = 0.11, perete = M("#4a4e55", { roughness: 0.9, side: T.DoubleSide });
      for (const [px, pz, gw, gl] of [[-w / 2, 0, 0.02, l], [w / 2, 0, 0.02, l], [0, -l / 2, w, 0.02], [0, l / 2, w, 0.02]])
        piesa(T, g, new T.BoxGeometry(gw, ad, gl), perete, px, jos - ad / 2, Z(pz));
      const nT = 9;
      for (let i = 0; i < nT; i++) {
        const k = i / (nT - 1), cul = new T.Color("#d8cfc1").lerp(new T.Color("#2a2c30"), k * 0.85);
        piesa(T, g, new T.BoxGeometry(w * 0.96, 0.01, l / nT - 0.012), M("#" + cul.getHexString()),
          0, jos - 0.02 - k * 0.08, Z(-l / 2 + (l / nT) * (i + 0.5)));
      }
      // balustrada pe marginile unde a văzut-o LiDAR-ul (bal: 0 = −x, 1 = +x, 2 = −z, 3 = +z); fără măsură, pe latura lungă
      const bal = M("#8b9097", { metalness: 0.5, roughness: 0.4 });
      const margini = Array.isArray(o.bal) && o.bal.length ? o.bal : [0];
      for (const mI of margini) {
        const peX = mI < 2, sg = mI % 2 ? 1 : -1, lung = peX ? l : w;
        const cx = peX ? sg * w / 2 : 0, cz = peX ? 0 : sg * l / 2;
        piesa(T, g, new T.BoxGeometry(peX ? 0.05 : lung, 0.05, peX ? lung : 0.05), bal, cx, jos + 0.95, Z(cz));
        const nS = Math.max(4, Math.round(lung / 0.12));
        for (let k = 0; k <= nS; k++) {
          const u = -lung / 2 + lung * k / nS;
          piesa(T, g, new T.BoxGeometry(0.018, 0.95, 0.018), bal, peX ? cx : u, jos + 0.475, Z(peX ? u : cz));
        }
      }
      break;
    }
    case "stairs": {
      const n = Math.max(3, Math.round(h / 0.18));
      for (let i = 0; i < n; i++)
        piesa(T, g, new T.BoxGeometry(w, (h / n) * (i + 1), l / n), M(i % 2 ? "#cfc6b8" : "#d8d0c3"), 0, jos + (h / n) * (i + 1) / 2, Z(-l / 2 + (l / n) * (i + 0.5)));
      break;
    }
    case "fireplace": {
      piesa(T, g, R(w, h, l, 0.02), M("#a7a29a"), 0, 0, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.6, h * 0.5, 0.01), M("#2a1c14", { emissive: "#3a1405" }), 0, jos + h * 0.3, (l / 2 + 0.005) * fata);
      break;
    }
    case "desk": {
      const lemn = M(C.lemnDeschis, { roughness: 0.55 });
      piesa(T, g, R(w, 0.035, l, 0.01), lemn, 0, jos + h - 0.0175, 0);
      const lc = Math.min(0.42, w * 0.35);
      piesa(T, g, R(lc, h - 0.035, l * 0.92, 0.01), M(C.dulap, { roughness: 0.6 }), w / 2 - lc / 2, jos + (h - 0.035) / 2, 0);
      for (let i = 1; i <= 3; i++) piesa(T, g, new T.BoxGeometry(lc * 0.9, 0.006, 0.006), M("#a8a196"), w / 2 - lc / 2, jos + (h - 0.035) * i / 4, (l * 0.46 + 0.003) * fata);
      piesa(T, g, new T.BoxGeometry(0.04, h - 0.035, l * 0.9), M("#5b5f66", { metalness: 0.4, roughness: 0.4 }), -w / 2 + 0.04, jos + (h - 0.035) / 2, 0);
      break;
    }
    case "monitor": {
      const ec = M(C.negru, { roughness: 0.3, metalness: 0.2 });
      const hs = Math.max(0.1, h * 0.35);
      piesa(T, g, R(w, h - hs, 0.03, 0.008), ec, 0, jos + hs + (h - hs) / 2, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.96, (h - hs) * 0.92, 0.004), M(C.ecran, { roughness: 0.15, emissive: "#0d1626" }), 0, jos + hs + (h - hs) / 2, 0.017 * fata);
      piesa(T, g, new T.BoxGeometry(0.04, hs, 0.04), ec, 0, jos + hs / 2, -0.05 * fata);
      piesa(T, g, R(Math.min(0.25, w * 0.5), 0.015, Math.min(0.2, l), 0.005), ec, 0, jos + 0.0075, -0.05 * fata);
      break;
    }
    case "radiator": {
      const n = Math.max(3, Math.round(w / 0.06)), lat = Math.min(l, 0.1);
      for (let i = 0; i < n; i++)
        piesa(T, g, R(w / n * 0.8, h, lat, 0.01), M(C.alb, { roughness: 0.35 }), -w / 2 + (w / n) * (i + 0.5), 0, spate + Z(lat / 2 + 0.03));
      break;
    }
    case "basket": {
      const r = Math.min(w, l) / 2;
      piesa(T, g, new T.CylinderGeometry(r, r * 0.9, h, 24, 1, true), M("#c8b48a", { roughness: 1, side: T.DoubleSide }), 0, 0, 0);
      piesa(T, g, new T.CylinderGeometry(r * 0.9, r * 0.9, 0.01, 24), M("#b49f74"), 0, jos + 0.005, 0);
      break;
    }
    case "shower": {
      // cabina de duș: cădiță jos, pereți de sticlă pe cele două laturi libere, pară sus
      piesa(T, g, R(w, 0.12, l, 0.02), M(C.alb, { roughness: 0.3 }), 0, jos + 0.06, 0);
      const st = M(C.sticla, { transparent: true, opacity: 0.35, roughness: 0.05, side: T.DoubleSide });
      piesa(T, g, new T.BoxGeometry(w, h - 0.12, 0.01), st, 0, jos + 0.12 + (h - 0.12) / 2, Z(l / 2));
      piesa(T, g, new T.BoxGeometry(0.01, h - 0.12, l), st, w / 2, jos + 0.12 + (h - 0.12) / 2, 0);
      const crom = M("#c9ced4", { metalness: 0.8, roughness: 0.2 });
      piesa(T, g, new T.BoxGeometry(0.02, h * 0.45, 0.02), crom, -w / 2 + 0.05, jos + h * 0.7, spate + Z(0.04));
      piesa(T, g, new T.CylinderGeometry(0.1, 0.1, 0.015, 20), crom, -w / 2 + 0.15, jos + h - 0.05, spate + Z(0.15));
      break;
    }
    case "thermostat": {
      piesa(T, g, R(w, h, Math.max(l, 0.02), 0.01), M(C.alb, { roughness: 0.4 }), 0, 0, 0);
      piesa(T, g, new T.BoxGeometry(w * 0.6, h * 0.35, 0.003), M(C.ecran, { emissive: "#24486b" }), 0, h * 0.1, (Math.max(l, 0.02) / 2 + 0.002) * fata);
      break;
    }
    case "railing": {
      const bal = M("#8b9097", { metalness: 0.5, roughness: 0.4 });
      piesa(T, g, new T.BoxGeometry(w, 0.04, 0.05), bal, 0, jos + h - 0.02, 0);
      const n = Math.max(2, Math.round(w / 0.12));
      for (let i = 0; i <= n; i++) piesa(T, g, new T.BoxGeometry(0.02, h - 0.04, 0.02), bal, -w / 2 + (w / n) * i, jos + (h - 0.04) / 2, 0);
      break;
    }
    case "lamp": {
      const r = Math.min(w, l) / 2;
      piesa(T, g, new T.CylinderGeometry(r * 0.6, r * 0.7, 0.03, 20), M(C.negru), 0, jos + 0.015, 0);
      piesa(T, g, new T.CylinderGeometry(0.012, 0.012, h * 0.8, 8), M(C.negru), 0, jos + h * 0.4, 0);
      piesa(T, g, new T.CylinderGeometry(r * 0.5, r, h * 0.2, 20, 1, true), M("#efe6d2", { side: T.DoubleSide, emissive: "#3a3020" }), 0, jos + h * 0.9, 0);
      break;
    }
    case "plant": {
      piesa(T, g, new T.CylinderGeometry(Math.min(w, l) * 0.3, Math.min(w, l) * 0.22, h * 0.3, 16), M("#9a6a45"), 0, jos + h * 0.15, 0);
      piesa(T, g, new T.SphereGeometry(Math.min(w, l) * 0.45, 14, 10), M("#5f8f4e", { roughness: 1 }), 0, jos + h * 0.65, 0);
      break;
    }
    default:
      piesa(T, g, R(w, h, l, 0.03), M(C.gri), 0, 0, 0);
  }
  return g;
}

// --- reglarea planului: pereții la unghi drept unii față de alții și închiși în colțuri ---
// RoomPlan dă fiecare perete ca un dreptunghi separat; la colțuri rămân goluri / suprapuneri de câțiva cm și unghiuri de 88–92°.
// Aici: (1) pereții aproape paraleli cu direcția principală a casei se rotesc exact pe ea (sub 7°);
// (2) capetele apropiate (< 40 cm) a doi pereți care se întâlnesc se mută în punctul unde se intersectează liniile lor;
// (3) ușile, ferestrele și golurile urmează peretele lor; (4) colțurile podelei se lipesc de colțurile pereților.
export function regleazaPlanul(plan) {
  const P = JSON.parse(JSON.stringify(plan || {}));
  const pereti = (P.pereti || []).filter(w => Array.isArray(w.t) && w.t.length === 16 && w.d);
  if (pereti.length < 2) return P;
  const ang = w => Math.atan2(w.t[2], w.t[0]); // coloana x a peretelui (x, z)
  const L = pereti.map(w => ({ w, c: [w.t[12], w.t[14]], u: ang(w), len: w.d[0] }));
  // direcția principală (mod 90°), cântărită cu lungimea
  let dom = 0, best = -1;
  for (let i = 0; i < 180; i++) {
    const u = i * Math.PI / 360;
    const sc = L.reduce((a, x) => a + x.len * Math.pow(Math.cos(4 * (x.u - u)) * 0.5 + 0.5, 12), 0);
    if (sc > best) { best = sc; dom = u; }
  }
  const lim = 7 * Math.PI / 180;
  const vechi = L.map(x => ({ c: [...x.c], u: x.u, len: x.len }));
  for (const x of L) {
    const k = Math.round((x.u - dom) / (Math.PI / 2));
    const tinta = dom + k * Math.PI / 2;
    if (Math.abs(x.u - tinta) < lim) x.u = tinta;
  }
  const capete = x => {
    const a = [Math.cos(x.u), Math.sin(x.u)], h = x.len / 2;
    return [[x.c[0] - a[0] * h, x.c[1] - a[1] * h], [x.c[0] + a[0] * h, x.c[1] + a[1] * h]];
  };
  const E = L.map(capete);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const inter = (i, j) => {
    const a = [Math.cos(L[i].u), Math.sin(L[i].u)], b = [Math.cos(L[j].u), Math.sin(L[j].u)];
    const den = a[0] * b[1] - a[1] * b[0];
    if (Math.abs(den) < 0.5) return null; // aproape paraleli: nu fac colț
    const d = [L[j].c[0] - L[i].c[0], L[j].c[1] - L[i].c[1]];
    const t = (d[0] * b[1] - d[1] * b[0]) / den;
    return [L[i].c[0] + a[0] * t, L[i].c[1] + a[1] * t];
  };
  // perechile de capete, cele mai apropiate întâi
  const per = [];
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++)
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const d = dist(E[i][a], E[j][b]);
      if (d < 0.4) per.push({ i, j, a, b, d });
    }
  per.sort((x, y) => x.d - y.d);
  const luat = new Set();
  for (const q of per) {
    const ka = q.i + ":" + q.a, kb = q.j + ":" + q.b;
    if (luat.has(ka) || luat.has(kb)) continue;
    const p = inter(q.i, q.j);
    if (!p || dist(p, E[q.i][q.a]) > 0.45 || dist(p, E[q.j][q.b]) > 0.45) continue;
    E[q.i][q.a] = p; E[q.j][q.b] = p; luat.add(ka); luat.add(kb);
  }
  // capetele fără pereche rămân la locul lor, dar pe direcția nouă
  L.forEach((x, i) => {
    let [p0, p1] = E[i];
    const a = [Math.cos(x.u), Math.sin(x.u)];
    // proiectez ambele capete pe direcția peretelui (cel lipit e deja pe ea)
    const pr = p => (p[0] - x.c[0]) * a[0] + (p[1] - x.c[1]) * a[1];
    const t0 = pr(p0), t1 = pr(p1);
    const nc = [x.c[0] + a[0] * (t0 + t1) / 2, x.c[1] + a[1] * (t0 + t1) / 2];
    x.c = nc; x.len = Math.max(0.05, Math.abs(t1 - t0));
  });
  const pune = (o, c, u, y) => {
    const co = Math.cos(u), si = Math.sin(u);
    o.t = [co, 0, si, 0, 0, 1, 0, 0, -si, 0, co, 0, c[0], y, c[1], 1];
  };
  // ușile, ferestrele, golurile: le mut cu peretele de care țin (paralele, la < 30 cm)
  const deMutat = [...(P.usi || []), ...(P.ferestre || []), ...(P.deschideri || [])].filter(o => Array.isArray(o.t) && o.t.length === 16);
  for (const o of deMutat) {
    const oc = [o.t[12], o.t[14]], ou = Math.atan2(o.t[2], o.t[0]);
    let bi = -1, bd = 0.3;
    vechi.forEach((v, i) => {
      if (Math.abs(Math.sin(ou - v.u)) > 0.2) return;
      const a = [Math.cos(v.u), Math.sin(v.u)], d = [oc[0] - v.c[0], oc[1] - v.c[1]];
      const lung = d[0] * a[0] + d[1] * a[1], lat = Math.abs(-d[0] * a[1] + d[1] * a[0]);
      if (Math.abs(lung) > v.len / 2 + 0.3 || lat > bd) return;
      bd = lat; bi = i;
    });
    if (bi < 0) continue;
    const v = vechi[bi], x = L[bi], a0 = [Math.cos(v.u), Math.sin(v.u)];
    const s = (oc[0] - v.c[0]) * a0[0] + (oc[1] - v.c[1]) * a0[1];
    // aceeași distanță față de capătul de început al peretelui vechi
    const sNou = s - (-(v.len / 2)) - x.len / 2 + (x.len - v.len) / 2 * 0; // păstrez poziția relativă față de centru
    const a = [Math.cos(x.u), Math.sin(x.u)];
    const c = [x.c[0] + a[0] * (s + (v.c[0] - x.c[0]) * a[0] + (v.c[1] - x.c[1]) * a[1]),
               x.c[1] + a[1] * (s + (v.c[0] - x.c[0]) * a[0] + (v.c[1] - x.c[1]) * a[1])];
    void sNou;
    // orientarea ușii păstrează semnul (în ce parte se deschide)
    const u = Math.cos(ou - x.u) >= 0 ? x.u : x.u + Math.PI;
    pune(o, c, u, o.t[13]);
  }
  L.forEach(x => {
    const u = Math.cos(ang(x.w) - x.u) >= 0 ? x.u : x.u + Math.PI;
    if (Array.isArray(x.w.pc) && x.w.d[0] > 0) {
      // capetele mutate la colțuri: conturul se întinde odată cu peretele (orientarea peretelui se păstrează)
      const k = x.len / x.w.d[0];
      x.w.pc = x.w.pc.map(p => [p[0] * k, p[1]]);
    }
    pune(x.w, x.c, u, x.w.t[13]); x.w.d = [x.len, x.w.d[1], x.w.d[2]];
  });
  // colțurile podelei: lipite de cel mai apropiat colț de pereți (< 35 cm)
  const colturi = E.flat();
  for (const f of P.podele || []) {
    f.pc = (f.pc || []).map(v => {
      let b = null, bd = 0.35;
      for (const c of colturi) { const d = Math.hypot(v[0] - c[0], v[2] - c[1]); if (d < bd) { bd = d; b = c; } }
      return b ? [b[0], v[1], b[1]] : v;
    });
  }
  return P;
}

// --- corecturile puse din card: plan.corectii = { "pereti:15": "grinda", "deschideri:1": "usa", "obiecte:3": "sters", … } ---
// Cheile sunt indicii din planul trimis de telefon (o scanare nouă le golește). Fiecare element primește el = cheia lui.
const LISTE_EL = ["pereti", "usi", "ferestre", "deschideri", "obiecte", "geamuri_acoperis", "dulapuri", "recunoscute"];
export function aplicaCorectiile(plan) {
  const P = Object.assign({}, plan || {});
  const cor = (plan && plan.corectii) || {};
  const toate = {};
  // până la aplicația 0.3.1, ce găsea telefonul (LiDAR, recunoaștere) venea în alte coordonate decât planul → nu se desenează
  // „Doar scanarea Apple” (butonul din card): fără nimic adăugat de recunoaștere / LiDAR
  const aliniat = !!(P.diag && Array.isArray(P.diag.aliniere)) && !P.__doarApple;
  // golul scării măsurat din plasa LiDAR (geometrie, nu recunoaștere pe imagine) rămâne și în „doar Apple”
  const aliniatGeo = !!(P.diag && Array.isArray(P.diag.aliniere));
  for (const k of LISTE_EL) toate[k] = (!aliniat && ["recunoscute", "geamuri_acoperis", "dulapuri"].includes(k)
    ? (k === "recunoscute" && aliniatGeo ? (P[k] || []).map((x, i) => [x, i]).filter(([x]) => x.c === "golscara") : [])
    : (P[k] || []).map((x, i) => [x, i])).map(([x, i]) => Object.assign({}, x, { el: k + ":" + i }));
  const unde = { usa: "usi", fereastra: "ferestre", gol: "deschideri" };
  const jos = Math.min(...(P.pereti || []).filter(w => w.t && w.d).map(w => w.t[13] - w.d[1] / 2), 0);
  for (const k of LISTE_EL) P[k] = [];
  for (const k of LISTE_EL) for (const x of toate[k]) {
    const c = cor[x.el];
    if (c === "sters") continue;
    if (k === "pereti") {
      if (c === "grinda") x.fel = "grinda";
      if (typeof c === "string" && c.startsWith("v:")) { const [, o, sd] = c.split(":"); x.velux = { o: +o / 100, s: +sd }; }
      P.pereti.push(x); continue;
    }
    if (k === "usi" && (c === "deschide_invers" || c === "ambele_invers")) x.inv = true;
    if (k === "usi" && (c === "balama_invers" || c === "ambele_invers")) x.bal = true;
    if (k === "usi" && typeof c === "string" && c.startsWith("u:")) {
      const f = c.slice(2).split(",");
      x.inv = f.includes("inv"); x.bal = f.includes("bal"); x.geam = f.includes("geam") || undefined;
    }
    if (k === "recunoscute") {
      x.ai = true;
      // recunoașterea pe imagine spune CE e în cadru, nu UNDE: dulapurile, birourile, dușul, scara ies puse aleator
      // → rămân doar lucrurile mici, văzute de aproape (monitor, termostat, plantă, lampă); restul doar dacă e corectat de mână
      // găsite cu detectorul YOLO (chenar măsurat cu LiDAR, det = 1) rămân toate
      // detectorul YOLO (det = 1) vede în casă paturi / frigidere / WC-uri care nu sunt → din el rămân doar monitorul,
      // laptopul și planta (RoomPlan nu le are); masa doar ca semn pentru birou. Gaura scării vine din LiDAR (plasa podelei).
      const bun = x.det ? ["monitor", "laptop", "plant", "table"] : ["monitor", "thermostat", "plant", "lamp", "golscara"];
      if (!bun.includes(x.c) && !(typeof c === "string" && c.startsWith("c:"))) continue;
      // gaura scării din plasa LiDAR: doar dacă bucata găsită are chiar mărimea unei scări (altfel e o pată de podea
      // văzută mai jos — pusă aiurea pe scanarea din 31.12: 0,6 × 1,2 m, pe hol, în diagonală)
      if (x.c === "golscara" && !(typeof c === "string" && c.includes("m:"))) {
        const [a1, , a2] = x.d || [0, 0, 0];
        if (Math.min(a1, a2) < 0.75 || Math.max(a1, a2) < 1.8 || a1 * a2 < 1.5) continue;
      }
    }
    if ((k === "obiecte" || k === "recunoscute") && typeof c === "string") {
      // părți despărțite cu „;”: c:<fel>, m:<x>,<z> (mutat, cm), intors
      for (const p of c.split(";")) {
        if (p.startsWith("c:")) { x.c = p.slice(2); x.felAles = true; }
        else if (p === "intors") x.intors = true;
        else if (p.startsWith("m:") && x.t) { const [mx, mz] = p.slice(2).split(",").map(Number); x.t = x.t.slice(); x.t[12] = mx / 100; x.t[14] = mz / 100; }
      }
      P.obiecte.push(x); continue;
    }
    if (k === "recunoscute") { P.obiecte.push(x); continue; }
    if (unde[c] && k !== "obiecte") {
      if (c === "usa" && k !== "usi" && x.t && x.d) {
        // geam / gol făcut ușă: pornește de la podea
        const sus = x.t[13] + x.d[1] / 2, h = Math.max(1.95, sus - jos);
        x.t = x.t.slice(); x.t[13] = jos + h / 2; x.d = [x.d[0], h, x.d[2]];
      }
      P[unde[c]].push(x); continue;
    }
    P[k].push(x);
  }
  // obiectele puse din card: „nou:<n>” = „o:<fel>:<x>,<y jos>,<z>,<unghi>” (cm, grade)
  for (const [k, v] of Object.entries(cor)) {
    if (!k.startsWith("nou:") || typeof v !== "string" || !v.startsWith("o:")) continue;
    const [, fel, nr] = v.split(":"), [x, y, z, a] = (nr || "").split(",").map(Number);
    if (![x, y, z, a].every(isFinite)) continue;
    const d = MARIMI_NOI[fel] || [0.8, 0.8, 0.5], u = a * Math.PI / 180;
    const m = new Matrix4Simplu(u, x / 100, y / 100 + d[1] / 2, z / 100);
    P.obiecte.push({ t: m, d, c: fel, el: k, nou: true });
  }
  return P;
}

// lățime x, înălțime y, adâncime z (m) pentru obiectele puse de mână
export const MARIMI_NOI = {
  radiator: [1.0, 0.6, 0.1], sink: [0.6, 0.85, 0.45], desk: [1.4, 0.75, 0.7], monitor: [0.6, 0.45, 0.2], storage: [1.0, 2.0, 0.6],
  builtin: [1.2, 2.4, 0.6], chair: [0.5, 0.9, 0.5], bed: [1.6, 0.5, 2.0], table: [1.2, 0.75, 0.8], toilet: [0.4, 0.8, 0.65],
  basket: [0.45, 0.6, 0.35], plant: [0.4, 1.0, 0.4], television: [1.2, 0.7, 0.1], washerDryer: [0.6, 0.85, 0.6], sofa: [2.0, 0.85, 0.9],
  golscara: [1.0, 0.9, 2.6], shower: [0.9, 2.0, 0.9], thermostat: [0.09, 0.09, 0.03], railing: [1.5, 0.95, 0.05], lamp: [0.35, 1.5, 0.35], bathtub: [1.7, 0.55, 0.75], refrigerator: [0.6, 1.8, 0.65], stove: [0.6, 0.85, 0.6],
};
// rotire în jurul lui y cu unghiul u + mutare, ca listă de 16 numere (ordinea coloanelor, ca la RoomPlan)
function Matrix4Simplu(u, x, y, z) {
  const c = Math.cos(u), s = Math.sin(u);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1];
}

// conturul unui perete tăiat la înălțimea y (Sutherland–Hodgman pe semiplanul y <= sus)
function taieSus(pc, sus) {
  if (!isFinite(sus)) return pc;
  const out = [];
  for (let i = 0; i < pc.length; i++) {
    const a = pc[i], b = pc[(i + 1) % pc.length], ina = a[1] <= sus, inb = b[1] <= sus;
    if (ina) out.push(a);
    if (ina !== inb) { const t = (sus - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, sus]); }
  }
  return out;
}
