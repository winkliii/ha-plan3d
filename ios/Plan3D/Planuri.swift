import QuickLook
import RoomPlan
import SwiftUI

/// Plans saved on the phone (Files app → On My iPhone → Plan 3D → Planuri): the 3D model (USDZ, opens in 3D and AR
/// with Apple's viewer and in any 3D program) and, next to it, the RoomPlan data of the floor (JSON).
enum Planuri {
    static var dosar: URL {
        let d = URL.documentsDirectory.appending(path: "Planuri", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }

    struct Plan: Identifiable, Hashable {
        let url: URL
        var id: URL { url }
        var nume: String { url.deletingPathExtension().lastPathComponent }
        var data: Date { (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? .distantPast }
        /// The plan in the Home Assistant format (drawn like the card), saved next to the 3D model.
        var desen: [String: Any]? {
            guard let d = try? Data(contentsOf: url.deletingPathExtension().appendingPathExtension("plan3d.json")) else { return nil }
            return try? JSONSerialization.jsonObject(with: d) as? [String: Any]
        }
    }

    static func toate() -> [Plan] {
        let f = (try? FileManager.default.contentsOfDirectory(at: dosar, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
        return f.filter { $0.pathExtension.lowercased() == "usdz" }.map(Plan.init).sorted { $0.data > $1.data }
    }

    /// Joins the rooms into one floor (same as for Home Assistant) and saves it as a 3D model.
    static func salveaza(_ camere: [CameraScanata], nume: String, desen: [String: Any]? = nil) async throws -> URL {
        let builder = StructureBuilder(options: [.beautifyObjects])
        let s = try await builder.capturedStructure(from: camere.map(\.camera))
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd HH.mm"
        let curat = nume.components(separatedBy: CharacterSet(charactersIn: "/\\:?*\"<>|")).joined(separator: "-")
        let baza = "\(curat.isEmpty ? "Plan" : curat) \(f.string(from: Date()))"
        let usdz = dosar.appending(path: baza + ".usdz")
        try? FileManager.default.removeItem(at: usdz)
        try s.export(to: usdz, exportOptions: .parametric)
        if let json = try? JSONEncoder().encode(s) { try? json.write(to: dosar.appending(path: baza + ".json")) }
        if let desen, let d = try? JSONSerialization.data(withJSONObject: desen) { try? d.write(to: dosar.appending(path: baza + ".plan3d.json")) }
        return usdz
    }

    /// Plans saved before 0.5.1 have only the 3D model and Apple's data: rebuild the Home Assistant-style plan
    /// from Apple's data (the rooms keep the order; names become „Camera N”) and keep it next to them.
    static func refaDesen(_ p: Plan) async -> [String: Any]? {
        if let d = p.desen { return d }
        let json = p.url.deletingPathExtension().appendingPathExtension("json")
        guard let date = try? Data(contentsOf: json), let s = try? JSONDecoder().decode(CapturedStructure.self, from: date),
              !s.rooms.isEmpty else { return nil }
        let camere = s.rooms.enumerated().map { CameraScanata(nume: "Camera \($0.offset + 1)", camera: $0.element) }
        guard let desen = try? await Export.plan(camere) else { return nil }
        if let d = try? JSONSerialization.data(withJSONObject: desen) {
            try? d.write(to: p.url.deletingPathExtension().appendingPathExtension("plan3d.json"))
        }
        return desen
    }

    static func sterge(_ p: Plan) {
        try? FileManager.default.removeItem(at: p.url)
        try? FileManager.default.removeItem(at: p.url.deletingPathExtension().appendingPathExtension("json"))
        try? FileManager.default.removeItem(at: p.url.deletingPathExtension().appendingPathExtension("plan3d.json"))
    }
}

/// Apple's 3D / AR viewer (QuickLook), with the share button (AirDrop, Mail, Files…).
/// Apple's AR / object viewer, opened straight on top of everything (full screen), so its own ✕ closes it.
/// Wrapped in a SwiftUI sheet, the ✕ had nothing to dismiss and the viewer stayed open.
enum ArataModel {
    private static var sursa: Vizualizare.Sursa?

    static func deschide(_ url: URL) {
        guard let scena = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive })
                ?? UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first,
              var sus = scena.keyWindow?.rootViewController ?? scena.windows.first?.rootViewController else { return }
        while let p = sus.presentedViewController { sus = p }
        let s = Vizualizare.Sursa(url); sursa = s
        let q = QLPreviewController()
        q.dataSource = s
        q.modalPresentationStyle = .fullScreen
        sus.present(q, animated: true)
    }
}

struct Vizualizare: UIViewControllerRepresentable {
    let url: URL

    func makeCoordinator() -> Sursa { Sursa(url) }

    func makeUIViewController(context: Context) -> UINavigationController {
        let q = QLPreviewController()
        q.dataSource = context.coordinator
        return UINavigationController(rootViewController: q)
    }

    func updateUIViewController(_ c: UINavigationController, context: Context) {}

    final class Sursa: NSObject, QLPreviewControllerDataSource {
        let url: URL
        init(_ u: URL) { url = u }
        func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }
        func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { url as NSURL }
    }
}

struct EcranPlanuri: View {
    @State private var planuri = Planuri.toate()
    @State private var deschis: Planuri.Plan?
    @State private var desen: [String: Any]?
    @State private var refac = false

