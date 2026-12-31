import ARKit
import CoreML
import Vision

/// On-device recognition of things RoomPlan does not model or gets wrong, while scanning, without internet:
/// - Apple's YOLOv3 object detector (Core ML, public domain) finds monitors / TVs, plants, laptops, tables, chairs,
///   beds, toilets, sinks… with a box in the picture. The box centre and its left / right / top / bottom edges are
///   measured with LiDAR raycasts → the real place and size of the thing.
/// - Apple's image classifier (Vision, built in) only for small things seen up close (thermostat, lamp), placed at
///   the centre of a small piece of the picture.
/// A thing goes into the plan only when it was seen in several different moments at the same place.
final class Recunoastere {
    /// YOLO label → plan kind and the confidence a box needs.
    static let detectii: [String: (fel: String, prag: Float)] = [
        "tvmonitor": ("monitor", 0.45), "laptop": ("laptop", 0.5), "pottedplant": ("plant", 0.45),
        "diningtable": ("table", 0.5), "chair": ("chair", 0.5), "sofa": ("sofa", 0.5), "bed": ("bed", 0.5),
        "toilet": ("toilet", 0.5), "sink": ("sink", 0.5), "refrigerator": ("refrigerator", 0.5), "oven": ("oven", 0.5),
        "keyboard": ("keyboard", 0.5),
    ]
    /// Image classifier labels (small things only).
    static let etichete: [String: (fel: String, prag: Float)] = [
        "thermostat": ("thermostat", 0.5),
        "lamp": ("lamp", 0.6),
    ]
    static let raza: [String: Float] = ["lamp": 1.0, "table": 0.7, "bed": 1.0, "sofa": 0.9, "refrigerator": 0.6]
    static let minVazut = 3

    struct Gasit {
        var fel: String
        var p: SIMD3<Float>
        var spre: SIMD3<Float>      // horizontal direction toward where it was seen from (its front)
        var marime: SIMD2<Float>    // measured width, height (0 = not measured)
        var nMarime = 0
        var n = 0                   // distinct moments it was seen
        var incredere: Float = 0
        var ultim: TimeInterval = 0
        var detector = false        // from the YOLO box (precise place) or the classifier
    }

    private let sesiune: ARSession
    private let coada = DispatchQueue(label: "plan3d.recunoastere", qos: .utility)
    private var timer: Timer?
    private var ocupat = false
    private var ultimCadru: TimeInterval = 0
    private let blocare = NSLock()
    private var gasite: [Gasit] = []
    private var cadre = 0, cutii = 0
    private lazy var yolo: VNCoreMLModel? = {
        let c = MLModelConfiguration()
        c.computeUnits = .all
        guard let m = try? YOLOv3FP16(configuration: c).model else { return nil }
        return try? VNCoreMLModel(for: m)
    }()

    init(sesiune: ARSession) { self.sesiune = sesiune }

