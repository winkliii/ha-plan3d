import ARKit
import Foundation
import RoomPlan
import SwiftUI

struct CameraScanata: Identifiable {
    let id = UUID()
    var nume: String
    let camera: CapturedRoom
    var gasite = Gasite()
}

@MainActor
final class Stare: ObservableObject {
    enum Pas: Equatable { case asteapta, verific, gata, scanez, trimit, trimis(Int), eroare(String) }

    @Published var cerere: Cerere?
    @Published var pas: Pas = .asteapta
    @Published var camere: [CameraScanata] = []
    @Published var deNumit: CapturedRoom?
    /// The room just scanned, waiting for the LiDAR detail pass (roof windows, built-in wardrobes).
    @Published var laDetalii: CapturedRoom?
    @Published var gasiteAcum = Gasite()
    /// Scanning without Home Assistant: the floor's name (the plan stays on the phone, as a 3D model).
    @Published var local: String?
    @Published var planDeschis: (usdz: URL, desen: [String: Any])?
    @Published var salvez = false
    /// Object recognition on the camera picture (Settings → Beta); off by default.
    static var cuRecunoastere: Bool { UserDefaults.standard.bool(forKey: "recunoastereBeta") }
    private var gasitePentru: Gasite?

    /// One AR session for all rooms of a floor: the rooms stay in the same coordinates.
    private(set) var sesiune = ARSession()
    /// Apple's image recognition on the camera picture while scanning (monitors, shower, thermostat, railing…).
    private(set) lazy var recunoastere = Recunoastere(sesiune: sesiune)

    static var areLidar: Bool { RoomCaptureSession.isSupported }

    func deschide(_ url: URL) {
        guard let c = Cerere(url: url) else {
            pas = .eroare("Legătura nu e bună. Deschide-o din nou din Home Assistant (cardul Plan 3D → 📱 Scanează).")
            return
        }
        if c != cerere || local != nil { sesiuneNoua() }
        local = nil
        if Self.cuRecunoastere { recunoastere.porneste() }
        cerere = c
        Task { await verifica() }
    }

    private func sesiuneNoua() {
        camere = []
        recunoastere.opreste()
        sesiune.pause()
        sesiune = ARSession()
        recunoastere = Recunoastere(sesiune: sesiune)
    }

    /// A new floor scanned only for the phone (no Home Assistant).
    func incepeLocal(_ nume: String) {
        sesiuneNoua()
        cerere = nil
        let n = nume.trimmingCharacters(in: .whitespaces)
        local = n.isEmpty ? "Casa mea" : n
        if Self.cuRecunoastere { recunoastere.porneste() }
        pas = .gata
    }

    func inchideEtajul() {
        recunoastere.opreste()
        sesiune.pause()
        camere = []
        cerere = nil
        local = nil
        pas = .asteapta
    }

    /// Joins the rooms, saves the 3D model on the phone and opens it.
    func vedePlanul() async {
        guard !camere.isEmpty else { return }
        salvez = true
        defer { salvez = false }
        do {
            let desen = try await Export.plan(camere, recunoscute: Self.cuRecunoastere ? recunoastere.rezultat() : [],
                                              diagAi: recunoastere.diag())
            let u = try await Planuri.salveaza(camere, nume: local ?? cerere?.nume ?? "Plan", desen: desen)
            planDeschis = (u, desen)
        } catch {
            pas = .eroare("Planul 3D nu s-a putut face: \(error.localizedDescription)")
        }
    }

    func verifica() async {
        guard let c = cerere else { return }
        pas = .verific
        do {
            var r = URLRequest(url: c.adresa)
            r.timeoutInterval = 15
            let (_, raspuns) = try await URLSession.shared.data(for: r)
            let cod = (raspuns as? HTTPURLResponse)?.statusCode ?? 0
            pas = cod == 200 ? .gata : .eroare(cod == 403
                ? "Codul a expirat sau a fost folosit. Apasă din nou 📱 Scanează în Home Assistant."
                : "Home Assistant a răspuns cu \(cod). E instalată integrarea Plan 3D?")
        } catch {
            pas = .eroare("Nu ajung la Home Assistant (\(c.ha.host() ?? "")): \(error.localizedDescription). Ești pe Wi-Fi-ul de acasă?")
        }
    }

    func cameraGata(_ camera: CapturedRoom) {
        pas = .gata
        // The next screen waits for the scan screen to close (two presentations at once get dropped).
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            // Only reads the mesh RoomPlan already built: changing the AR configuration between rooms moved the
            // world origin and put the first room askew (seen on the first 0.2.0 scan).
            gasitePentru = Detalii.analizeaza(sesiune)
            deNumit = camera
        }
    }

    func actualizeazaDetaliile() { gasiteAcum = Detalii.analizeaza(sesiune) }

    func detaliiGata(_ pastreaza: Bool) {
        guard let cam = laDetalii else { return }
        gasitePentru = pastreaza ? Detalii.analizeaza(sesiune) : Gasite()
        laDetalii = nil
        Task {
            try? await Task.sleep(for: .milliseconds(700))
            deNumit = cam
        }
    }

    func numeste(_ nume: String) {
        guard let cam = deNumit else { return }
        let n = nume.trimmingCharacters(in: .whitespaces)
        camere.append(CameraScanata(nume: n.isEmpty ? "Camera \(camere.count + 1)" : n, camera: cam, gasite: gasitePentru ?? Gasite()))
        gasitePentru = nil
        deNumit = nil
    }

    func sterge(_ idx: IndexSet) { camere.remove(atOffsets: idx) }

    func trimite() async {
        guard let c = cerere, !camere.isEmpty else { return }
        pas = .trimit
        do {
            let plan = try await Export.plan(camere, recunoscute: Self.cuRecunoastere ? recunoastere.rezultat() : [],
                                             diagAi: recunoastere.diag())
            let corp = try JSONSerialization.data(withJSONObject: ["nume": c.nume, "plan": plan])
            var r = URLRequest(url: c.adresa)
            r.httpMethod = "POST"
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = corp
            r.timeoutInterval = 60
            let (date, raspuns) = try await URLSession.shared.data(for: r)
            let cod = (raspuns as? HTTPURLResponse)?.statusCode ?? 0
            if cod == 200 {
                recunoastere.opreste()
                sesiune.pause()
                pas = .trimis(camere.count)
            } else {
                let msg = (try? JSONSerialization.jsonObject(with: date) as? [String: Any])?["message"] as? String
                pas = .eroare("Home Assistant a refuzat planul (\(cod)): \(msg ?? "")")
            }
        } catch {
            pas = .eroare("Nu s-a trimis: \(error.localizedDescription). Camerele scanate rămân, poți încerca din nou.")
        }
    }
}
