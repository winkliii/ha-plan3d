import ARKit
import SceneKit
import SwiftUI

/// What the LiDAR mesh finds that RoomPlan does not model: roof windows (glass on a sloped / downward-facing surface)
/// and built-in wardrobe doors (door-classified patches on a wall, kept later only where RoomPlan has no door).
struct Gasite {
    var geamuri: [[String: Any]] = []   // {"t": 16 numbers, "d": [w, h, 0.05]} — z axis = into the room
    var dulapuri: [[String: Any]] = []
    /// Stair holes: the steps going down, seen below the floor level ({"c": "golscara", "t", "d"}).
    var scari: [[String: Any]] = []
    /// Door leaves seen by LiDAR (door-classified patches, upright, door-sized): an open leaf says where the door opens.
    var foi: [[String: Any]] = []
    /// What the phone saw, sent with the plan to check the detection on real data.
    var plase = 0, clasificate = 0, fete = 0, feteGeam = 0, feteUsa = 0
}

enum Detalii {
    static var merge: Bool { ARWorldTrackingConfiguration.supportsSceneReconstruction(.meshWithClassification) }

    /// Switch the shared session to mesh + classification without resetting tracking (same coordinates as RoomPlan).
    static func porneste(_ s: ARSession) {
        guard merge else { return }
        let c = ARWorldTrackingConfiguration()
        c.sceneReconstruction = .meshWithClassification
        c.planeDetection = [.horizontal, .vertical]
        c.environmentTexturing = .none
        s.run(c, options: [])
    }

    private struct Fata { let c: SIMD3<Float>; let n: SIMD3<Float>; let a: Float }

    /// Looks at all mesh anchors of the session and returns the clusters found.
    static func analizeaza(_ s: ARSession) -> Gasite {
        guard let anchors = s.currentFrame?.anchors.compactMap({ $0 as? ARMeshAnchor }), !anchors.isEmpty else { return Gasite() }
        var geam: [Fata] = [], usa: [Fata] = [], suseste: [Fata] = [], drepte: [Fata] = []
        var diag = Gasite()
        diag.plase = anchors.count
        for a in anchors {
            let g = a.geometry
            diag.fete += g.faces.count
            guard let cls = g.classification else { continue }
            diag.clasificate += 1
            let m = a.transform
            for f in 0..<g.faces.count {
                let k = g.clasa(cls, f)
                // every surface facing up (floor, steps), for the stair hole
                if k == .floor || k == .none {
                    let ix = g.indici(f)
                    let p = ix.map { i -> SIMD3<Float> in
                        let v = g.varf(i); let w = m * SIMD4<Float>(v.x, v.y, v.z, 1); return SIMD3(w.x, w.y, w.z)
                    }
                    let cr = cross(p[1] - p[0], p[2] - p[0]), len = simd_length(cr)
                    if len > 1e-6, cr.y / len > 0.85 { suseste.append(Fata(c: (p[0] + p[1] + p[2]) / 3, n: cr / len, a: len / 2)) }
                    // upright, unclassified surfaces (railing, balusters) for the railing around the stair hole
                    else if k == .none, len > 1e-6, abs(cr.y / len) < 0.35 { drepte.append(Fata(c: (p[0] + p[1] + p[2]) / 3, n: cr / len, a: len / 2)) }
                }
                guard k == .window || k == .door else { continue }
                if k == .window { diag.feteGeam += 1 } else { diag.feteUsa += 1 }
                let ix = g.indici(f)
                let p = ix.map { i -> SIMD3<Float> in
                    let v = g.varf(i)
                    let w = m * SIMD4<Float>(v.x, v.y, v.z, 1)
                    return SIMD3(w.x, w.y, w.z)
                }
                let cr = cross(p[1] - p[0], p[2] - p[0])
                let len = simd_length(cr)
                guard len > 1e-6 else { continue }
                let n = cr / len, c = (p[0] + p[1] + p[2]) / 3, ar = len / 2
                // every window surface, any tilt: RoomPlan misses windows in sloped attic walls and roofs
                if k == .window { geam.append(Fata(c: c, n: n, a: ar)) }
                if k == .door, abs(n.y) < 0.3 { usa.append(Fata(c: c, n: n, a: ar)) }
            }
        }
        var out = diag
        for g in grupuri(geam) where g.a >= 0.12 { if let o = cutie(g.f, minW: 0.3, minH: 0.3) { out.geamuri.append(o) } }
        for g in grupuri(usa) where g.a >= 0.5 { if let o = cutie(g.f, minW: 0.4, minH: 1.0) { out.dulapuri.append(o) } }
        if let o = golScara(suseste, drepte) { out.scari.append(o) }
        for g in grupuri(usa) where g.a >= 0.3 {
            if let o = cutie(g.f, minW: 0.35, minH: 1.3), let d = o["d"] as? [Double], d[0] <= 1.3 { out.foi.append(o) }
        }
        return out
    }

