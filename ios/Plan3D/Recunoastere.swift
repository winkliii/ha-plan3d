import ARKit
import Vision

/// On-device recognition of what RoomPlan does not know (monitors, shower, thermostat, desk, built-in wardrobe,
/// stairs, railing, plants), with Apple's own image classifier (Vision, no download, no internet).
/// About once a second, while scanning, it classifies the camera picture in overlapping pieces; a piece recognised
/// with high confidence is placed in the room with a LiDAR raycast from its centre. A thing goes into the plan only
/// when it was seen in several different moments at the same place, so one wrong guess does not show up.
final class Recunoastere {
    /// Vision label → plan kind, and the confidence a piece needs.
    static let etichete: [String: (fel: String, prag: Float)] = [
        "computer_monitor": ("monitor", 0.55),
        "shower": ("shower", 0.5),
        "thermostat": ("thermostat", 0.5),
        "desk": ("desk", 0.55),
        "closet": ("builtin", 0.5),
        "stairs": ("stairs", 0.55),
        "fence": ("railing", 0.5),
        "decorative_plant": ("plant", 0.6),
        "plant": ("plant", 0.65),
        "lamp": ("lamp", 0.6),
    ]
    /// How far apart two sightings of the same thing may be (m), and how many distinct moments make it real.
    static let raza: [String: Float] = ["railing": 0.9, "stairs": 1.0, "shower": 0.6, "builtin": 0.7, "desk": 0.6]
    static let minVazut = 3

    struct Gasit {
        var fel: String
        var p: SIMD3<Float>
        var spre: SIMD3<Float>      // horizontal direction toward where it was seen from (its front)
        var n = 0                   // distinct moments it was seen
        var incredere: Float = 0    // best confidence
        var ultim: TimeInterval = 0
    }

    private let sesiune: ARSession
    private let coada = DispatchQueue(label: "plan3d.recunoastere", qos: .utility)
    private var timer: Timer?
    private var ocupat = false
    private var ultimCadru: TimeInterval = 0
    private let blocare = NSLock()
    private var gasite: [Gasit] = []
    private(set) var cadre = 0

    init(sesiune: ARSession) { self.sesiune = sesiune }