    var body: some View {
        List {
            if planuri.isEmpty {
                Text("Încă niciun plan salvat. După ce scanezi camerele, apasă „Vezi planul 3D”.").foregroundStyle(.secondary)
            }
            ForEach(planuri) { p in
                Button {
                    Task {
                        refac = true
                        desen = await Planuri.refaDesen(p)
                        refac = false
                        if desen != nil { deschis = p } else { ArataModel.deschide(p.url) }
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Label(p.nume, systemImage: "cube.transparent")
                        Text(p.data.formatted(date: .abbreviated, time: .shortened)).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .contextMenu { ShareLink(item: p.url) { Label("Trimite", systemImage: "square.and.arrow.up") } }
            }
            .onDelete { i in i.forEach { Planuri.sterge(planuri[$0]) }; planuri = Planuri.toate() }
        }
        .navigationTitle("Planurile mele")
        .onAppear { planuri = Planuri.toate() }
        .overlay { if refac { ProgressView("Se pregătește planul…").padding().background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)) } }
        .fullScreenCover(item: $deschis) { p in
            if let d = desen { EcranPlan(plan: d, usdz: p.url, titlu: p.nume) } else { Vizualizare(url: p.url).ignoresSafeArea() }
        }
    }
}

struct EcranDespre: View {
    @AppStorage("recunoastereBeta") private var beta = false
    let versiune = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? ""

    var body: some View {
        List {
            Section {
                Toggle(isOn: $beta) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Recunoaștere obiecte (Beta)")
                        Text("Caută în imaginea camerei monitoare, plante, termostate și le pune pe plan. Poate greși; planul de bază, măsurat de Apple, nu se schimbă.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            } footer: {
                Text("Se aplică la următoarea scanare.")
            }
            Section("Confidențialitate") {
                Text("Totul se face pe telefon. Imaginile camerei nu se salvează și nu pleacă nicăieri. Planul rămâne pe telefon; ajunge doar unde îl trimiți tu (Home Assistant-ul tău din rețeaua de acasă sau un fișier pe care îl distribui). Aplicația nu are cont, reclame sau statistici.")
                    .font(.callout)
            }
            Section("Despre") {
                LabeledContent("Versiune", value: versiune)
                Text("Scanarea: Apple RoomPlan, pe LiDAR-ul telefonului.").font(.callout)
                Text("Recunoașterea obiectelor (Beta): YOLOv3 (Joseph Redmon, Ali Farhadi), model din domeniul public, în varianta Core ML de la Apple; Apple Vision.").font(.callout)
                Link("Integrarea pentru Home Assistant (gratuită)", destination: URL(string: "https://github.com/winkliii/ha-plan3d")!)
            }
        }
        .navigationTitle("Setări și despre")
    }
}