    func porneste() {
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 0.7, repeats: true) { [weak self] _ in self?.tic() }
    }

    func opreste() { timer?.invalidate(); timer = nil }

    /// The things seen often enough, as plan objects: {"c", "t", "d", "q", "n", "det"}.
    func rezultat() -> [[String: Any]] {
        blocare.lock(); defer { blocare.unlock() }
        return gasite.filter { $0.n >= Self.minVazut }.map { g in
            let z = simd_length(g.spre) > 1e-3 ? simd_normalize(g.spre) : SIMD3<Float>(0, 0, 1)
            let x = simd_normalize(cross(SIMD3<Float>(0, 1, 0), z))
            let t: [Double] = [x.x, 0, x.z, 0, 0, 1, 0, 0, z.x, 0, z.z, 0, g.p.x, g.p.y, g.p.z, 1].map(Double.init)
            var d = Self.marimi[g.fel] ?? [0.5, 0.5, 0.5]
            // measured size where the LiDAR caught the box edges (within sane limits for the kind)
            if g.nMarime >= 2 {
                d[0] = min(max(Double(g.marime.x), d[0] * 0.4), d[0] * 2.5)
                d[1] = min(max(Double(g.marime.y), d[1] * 0.4), d[1] * 2.5)
            }
            return ["c": g.fel, "t": t, "d": d, "q": g.incredere >= 0.8 ? 2 : (g.incredere >= 0.6 ? 1 : 0), "n": g.n, "det": g.detector ? 1 : 0]
        }
    }

    func diag() -> [String: Any] {
        blocare.lock(); defer { blocare.unlock() }
        var o: [String: Any] = ["cadre": cadre, "cutii": cutii, "yolo": yolo != nil, "candidati": gasite.count]
        for g in gasite where g.n >= Self.minVazut { o[g.fel] = ((o[g.fel] as? Int) ?? 0) + 1 }
        return o
    }

    static let marimi: [String: [Double]] = [
        "monitor": [0.6, 0.45, 0.2], "laptop": [0.35, 0.25, 0.25], "plant": [0.4, 1.0, 0.4], "table": [1.2, 0.75, 0.8],
        "chair": [0.5, 0.9, 0.5], "sofa": [2.0, 0.85, 0.9], "bed": [1.6, 0.5, 2.0], "toilet": [0.4, 0.8, 0.65],
        "sink": [0.6, 0.2, 0.45], "refrigerator": [0.6, 1.8, 0.65], "oven": [0.6, 0.6, 0.6], "keyboard": [0.45, 0.03, 0.15],
        "thermostat": [0.09, 0.09, 0.03], "lamp": [0.35, 1.5, 0.35],
    ]

    private func tic() {
        guard !ocupat, let f = sesiune.currentFrame, f.timestamp - ultimCadru > 0.5,
              case .normal = f.camera.trackingState else { return }
        ultimCadru = f.timestamp
        ocupat = true
        coada.async { [weak self] in
            defer { DispatchQueue.main.async { self?.ocupat = false } }
            self?.analizeaza(f)
        }
    }

    /// Vision rectangle (portrait picture, origin bottom-left) point → camera image point (landscape, origin top-left).
    private static func inImagine(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: 1 - y, y: 1 - x) }

    private func loveste(_ f: ARFrame, _ x: CGFloat, _ y: CGFloat) -> SIMD3<Float>? {
        let q = f.raycastQuery(from: Self.inImagine(x, y), allowing: .estimatedPlane, alignment: .any)
        guard let h = sesiune.raycast(q).first else { return nil }
        return SIMD3(h.worldTransform.columns.3.x, h.worldTransform.columns.3.y, h.worldTransform.columns.3.z)
    }

    private func analizeaza(_ f: ARFrame) {
        let h = VNImageRequestHandler(cvPixelBuffer: f.capturedImage, orientation: .right, options: [:])
        var cereri: [VNRequest] = []
        var detector: VNCoreMLRequest?
        if let m = yolo {
            let r = VNCoreMLRequest(model: m)
            r.imageCropAndScaleOption = .scaleFill
            cereri.append(r); detector = r
        }
        // classifier on a 3 × 3 grid of half-size pieces (for the thermostat / lamp)
        var bucati: [CGRect] = []
        for i in 0..<3 { for j in 0..<3 { bucati.append(CGRect(x: Double(i) * 0.25, y: Double(j) * 0.25, width: 0.5, height: 0.5)) } }
        let clasif = bucati.map { r -> VNClassifyImageRequest in let q = VNClassifyImageRequest(); q.regionOfInterest = r; return q }
        cereri += clasif
        guard (try? h.perform(cereri)) != nil else { return }
        blocare.lock(); cadre += 1; blocare.unlock()
        let cam = f.camera.transform
        let camPoz = SIMD3<Float>(cam.columns.3.x, cam.columns.3.y, cam.columns.3.z)
        let timp = f.timestamp

        for o in (detector?.results as? [VNRecognizedObjectObservation]) ?? [] {
            guard let l = o.labels.first, let e = Self.detectii[l.identifier], l.confidence >= e.prag else { continue }
            let b = o.boundingBox
            // a box cut by the picture's edge has no real size
            let intreaga = b.minX > 0.02 && b.maxX < 0.98 && b.minY > 0.02 && b.maxY < 0.98
            guard let c = loveste(f, b.midX, b.midY), simd_distance(c, camPoz) < 6 else { continue }
            var marime = SIMD2<Float>(0, 0)
            if intreaga, let st = loveste(f, b.minX + b.width * 0.08, b.midY), let dr = loveste(f, b.maxX - b.width * 0.08, b.midY),
               let sus = loveste(f, b.midX, b.maxY - b.height * 0.06), let jos = loveste(f, b.midX, b.minY + b.height * 0.06) {
                let w = simd_distance(SIMD2(st.x, st.z), SIMD2(dr.x, dr.z)) / 0.84, hh = abs(sus.y - jos.y) / 0.88
                if w < 4, hh < 3 { marime = SIMD2(w, hh) }
            }
            var spre = camPoz - c
            spre.y = 0
            blocare.lock(); cutii += 1; blocare.unlock()
            adauga(e.fel, c, spre, marime, l.confidence, timp, detector: true)
        }

        for (k, q) in clasif.enumerated() {
            for o in (q.results ?? []).prefix(5) {
                guard let e = Self.etichete[o.identifier], o.confidence >= e.prag else { continue }
                let r = bucati[k]
                guard let c = loveste(f, r.midX, r.midY), simd_distance(c, camPoz) < 3 else { continue }
                var spre = camPoz - c
                spre.y = 0
                adauga(e.fel, c, spre, .zero, o.confidence, timp, detector: false)
            }
        }
    }

    /// Joins a sighting with an earlier one of the same kind nearby (one count per moment), or starts a new one.
    private func adauga(_ fel: String, _ p: SIMD3<Float>, _ spre: SIMD3<Float>, _ marime: SIMD2<Float>, _ c: Float,
                        _ timp: TimeInterval, detector: Bool) {
        blocare.lock(); defer { blocare.unlock() }
        let r = Self.raza[fel] ?? 0.45
        if let i = gasite.indices.filter({ gasite[$0].fel == fel && simd_distance(gasite[$0].p, p) < r })
            .min(by: { simd_distance(gasite[$0].p, p) < simd_distance(gasite[$1].p, p) }) {
            var g = gasite[i]
            if timp - g.ultim > 0.4 {
                g.n += 1
                g.ultim = timp
                let w = 1 / Float(min(g.n, 10))
                g.p = g.p * (1 - w) + p * w
                g.spre = g.spre * (1 - w) + spre * w
                if marime.x > 0 {
                    g.nMarime += 1
                    let wm = 1 / Float(min(g.nMarime, 10))
                    g.marime = g.marime * (1 - wm) + marime * wm
                }
            }
            g.incredere = max(g.incredere, c)
            g.detector = g.detector || detector
            gasite[i] = g
            return
        }
        guard gasite.count < 400 else { return }
        gasite.append(Gasit(fel: fel, p: p, spre: spre, marime: marime, nMarime: marime.x > 0 ? 1 : 0, n: 1,
                            incredere: c, ultim: timp, detector: detector))
    }
}
