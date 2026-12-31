import SwiftUI
import WebKit

/// The plan drawn exactly like the Home Assistant card: the same plan3d-desen.js + three.js, bundled in the app
/// (ios/Plan3D/Web links to custom_components/plan3d/www), served from the app over a private scheme
/// (ES modules do not load from file://).
/// Legătura dintre ecranul planului și pagina desenată: cere modelul AR colorat.
final class PuntePlan: ObservableObject {
    weak var web: WKWebView?
    var bucati = Data()
    var dupa: ((URL?) -> Void)?
    var nume = "Plan"

    func exporta(_ nume: String, _ gata: @escaping (URL?) -> Void) {
        guard let web else { gata(nil); return }
        self.nume = nume; bucati = Data(); dupa = gata
        web.evaluateJavaScript("window.exportUsdz()")
    }

    func primeste(_ d: [String: Any]) {
        if d["eroare"] != nil { termina(nil); return }
        if let b = d["bucata"] as? String, let date = Data(base64Encoded: b) { bucati.append(date) }
        if d["gata"] as? Bool == true {
            let curat = nume.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: ".")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(curat + ".usdz")
            try? FileManager.default.removeItem(at: url)
            termina((try? bucati.write(to: url)) != nil ? url : nil)
        }
    }

    private func termina(_ u: URL?) { let f = dupa; dupa = nil; bucati = Data(); DispatchQueue.main.async { f?(u) } }
}

struct VizualizarePlan: UIViewRepresentable {
    let plan: [String: Any]
    var ruleta = false
    var punte: PuntePlan? = nil

    func makeCoordinator() -> Coord { let c = Coord(plan); c.ruleta = ruleta; return c }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(Fisiere(), forURLScheme: "plan3d-app")
        cfg.userContentController.add(context.coordinator, name: "gata")
        cfg.userContentController.add(context.coordinator, name: "usdz")
        context.coordinator.punte = punte
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.scrollView.isScrollEnabled = false
        context.coordinator.web = w
        punte?.web = w
        w.load(URLRequest(url: URL(string: "plan3d-app://local/vizualizator.html")!))
        return w
    }

    func updateUIView(_ w: WKWebView, context: Context) {
        guard context.coordinator.ruleta != ruleta else { return }
        context.coordinator.ruleta = ruleta
        if context.coordinator.gata { w.evaluateJavaScript("window.ruleta(\(ruleta))") }
    }

    final class Coord: NSObject, WKScriptMessageHandler {
        let plan: [String: Any]
        weak var web: WKWebView?
        var ruleta = false, gata = false
        var punte: PuntePlan?
        init(_ p: [String: Any]) { plan = p }

        func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
            if m.name == "usdz" { if let d = m.body as? [String: Any] { punte?.primeste(d) }; return }
            guard let d = try? JSONSerialization.data(withJSONObject: plan), let s = String(data: d, encoding: .utf8) else { return }
            let beta = UserDefaults.standard.bool(forKey: "recunoastereBeta")
            gata = true
            web?.evaluateJavaScript("window.punePlan(\(s), { recunoastere: \(beta), ruleta: \(ruleta) })")
        }
    }

    /// Serves the bundled page and scripts (only these names, from the app bundle).
    final class Fisiere: NSObject, WKURLSchemeHandler {
        static let permise = ["vizualizator.html": "text/html", "plan3d-three.js": "text/javascript", "plan3d-desen.js": "text/javascript", "plan3d-usdz.js": "text/javascript"]

        func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
            let nume = t.request.url?.lastPathComponent ?? ""
            guard let tip = Self.permise[nume],
                  let url = Bundle.main.url(forResource: (nume as NSString).deletingPathExtension, withExtension: (nume as NSString).pathExtension),
                  let date = try? Data(contentsOf: url) else {
                t.didFailWithError(URLError(.fileDoesNotExist)); return
            }
            t.didReceive(HTTPURLResponse(url: t.request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
                                         headerFields: ["Content-Type": tip + "; charset=utf-8", "Content-Length": "\(date.count)"])!)
            t.didReceive(date)
            t.didFinish()
        }

        func webView(_ w: WKWebView, stop t: WKURLSchemeTask) {}
    }
}

/// The plan as in Home Assistant, with a button for Apple's AR viewer / sharing the 3D model.
struct EcranPlan: View {
    let plan: [String: Any]
    let usdz: URL?
    let titlu: String
    @State private var ar = false
    @State private var model: URL?
    @State private var pregatesc = false
    @StateObject private var punte = PuntePlan()
    @AppStorage("ruleta2") private var ruleta = true   // măsurătorile pornite de la început
    @Environment(\.dismiss) private var inchide

    var body: some View {
        NavigationStack {
            VizualizarePlan(plan: plan, ruleta: ruleta, punte: punte)
                .ignoresSafeArea(edges: .bottom)
                .navigationTitle(titlu)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) { Button("Închide") { inchide() } }
                    ToolbarItem(placement: .bottomBar) {
                        Toggle(isOn: $ruleta) { Label("Ruletă (dimensiuni)", systemImage: "ruler") }
                            .toggleStyle(.button)
                    }
                    if let usdz {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button {
                                pregatesc = true
                                punte.exporta(titlu) { u in
                                    pregatesc = false
                                    model = u ?? usdz   // dacă desenul nu se poate exporta, rămâne modelul lui Apple
                                    ar = true
                                }
                            } label: { Label("AR și trimitere", systemImage: "arkit") }
                            .disabled(pregatesc)
                        }
                    }
                }
                .overlay { if pregatesc { ProgressView("Se pregătește modelul 3D…").padding().background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)) } }
                .sheet(isPresented: $ar) { if let m = model ?? usdz { Vizualizare(url: m).ignoresSafeArea() } }
        }
    }
}
