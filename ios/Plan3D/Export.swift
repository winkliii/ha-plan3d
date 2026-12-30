import Foundation
import RoomPlan
import simd

/// CapturedStructure → the small JSON the Home Assistant integration keeps (format v1).
enum Export {
    static func plan(_ camere: [CameraScanata]) async throws -> [String: Any] {
        let builder = StructureBuilder(options: [.beautifyObjects])
        let s = try await builder.capturedStructure(from: camere.map(\.camera))

        func m(_ t: simd_float4x4) -> [Double] {
            [t.columns.0, t.columns.1, t.columns.2, t.columns.3].flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
        }
        func d(_ v: simd_float3) -> [Double] { [Double(v.x), Double(v.y), Double(v.z)] }
        func suprafata(_ x: CapturedRoom.Surface) -> [String: Any] { ["t": m(x.transform), "d": d(x.dimensions)] }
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
            ["t": m(o.transform), "d": d(o.dimensions), "c": nume(o.category)]
        }
        // Room names: StructureBuilder keeps the order of the rooms it was given.
        let camereOut: [[String: Any]] = s.rooms.enumerated().map { i, r in
            let n = i < camere.count ? camere[i].nume : "Camera \(i + 1)"
            return ["nume": n, "c": centru(r)]
        }
        return [
            "v": 1,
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