    /// The floor = the height with the most upward surface; steps = upward surfaces 15 cm to 3.5 m below it, joined on
    /// a 15 cm grid seen from above. The biggest such patch (at least 0.4 m²) is the hole of the stairs going down.
    private static func golScara(_ f: [Fata], _ drepte: [Fata] = []) -> [String: Any]? {
        guard f.count > 50 else { return nil }
        var hist: [Int: Float] = [:]
        for x in f { hist[Int((x.c.y / 0.05).rounded()), default: 0] += x.a }
        guard let podea = hist.max(by: { $0.value < $1.value }).map({ Float($0.key) * 0.05 }) else { return nil }
        let trepte = f.filter { $0.c.y < podea - 0.15 && $0.c.y > podea - 3.5 }
        guard !trepte.isEmpty else { return nil }
        let pas: Float = 0.15
        var celule: [SIMD2<Int32>: [Int]] = [:]
        for (i, x) in trepte.enumerated() {
            celule[SIMD2(Int32((x.c.x / pas).rounded(.down)), Int32((x.c.z / pas).rounded(.down))), default: []].append(i)
        }
        var vazut = Set<SIMD2<Int32>>(), best: [Int] = [], bestA: Float = 0
        for start in celule.keys where !vazut.contains(start) {
            var coada = [start], membri: [Int] = []
            vazut.insert(start)
            while let k = coada.popLast() {
                membri += celule[k] ?? []
                for dx in -1...1 { for dz in -1...1 {
                    let v = k &+ SIMD2<Int32>(Int32(dx), Int32(dz))
                    if celule[v] != nil, !vazut.contains(v) { vazut.insert(v); coada.append(v) }
                } }
            }
            let a = membri.reduce(Float(0)) { $0 + trepte[$1].a }
            if a > bestA { bestA = a; best = membri }
        }
        guard bestA >= 0.4 else { return nil }
        // the opening itself: from the steps seen below, grow over the floor cells with no floor surface,
        // up to the floor around it (the steps alone gave a too small piece: 0.6 × 1.2 m on 31.12)
        var pts = best.map { SIMD2<Float>(trepte[$0].c.x, trepte[$0].c.z) }
        let g: Float = 0.1
        let cel = { (p: SIMD2<Float>) in SIMD2<Int32>(Int32((p.x / g).rounded(.down)), Int32((p.y / g).rounded(.down))) }
        let plin = Set(f.filter { abs($0.c.y - podea) < 0.06 }.map { cel(SIMD2($0.c.x, $0.c.z)) })
        let mijloc = pts.reduce(SIMD2<Float>(0, 0), +) / Float(pts.count)
        var gol = Set(pts.map(cel)).subtracting(plin), coadaG = Array(gol), depasit = false
        while let k = coadaG.popLast(), !depasit {
            for (dx, dz) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let v = k &+ SIMD2<Int32>(Int32(dx), Int32(dz))
                guard !gol.contains(v), !plin.contains(v) else { continue }
                let c = SIMD2<Float>((Float(v.x) + 0.5) * g, (Float(v.y) + 0.5) * g)
                if simd_distance(c, mijloc) > 2.6 { continue }
                gol.insert(v); coadaG.append(v)
                if gol.count > 900 { depasit = true; break }   // no floor around it (not scanned): keep the steps only
            }
        }
        if !depasit && gol.count >= 10 {
            pts += gol.map { SIMD2<Float>((Float($0.x) + 0.5) * g, (Float($0.y) + 0.5) * g) }
        }
        // the rectangle from above: main direction of the patch (the run of the stairs)
        let mid = pts.reduce(SIMD2<Float>(0, 0), +) / Float(pts.count)
        var sxx: Float = 0, szz: Float = 0, sxz: Float = 0
        for p in pts { let d = p - mid; sxx += d.x * d.x; szz += d.y * d.y; sxz += d.x * d.y }
        let ung = 0.5 * atan2(2 * sxz, sxx - szz)
        let lung = SIMD2<Float>(cos(ung), sin(ung)), lat = SIMD2<Float>(-sin(ung), cos(ung))
        func marg(_ a: [Float]) -> (Float, Float) { let s = a.sorted(), k = Int(Float(s.count) * 0.03); return (s[k], s[s.count - 1 - k]) }
        let (l0, l1) = marg(pts.map { dot($0 - mid, lung) }), (w0, w1) = marg(pts.map { dot($0 - mid, lat) })
        let l = l1 - l0 + 0.1, w = w1 - w0 + 0.1
        guard w >= 0.6, l >= 0.8, w < 3.2, l < 5.5 else { return nil }
        let c = mid + lung * ((l0 + l1) / 2) + lat * ((w0 + w1) / 2)
        // x = across the stairs (width), z = along them (length), at floor height + half the railing
        let t: [Double] = [lat.x, 0, lat.y, 0, 0, 1, 0, 0, lung.x, 0, lung.y, 0, c.x, podea + 0.45, c.y, 1].map(Double.init)
        // railing: on each edge of the opening (−x, +x, −z, +z), how much of its length has upright surfaces
        // 10 cm … 1.15 m above the floor within 25 cm of the edge; covered over 35 % = railing on that edge
        var bal: [Int] = []
        let joase = drepte.filter { $0.c.y > podea + 0.1 && $0.c.y < podea + 1.15 }
        for (i, (ax, semn)) in [(lat, Float(-1)), (lat, Float(1)), (lung, Float(-1)), (lung, Float(1))].enumerated() {
            let lungMargine = ax == lat ? l : w, alt = ax == lat ? lung : lat, dist = (ax == lat ? w : l) / 2
            var benzi = Set<Int>()
            for x in joase {
                let d = SIMD2(x.c.x, x.c.z) - c
                guard abs(dot(d, ax) - semn * dist) < 0.25 else { continue }
                let u = dot(d, alt)
                guard abs(u) < lungMargine / 2 else { continue }
                benzi.insert(Int(((u + lungMargine / 2) / 0.1).rounded(.down)))
            }
            if Float(benzi.count) * 0.1 > 0.35 * lungMargine { bal.append(i) }
        }
        return ["c": "golscara", "t": t, "d": [Double(w), 0.9, Double(l)], "q": 1, "bal": bal]
    }

    /// Connected patches on a 12 cm grid, split by facing direction.
    private static func grupuri(_ fete: [Fata]) -> [(f: [Fata], a: Float)] {
        let pas: Float = 0.12
        var celule: [SIMD3<Int32>: [Int]] = [:]
        for (i, f) in fete.enumerated() {
            let k = SIMD3<Int32>(Int32((f.c.x / pas).rounded(.down)), Int32((f.c.y / pas).rounded(.down)), Int32((f.c.z / pas).rounded(.down)))
            celule[k, default: []].append(i)
        }
        var vazut = Set<SIMD3<Int32>>(), out: [(f: [Fata], a: Float)] = []
        for start in celule.keys where !vazut.contains(start) {
            var coada = [start], membri: [Int] = []
            vazut.insert(start)
            while let k = coada.popLast() {
                membri += celule[k] ?? []
                for dx in -1...1 { for dy in -1...1 { for dz in -1...1 {
                    let v = k &+ SIMD3<Int32>(Int32(dx), Int32(dy), Int32(dz))
                    if celule[v] != nil, !vazut.contains(v) { vazut.insert(v); coada.append(v) }
                } } }
            }
            // split by normal direction (two sides of a corner are two wardrobes, not one)
            var parti: [(n: SIMD3<Float>, f: [Fata])] = []
            for i in membri {
                let f = fete[i]
                if let j = parti.firstIndex(where: { dot($0.n, f.n) > 0.8 }) { parti[j].f.append(f) } else { parti.append((f.n, [f])) }
            }
            for p in parti { out.append((p.f, p.f.reduce(0) { $0 + $1.a })) }
        }
        return out
    }

    /// The rectangle a patch covers, as a transform (x along, y up the surface, z = normal into the room) + size.
    private static func cutie(_ f: [Fata], minW: Float, minH: Float) -> [String: Any]? {
        var n = f.reduce(SIMD3<Float>(0, 0, 0)) { $0 + $1.n * $1.a }
        guard simd_length(n) > 1e-6 else { return nil }
        n = simd_normalize(n)
        let sus = SIMD3<Float>(0, 1, 0)
        var u = cross(sus, n)
        if simd_length(u) < 1e-3 { u = SIMD3(1, 0, 0) }
        u = simd_normalize(u)
        let v = simd_normalize(cross(n, u))
        let us = f.map { dot($0.c, u) }, vs = f.map { dot($0.c, v) }, ns = f.map { dot($0.c, n) }
        // ignore stray 5 % at each end
        func marg(_ a: [Float]) -> (Float, Float) {
            let s = a.sorted(), k = Int(Float(s.count) * 0.05)
            return (s[k], s[s.count - 1 - k])
        }
        let (u0, u1) = marg(us), (v0, v1) = marg(vs)
        let w = u1 - u0 + 0.1, h = v1 - v0 + 0.1
        guard w >= minW, h >= minH, w < 4, h < 3 else { return nil }
        let nm = ns.reduce(0, +) / Float(ns.count)
        let c = u * ((u0 + u1) / 2) + v * ((v0 + v1) / 2) + n * nm
        let t: [Double] = [u.x, u.y, u.z, 0, v.x, v.y, v.z, 0, n.x, n.y, n.z, 0, c.x, c.y, c.z, 1].map(Double.init)
        return ["t": t, "d": [Double(w), Double(h), 0.05]]
    }
}