    func porneste() {
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 0.9, repeats: true) { [weak self] _ in self?.tic() }
    }

    func opreste() { timer?.invalidate(); timer = nil }

    /// The things seen often enough, as plan objects: {"c", "t", "d", "q", "n"}.
    func rezultat() -> [[String: Any]] {
        blocare.lock(); defer { blocare.unlock() }
        return gasite.filter { $0.n >= Self.minVazut }.map { g in
            let z = simd_length(g.spre) > 1e-3 ? simd_normalize(g.spre) : SIMD3<Float>(0, 0, 1)
            let x = simd_normalize(cross(SIMD3<Float>(0, 1, 0), z))
            let t: [Double] = [x.x, 0, x.z, 0, 0, 1, 0, 0, z.x, 0, z.z, 0, g.p.x, g.p.y, g.p.z, 1].map(Double.init)
            let d = Self.marimi[g.fel] ?? [0.5, 0.5, 0.5]
            return ["c": g.fel, "t": t, "d": d, "q": g.incredere >= 0.8 ? 2 : (g.incredere >= 0.6 ? 1 : 0), "n": g.n]
        }
    }

    /// What it saw at all (for checking on real data): kind → [moments, candidates].
    func diag() -> [String: Any] {
        blocare.lock(); defer { blocare.unlock() }
        var o: [String: Any] = ["cadre": cadre]
        for g in gasite { o[g.fel] = ((o[g.fel] as? Int) ?? 0) + (g.n >= Self.minVazut ? 1 : 0) }
        o["candidati"] = gasite.count
        return o
    }

    static let marimi: [String: [Double]] = [
        "monitor": [0.6, 0.45, 0.2], "shower": [0.9, 2.0, 0.9], "thermostat": [0.09, 0.09, 0.03], "desk": [1.4, 0.75, 0.7],
        "builtin": [1.2, 2.4, 0.6], "stairs": [1.0, 2.6, 2.6], "railing": [1.5, 0.95, 0.05], "plant": [0.4, 1.0, 0.4],
        "lamp": [0.35, 1.5, 0.35],
    ]

    private func tic() {
        guard !ocupat, let f = sesiune.currentFrame, f.timestamp - ultimCadru > 0.6,
              case .normal = f.camera.trackingState else { return }
        ultimCadru = f.timestamp
        ocupat = true
        let imagine = f.capturedImage, cam = f.camera.transform, timp = f.timestamp
        coada.async { [weak self] in
            defer { DispatchQueue.main.async { self?.ocupat = false } }
            self?.analizeaza(imagine, cadru: f, cam: cam, timp: timp)
        }
    }

    /// The whole picture plus a 3 × 3 grid of half-size pieces (they overlap), in portrait orientation.
    private func analizeaza(_ img: CVPixelBuffer, cadru f: ARFrame, cam: simd_float4x4, timp: TimeInterval) {
        var bucati: [CGRect] = [CGRect(x: 0, y: 0, width: 1, height: 1)]
        for i in 0..<3 { for j in 0..<3 { bucati.append(CGRect(x: Double(i) * 0.25, y: Double(j) * 0.25, width: 0.5, height: 0.5)) } }
        let cereri = bucati.map { r -> VNClassifyImageRequest in
            let q = VNClassifyImageRequest()
            q.regionOfInterest = r
            return q
        }
        let h = VNImageRequestHandler(cvPixelBuffer: img, orientation: .right, options: [:])
        guard (try? h.perform(cereri)) != nil else { return }
        blocare.lock(); cadre += 1; blocare.unlock()
        let camPoz = SIMD3<Float>(cam.columns.3.x, cam.columns.3.y, cam.columns.3.z)
        var vazuteAcum = Set<Int>()
        for (k, q) in cereri.enumerated() {
            // the whole picture only confirms things (it has no place); pieces place them
            guard k > 0, let rez = q.results else { continue }
            for o in rez.prefix(5) {
                guard let e = Self.etichete[o.identifier], o.confidence >= e.prag else { continue }
                let r = bucati[k]
                // Vision: portrait picture, origin bottom-left → camera image: landscape, origin top-left
                let cx = Double(r.midX), cy = Double(r.midY)
                let punct = CGPoint(x: 1 - cy, y: 1 - cx)
                let query = f.raycastQuery(from: punct, allowing: .estimatedPlane, alignment: .any)
                guard let hit = sesiune.raycast(query).first else { continue }
                let p = SIMD3<Float>(hit.worldTransform.columns.3.x, hit.worldTransform.columns.3.y, hit.worldTransform.columns.3.z)
                guard simd_distance(p, camPoz) < 6 else { continue }
                var spre = camPoz - p
                spre.y = 0
                if let i = adauga(e.fel, p, spre, o.confidence, timp) { vazuteAcum.insert(i) }
            }
        }
    }

    /// Joins a sighting with an earlier one of the same kind nearby (one count per moment), or starts a new one.
    private func adauga(_ fel: String, _ p: SIMD3<Float>, _ spre: SIMD3<Float>, _ c: Float, _ timp: TimeInterval) -> Int? {
        blocare.lock(); defer { blocare.unlock() }
        let r = Self.raza[fel] ?? 0.45
        if let i = gasite.indices.filter({ gasite[$0].fel == fel && simd_distance(gasite[$0].p, p) < r })
            .min(by: { simd_distance(gasite[$0].p, p) < simd_distance(gasite[$1].p, p) }) {
            var g = gasite[i]
            if timp - g.ultim > 0.5 {
                g.n += 1
                g.ultim = timp
                // running average of the place: later sightings move it less
                let w = 1 / Float(min(g.n, 8))
                g.p = g.p * (1 - w) + p * w
                g.spre = g.spre * (1 - w) + spre * w
            }
            g.incredere = max(g.incredere, c)
            gasite[i] = g
            return i
        }
        guard gasite.count < 400 else { return nil }
        gasite.append(Gasit(fel: fel, p: p, spre: spre, n: 1, incredere: c, ultim: timp))
        return gasite.count - 1
    }
}
