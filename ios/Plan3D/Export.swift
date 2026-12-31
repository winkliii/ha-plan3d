import Foundation
import RoomPlan
import simd

/// CapturedStructure → the small JSON the Home Assistant integration keeps (format v1).
enum Export {
    static func plan(_ camere: [CameraScanata], recunoscute: [[String: Any]] = [], diagAi: [String: Any] = [:]) async throws -> [String: Any] {
        let builder = StructureBuilder(options: [.beautifyObjects])
        let s = try await builder.capturedStructure(from: camere.map(\.camera))

        func m(_ t: simd_float4x4) -> [Double] {
            [t.columns.0, t.columns.1, t.columns.2, t.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
        }
        func d(_ v: simd_float3) -> [Double] { [Double(v.x), Double(v.y), Double(v.z)] }
        func incredere(_ c: CapturedRoom.Confidence) -> Int { switch c { case .high: 2; case .medium: 1; default: 0 } }
        func suprafata(_ x: CapturedRoom.Surface) -> [String: Any] {
            var o: [String: Any] = ["t": m(x.transform), "d": d(x.dimensions), "q": incredere(x.confidence)]
            // the real outline of the wall (sloped attic walls, steps) in the wall's own coordinates, when not a plain rectangle
            let pc = x.polygonCorners
            if pc.count >= 3 {
                let a = x.dimensions.x / 2, b = x.dimensions.y / 2
                let dreptunghi = pc.count == 4 && pc.allSatisfy { abs(abs($0.x) - a) < 0.03 && abs(abs($0.y) - b) < 0.03 }
                if !dreptunghi { o["pc"] = pc.map { [Double($0.x), Double($0.y)] } }
            }
            return o
        }
        func colturi(_ x: CapturedRoom.Surface) -> [[Double]] {
            var loc = x.polygonCorners
            if loc.count < 3 {
                let a = x.dimensions.x / 2, b = x.dimensions.y / 2
                loc = [[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0]]
            }
            return loc.map { p in
                let w = x.transform * simd_float4(p.x, p.y, p.z, 1)
                return [Double(w.x), Double(w.y), Double(w.z)]
            }
        }

        let obiecte: [[String: Any]] = s.objects.map { o in
            ["t": m(o.transform), "d": d(o.dimensions), "c": nume(o.category), "q": incredere(o.confidence),
             // chair: dining / stool / swivel, star legs, arms; table: coffee / dining, round / L; sofa: L-shaped; storage: cabinet / shelf
             "a": o.attributes.map { "\($0)" }]
        }
        // Room names: StructureBuilder keeps the order of the rooms it was given.
        let camereOut: [[String: Any]] = s.rooms.enumerated().map { i, r in
            let n = i < camere.count ? camere[i].nume : "Camera \(i + 1)"
            return ["nume": n, "c": centru(r)]
        }
        // LiDAR detail pass: roof windows (merged across rooms) and built-in wardrobe doors where RoomPlan has no door
        func poz(_ o: [String: Any]) -> SIMD3<Float> {
            let t = o["t"] as? [Double] ?? []
            return t.count == 16 ? SIMD3(Float(t[12]), Float(t[13]), Float(t[14])) : .zero
        }
        func aproape(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ r: Float) -> Bool { simd_distance(SIMD2(a.x, a.z), SIMD2(b.x, b.z)) < r }
        // StructureBuilder moves and turns the rooms into its own coordinates; what the phone found (LiDAR, image
        // recognition) is in the AR session's coordinates. Per room: transform = structure wall × inverse(session wall),
        // wall matched by identifier, else by order. Each item goes with the room whose walls are nearest.
        var aliniere: [String] = []
        let treceri: [(t: simd_float4x4, centru: SIMD3<Float>)] = camere.enumerated().map { i, c in
            let lume = c.camera.walls
            let mid = lume.isEmpty ? SIMD3<Float>(0, 0, 0)
                : lume.map { SIMD3($0.transform.columns.3.x, $0.transform.columns.3.y, $0.transform.columns.3.z) }.reduce(.zero, +) / Float(lume.count)
            guard i < s.rooms.count else { aliniere.append("fara"); return (matrix_identity_float4x4, mid) }
            let sw = s.rooms[i].walls
            if let w = lume.first(where: { a in sw.contains { $0.identifier == a.identifier } }),
               let z = sw.first(where: { $0.identifier == w.identifier }) {
                aliniere.append("id"); return (z.transform * w.transform.inverse, mid)
            }
            if let w = lume.first, sw.count == lume.count, let z = sw.first { aliniere.append("ordine"); return (z.transform * w.transform.inverse, mid) }
            aliniere.append("fara"); return (matrix_identity_float4x4, mid)
        }
        func inPlan(_ o: [String: Any]) -> [String: Any] {
            guard let t = o["t"] as? [Double], t.count == 16, !treceri.isEmpty else { return o }
            let f = t.map(Float.init)
            let m = simd_float4x4(SIMD4(f[0], f[1], f[2], f[3]), SIMD4(f[4], f[5], f[6], f[7]), SIMD4(f[8], f[9], f[10], f[11]), SIMD4(f[12], f[13], f[14], f[15]))
            let p = SIMD3<Float>(f[12], f[13], f[14])
            let tr = treceri.min(by: { simd_distance($0.centru, p) < simd_distance($1.centru, p) })!.t
            var o = o
            o["t"] = Export.lista(tr * m)
            return o
        }
        let gasiteGeam = camere.flatMap(\.gasite.geamuri).map(inPlan)
        let gasiteDulap = camere.flatMap(\.gasite.dulapuri).map(inPlan)
        let gasiteScari = camere.flatMap(\.gasite.scari).map(inPlan)
        let gasiteFoi = camere.flatMap(\.gasite.foi).map(inPlan)
        // the open door leaf seen by LiDAR: across the doorway (perpendicular to the door), next to it, on one side →
        // the side it opens to (along the door's z), the hinge side (along x, where the leaf meets the frame), its width
        func foaia(_ u: CapturedRoom.Surface) -> [String: Any] {
            let c = SIMD3<Float>(u.transform.columns.3.x, u.transform.columns.3.y, u.transform.columns.3.z)
            let ux = simd_normalize(SIMD3<Float>(u.transform.columns.0.x, 0, u.transform.columns.0.z))
            let uz = simd_normalize(SIMD3<Float>(u.transform.columns.2.x, 0, u.transform.columns.2.z))
            var best: (s: Float, o: [String: Any])?
            for f in gasiteFoi {
                guard let t = f["t"] as? [Double], let d = f["d"] as? [Double] else { continue }
                let p = SIMD3<Float>(Float(t[12]), c.y, Float(t[14])), n = SIMD3<Float>(Float(t[8]), 0, Float(t[10]))
                guard simd_length(n) > 0.1, abs(dot(simd_normalize(n), uz)) < 0.45 else { continue }
                let dz = dot(p - c, uz), dx = dot(p - c, ux)
                guard abs(dz) > 0.12, abs(dz) < 1.3, abs(dx) < u.dimensions.x / 2 + 0.25 else { continue }
                let scor = abs(abs(dx) - u.dimensions.x / 2) + abs(abs(dz) - Float(d[0]) / 2)
                if best == nil || scor < best!.s {
                    best = (scor, ["sens": dz > 0 ? 1 : -1, "balama": dx > 0 ? 1 : -1, "foaie": min(max(d[0], 0.5), 1.2)])
                }
            }
            return best?.o ?? [:]
        }
        let usi: [[String: Any]] = s.doors.map { u in
            var o = suprafata(u)
            if case .door(let deschisa) = u.category, deschisa { o["deschisa"] = true }
            o.merge(foaia(u)) { a, _ in a }
            return o
        }
        var geamuri: [[String: Any]] = []
        for g in gasiteGeam where !geamuri.contains(where: { aproape(poz($0), poz(g), 0.4) }) { geamuri.append(g) }
        let langaUsi = s.doors.map { $0.transform.columns.3 } + s.openings.map { $0.transform.columns.3 }
        let dulapCunoscut = s.objects.filter { $0.category == .storage }.map { $0.transform.columns.3 }
        let podea = s.walls.map { $0.transform.columns.3.y - $0.dimensions.y / 2 }.min() ?? 0
        func normala(_ o: [String: Any]) -> SIMD3<Float> {
            let t = o["t"] as? [Double] ?? []
            return t.count == 16 ? SIMD3(Float(t[8]), Float(t[9]), Float(t[10])) : .zero
        }
        // a built-in wardrobe door lies in a wall: parallel to it, at most 12 cm away, inside its length
        func peUnPerete(_ o: [String: Any]) -> Bool {
            let p = poz(o), n = normala(o)
            return s.walls.contains { w in
                let wn = SIMD3<Float>(w.transform.columns.2.x, w.transform.columns.2.y, w.transform.columns.2.z)
                let wc = SIMD3<Float>(w.transform.columns.3.x, w.transform.columns.3.y, w.transform.columns.3.z)
                let wx = SIMD3<Float>(w.transform.columns.0.x, w.transform.columns.0.y, w.transform.columns.0.z)
                return abs(dot(wn, n)) > 0.95 && abs(dot(p - wc, wn)) < 0.12 && abs(dot(p - wc, wx)) < w.dimensions.x / 2
            }
        }
        // LiDAR windows RoomPlan did not draw: sloped / roof ones above 1 m, and upright ones away from RoomPlan's
        // windows, doors and openings (and not a TV screen)
        let golurile = (s.windows + s.doors + s.openings).map { ($0.transform.columns.3, $0.dimensions.x) }
        let ecrane = s.objects.filter { $0.category == .television }.map { $0.transform.columns.3 }
        func latime(_ o: [String: Any]) -> Float { Float((o["d"] as? [Double])?.first ?? 0) }
        geamuri = geamuri.filter { g in
            let p = poz(g), n = normala(g)
            if n.y < -0.35 { return p.y - podea > 1.0 }
            if abs(n.y) > 0.35 || latime(g) < 0.4 { return false }
            if ecrane.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 0.6) }) { return false }
            return !golurile.contains { c, w in
                simd_length(SIMD2(c.x - p.x, c.z - p.z)) < w / 2 + latime(g) / 2 + 0.2
            }
        }
        var dulapuri: [[String: Any]] = []
        for d in gasiteDulap {
            let p = poz(d)
            if !peUnPerete(d) { continue }
            if langaUsi.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 0.5) }) { continue }
            if dulapCunoscut.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 0.3) }) { continue }
            if dulapuri.contains(where: { aproape(poz($0), p, 0.4) }) { continue }
            dulapuri.append(d)
        }
        // what the image recognition found, plus the stair holes from LiDAR: floor things stand on the floor; a monitor
        // where RoomPlan already has a TV, or stairs where RoomPlan has stairs, are the same thing
        let tv = s.objects.filter { $0.category == .television }.map { $0.transform.columns.3 }
        let scariRP = s.objects.filter { $0.category == .stairs }.map { $0.transform.columns.3 }
        var rec: [[String: Any]] = []
        for var o in recunoscute.map(inPlan) + gasiteScari {
            guard var t = o["t"] as? [Double], let dd = o["d"] as? [Double], let fel = o["c"] as? String else { continue }
            let p = SIMD3<Float>(Float(t[12]), Float(t[13]), Float(t[14]))
            if fel == "monitor", tv.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 0.45) }) { continue }
            // the opening measured from the LiDAR mesh stays (it has the real size); Apple's stairs then is only its top step
            if fel == "stairs", scariRP.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 1.0) }) { continue }
            if ["desk", "builtin", "shower", "stairs", "plant", "lamp"].contains(fel) { t[13] = Double(podea) + dd[1] / 2 }
            if fel == "railing" { t[13] = max(t[13], Double(podea) + dd[1] / 2) }
            o["t"] = t
            if rec.contains(where: { ($0["c"] as? String) == fel && aproape(poz($0), poz(o), fel == "golscara" ? 1.0 : 0.4) }) { continue }
            rec.append(o)
        }
        rec = Export.unite(rec)
        return [
            "v": 1,
            "recunoscute": rec,
            "geamuri_acoperis": geamuri,
            "diag": [
                "app": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "",
                "camere": camere.map { ["plase": $0.gasite.plase, "clasificate": $0.gasite.clasificate, "fete": $0.gasite.fete,
                                        "geam": $0.gasite.feteGeam, "usa": $0.gasite.feteUsa,
                                        "g": $0.gasite.geamuri.count, "d": $0.gasite.dulapuri.count, "s": $0.gasite.scari.count, "f": $0.gasite.foi.count] },
                "usi_vazute": usi.filter { $0["sens"] != nil }.count,
                "ai": diagAi,
                "aliniere": aliniere,
            ],
            "dulapuri": dulapuri,
            "pereti": s.walls.map(suprafata),
            "usi": usi,
            "ferestre": s.windows.map(suprafata),
            "deschideri": s.openings.map(suprafata),
            "obiecte": obiecte,
            "podele": s.floors.map { ["pc": colturi($0)] },
            "camere": camereOut,
        ]
    }

    static func lista(_ t: simd_float4x4) -> [Double] {
        [t.columns.0, t.columns.1, t.columns.2, t.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
    }

    /// Sightings of the same thing split in pieces: joined. Monitors / plants / desks / showers / wardrobes within their
    /// radius become one (the most seen keeps its place). All stairs pieces (and the stair hole) become one stair hole
    /// along their main direction; railing pieces near it become one railing on its long side.
    static func unite(_ rec: [[String: Any]]) -> [[String: Any]] {
        func p(_ o: [String: Any]) -> SIMD2<Float> { let t = o["t"] as! [Double]; return SIMD2(Float(t[12]), Float(t[14])) }
        func n(_ o: [String: Any]) -> Int { o["n"] as? Int ?? 1 }
        let raza: [String: Float] = ["monitor": 0.35, "plant": 0.5, "desk": 1.0, "shower": 1.3, "builtin": 0.7, "thermostat": 0.3, "lamp": 0.5]
        var out: [[String: Any]] = []
        for o in rec.sorted(by: { n($0) > n($1) }) {
            guard let c = o["c"] as? String, c != "stairs", c != "golscara", c != "railing" else { continue }
            if out.contains(where: { ($0["c"] as? String) == c && simd_distance(p($0), p(o)) < (raza[c] ?? 0.5) }) { continue }
            out.append(o)
        }
        let scari = rec.filter { ["stairs", "golscara"].contains($0["c"] as? String ?? "") }
        guard !scari.isEmpty, let t0 = scari.first?["t"] as? [Double] else { return out }
        // the stair hole: the biggest group of stairs pieces (within 2.5 m of each other)
        var grup = [scari.max(by: { n($0) < n($1) })!]
        var schimbat = true
        while schimbat {
            schimbat = false
            for o in scari where !grup.contains(where: { NSDictionary(dictionary: $0).isEqual(to: o) }) && grup.contains(where: { simd_distance(p($0), p(o)) < 2.5 }) {
                grup.append(o); schimbat = true
            }
        }
        let gol = grup.first { ($0["c"] as? String) == "golscara" }
        var pts = grup.map(p)
        if pts.count == 1 { pts.append(pts[0] + SIMD2(0, 0.01)) }
        let mid = pts.reduce(SIMD2<Float>(0, 0), +) / Float(pts.count)
        var sxx: Float = 0, szz: Float = 0, sxz: Float = 0
        for q in pts { let d = q - mid; sxx += d.x * d.x; szz += d.y * d.y; sxz += d.x * d.y }
        let ung = 0.5 * atan2(2 * sxz, sxx - szz)
        let lung = SIMD2<Float>(cos(ung), sin(ung)), lat = SIMD2<Float>(-sin(ung), cos(ung))
        let ls = pts.map { dot($0 - mid, lung) }
        let l = max(2.2, min(4.0, (ls.max()! - ls.min()!) + 1.0)), w: Float = 1.0
        var g: [String: Any] = gol ?? [:]
        if gol == nil {
            let jos = t0[13] - 2.6 / 2 + 0.45
            g = ["c": "golscara", "q": 1, "n": grup.reduce(0) { $0 + n($1) },
                 "t": [lat.x, 0, lat.y, 0, 0, 1, 0, 0, lung.x, 0, lung.y, 0, mid.x, Float(jos), mid.y, 1].map(Double.init), "d": [Double(w), 0.9, Double(l)]]
        }
        out.append(g)
        // railing: the pieces near the hole become one railing along its long side nearest to them
        let bal = rec.filter { ($0["c"] as? String) == "railing" }
        if let gt = g["t"] as? [Double], let gd = g["d"] as? [Double], !bal.isEmpty {
            let gc = SIMD2(Float(gt[12]), Float(gt[14])), gx = SIMD2(Float(gt[0]), Float(gt[2])), gz = SIMD2(Float(gt[8]), Float(gt[10]))
            let aproape = bal.filter { simd_distance(p($0), gc) < Float(gd[2]) / 2 + 1.2 }
            if !aproape.isEmpty {
                let parte: Float = aproape.map { dot(p($0) - gc, gx) }.reduce(0, +) >= 0 ? 1 : -1
                let c = gc + gx * (parte * Float(gd[0]) / 2)
                out.append(["c": "railing", "q": 1, "n": aproape.reduce(0) { $0 + n($1) },
                            "t": [gz.x, 0, gz.y, 0, 0, 1, 0, 0, -gx.x * parte, 0, -gx.y * parte, 0, c.x, Float(gt[13]), c.y, 1].map(Double.init),
                            "d": [gd[2], 0.95, 0.05]])
            }
        }
        return out
    }

    /// The middle of a room at floor height (for its name on the plan).
    static func centru(_ r: CapturedRoom) -> [Double] {
        let p = (r.floors.isEmpty ? r.walls : r.floors).map { $0.transform.columns.3 }
        guard !p.isEmpty else { return [0, 0, 0] }
        let x = p.map(\.x).reduce(0, +) / Float(p.count)
        let z = p.map(\.z).reduce(0, +) / Float(p.count)
        let jos = r.walls.map { $0.transform.columns.3.y - $0.dimensions.y / 2 }.min()
            ?? r.floors.first?.transform.columns.3.y ?? 0
        return [Double(x), Double(jos), Double(z)]
    }

    static func nume(_ c: CapturedRoom.Object.Category) -> String {
        switch c {
        case .storage: "storage"
        case .refrigerator: "refrigerator"
        case .stove: "stove"
        case .bed: "bed"
        case .sink: "sink"
        case .washerDryer: "washerDryer"
        case .toilet: "toilet"
        case .bathtub: "bathtub"
        case .oven: "oven"
        case .dishwasher: "dishwasher"
        case .table: "table"
        case .sofa: "sofa"
        case .chair: "chair"
        case .fireplace: "fireplace"
        case .television: "television"
        case .stairs: "stairs"
        @unknown default: "obiect"
        }
    }
}