private extension ARMeshGeometry {
    func varf(_ i: Int) -> SIMD3<Float> {
        let p = vertices.buffer.contents().advanced(by: vertices.offset + vertices.stride * i)
        let f = p.assumingMemoryBound(to: Float.self)
        return SIMD3(f[0], f[1], f[2])
    }

    func indici(_ f: Int) -> [Int] {
        let n = faces.indexCountPerPrimitive, b = faces.bytesPerIndex
        let p = faces.buffer.contents().advanced(by: f * n * b)
        return (0..<n).map { k in
            b == 4 ? Int(p.advanced(by: k * b).assumingMemoryBound(to: UInt32.self).pointee)
                : Int(p.advanced(by: k * b).assumingMemoryBound(to: UInt16.self).pointee)
        }
    }

    func clasa(_ s: ARGeometrySource, _ f: Int) -> ARMeshClassification {
        let v = s.buffer.contents().advanced(by: s.offset + s.stride * f).assumingMemoryBound(to: UInt8.self).pointee
        return ARMeshClassification(rawValue: Int(v)) ?? .none
    }
}

/// Camera view on the shared session, with the mesh drawn as a light wireframe (windows blue, doors green).
struct EcranDetalii: UIViewRepresentable {
    let sesiune: ARSession

    func makeCoordinator() -> Coord { Coord() }

