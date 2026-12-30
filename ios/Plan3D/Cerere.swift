import Foundation

/// What the dashboard card puts in the link: plan3d://scan?ha=…&cod=…&etaj=…&nume=…
struct Cerere: Equatable, Codable {
    let ha: URL
    let cod: String
    let etaj: String
    let nume: String

    init?(url: URL) {
        guard url.scheme == "plan3d",
              let c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        func q(_ n: String) -> String? { c.queryItems?.first { $0.name == n }?.value }
        guard let ha = q("ha").flatMap(URL.init(string:)),
              ha.scheme == "http" || ha.scheme == "https",
              let cod = q("cod"), !cod.isEmpty, cod.count < 100,
              cod.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) else { return nil }
        self.ha = ha
        self.cod = cod
        self.etaj = q("etaj") ?? ""
        self.nume = q("nume") ?? "Etaj"
    }

    /// POST / GET /api/plan3d/primeste/{cod}
    var adresa: URL { ha.appending(path: "api/plan3d/primeste/\(cod)") }
}
