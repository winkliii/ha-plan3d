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

        let usi: [[String: Any]] = s.doors.map { u in
            var o = suprafata(u)
            if case .door(let deschisa) = u.category, deschisa { o["deschisa"] = true }
            return o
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
        var geamuri: [[String: Any]] = []
        for g in camere.flatMap(\.gasite.geamuri) where !geamuri.contains(where: { aproape(poz($0), poz(g), 0.4) }) { geamuri.append(g) }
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
        for d in camere.flatMap(\.gasite.dulapuri) {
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
        for var o in recunoscute + camere.flatMap(\.gasite.scari) {
            guard var t = o["t"] as? [Double], let dd = o["d"] as? [Double], let fel = o["c"] as? String else { continue }
            let p = SIMD3<Float>(Float(t[12]), Float(t[13]), Float(t[14]))
            if fel == "monitor", tv.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 0.45) }) { continue }
            if fel == "stairs" || fel == "golscara", scariRP.contains(where: { aproape(SIMD3($0.x, $0.y, $0.z), p, 1.0) }) { continue }
            if ["desk", "builtin", "shower", "stairs", "plant", "lamp"].contains(fel) { t[13] = Double(podea) + dd[1] / 2 }
            if fel == "railing" { t[13] = max(t[13], Double(podea) + dd[1] / 2) }
            o["t"] = t
            if rec.contains(where: { ($0["c"] as? String) == fel && aproape(poz($0), poz(o), fel == "golscara" ? 1.0 : 0.4) }) { continue }
            rec.append(o)
        }
        return [
            "v": 1,
            "recunoscute": rec,
            "geamuri_acoperis": geamuri,
            "diag": [
                "app": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "",
                "camere": camere.map { ["plase": $0.gasite.plase, "clasificate": $0.gasite.clasificate, "fete": $0.gasite.fete,
                                        "geam": $0.gasite.feteGeam, "usa": $0.gasite.feteUsa,
                                        "g": $0.gasite.geamuri.count, "d": $0.gasite.dulapuri.count, "s": $0.gasite.scari.count] },
                "ai": diagAi,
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