    func makeUIView(context: Context) -> ARSCNView {
        let v = ARSCNView(frame: .zero)
        v.session = sesiune
        v.delegate = context.coordinator
        v.automaticallyUpdatesLighting = true
        Detalii.porneste(sesiune)
        return v
    }

    func updateUIView(_ v: ARSCNView, context: Context) {}

    final class Coord: NSObject, ARSCNViewDelegate {
        func renderer(_ r: SCNSceneRenderer, nodeFor anchor: ARAnchor) -> SCNNode? {
            guard let m = anchor as? ARMeshAnchor else { return nil }
            return SCNNode(geometry: Self.geometrie(m.geometry))
        }

        func renderer(_ r: SCNSceneRenderer, didUpdate node: SCNNode, for anchor: ARAnchor) {
            guard let m = anchor as? ARMeshAnchor else { return }
            node.geometry = Self.geometrie(m.geometry)
        }

        static func geometrie(_ g: ARMeshGeometry) -> SCNGeometry {
            let vs = SCNGeometrySource(buffer: g.vertices.buffer, vertexFormat: g.vertices.format, semantic: .vertex,
                                       vertexCount: g.vertices.count, dataOffset: g.vertices.offset, dataStride: g.vertices.stride)
            let data = Data(bytes: g.faces.buffer.contents(), count: g.faces.count * g.faces.indexCountPerPrimitive * g.faces.bytesPerIndex)
            let el = SCNGeometryElement(data: data, primitiveType: .triangles, primitiveCount: g.faces.count, bytesPerIndex: g.faces.bytesPerIndex)
            let geo = SCNGeometry(sources: [vs], elements: [el])
            let mat = SCNMaterial()
            mat.fillMode = .lines
            mat.diffuse.contents = UIColor(white: 1, alpha: 0.35)
            mat.isDoubleSided = true
            geo.materials = [mat]
            return geo
        }
    }
}
