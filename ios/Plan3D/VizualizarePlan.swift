import SwiftUI
import WebKit

/// The plan drawn exactly like the Home Assistant card: the same plan3d-desen.js + three.js, bundled in the app
/// (ios/Plan3D/Web links to custom_components/plan3d/www), served from the app over a private scheme
/// (ES modules do not load from file://).
struct VizualizarePlan: UIViewRepresentable {
    let plan: [String: Any]
    var ruleta = false

    func makeCoordinator() -> Coord { let c = Coord(plan); c.ruleta = ruleta; return c }

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(Fisiere(), forURLScheme: "plan3d-app")
        cfg.userContentController.add(context.coordinator, name: "gata")
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.isOpaque = false
        w.backgroundColor = .clear
        w.scrollView.isScrollEnabled = false
        context.coordinator.web = w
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
        init(_ p: [String: Any]) { plan = p }

        func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
            guard let d = try? JSONSerialization.data(withJSONObject: plan), let s = String(data: d, encoding: .utf8) else { return }
            let beta = UserDefaults.standard.bool(forKey: "recunoastereBeta")
            gata = true
            web?.evaluateJavaScript("window.punePlan(\(s), { recunoastere: \(beta), ruleta: \(ruleta) })")
        }
    }

    /// Serves the bundled page and scripts (only these names, from the app bundle).
    final class Fisiere: NSObject, WKURLSchemeHandler {
        static let permise = ["vizualizator.html": "text/html", "plan3d-three.js": "text/javascript", "plan3d-desen.js": "text/javascript"]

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
    @AppStorage("ruleta2") private var ruleta = true   // măsurătorile pornite de la început
    @Environment(\.dismiss) private var inchide

    var body: some View {
        NavigationStack {
            VizualizarePlan(plan: plan, ruleta: ruleta)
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
                            Button { ar = true } label: { Label("AR și trimitere", systemImage: "arkit") }
                        }
                    }
                }
                .sheet(isPresented: $ar) { if let usdz { Vizualizare(url: usdz).ignoresSafeArea() } }
        }
    }
}
