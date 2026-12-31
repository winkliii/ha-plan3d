import SwiftUI

struct Ecran: View {
    @EnvironmentObject var s: Stare
    @State private var scanez = false
    @State private var opreste = false
    @State private var procesez = false
    @State private var numeCamera = ""
    @State private var numeEtaj = ""
    @State private var cerNumeEtaj = false

    var body: some View {
        NavigationStack {
            Group {
                if !Stare.areLidar {
                    Mesaj(icon: "exclamationmark.triangle", titlu: "Telefonul nu are LiDAR",
                          text: "Scanarea camerelor merge doar pe iPhone Pro / Pro Max (12 Pro sau mai nou) sau iPad Pro.")
                } else if s.cerere == nil && s.local == nil {
                    acasa
                } else {
                    lista
                }
            }
            .navigationTitle(s.local ?? s.cerere?.nume ?? "Plan 3D")
            .toolbar {
                if s.cerere != nil || s.local != nil {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Închide") { s.inchideEtajul() }.disabled(s.pas == .trimit || s.salvez)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink { EcranDespre() } label: { Image(systemName: "gearshape") }
                }
            }
        }
        .fullScreenCover(isPresented: Binding(get: { s.planDeschis != nil }, set: { if !$0 { s.planDeschis = nil } })) {
            if let p = s.planDeschis { EcranPlan(plan: p.desen, usdz: p.usdz, titlu: s.local ?? s.cerere?.nume ?? "Plan 3D") }
        }
        .alert("Cum se numește casa sau etajul?", isPresented: $cerNumeEtaj) {
            TextField("Casa mea, Parter, Etaj…", text: $numeEtaj)
            Button("Începe") { s.incepeLocal(numeEtaj); numeEtaj = "" }
            Button("Renunță", role: .cancel) {}
        }
        .fullScreenCover(isPresented: $scanez) { ecranScanare }
        .alert("Cum se numește camera?", isPresented: Binding(get: { s.deNumit != nil }, set: { _ in })) {
            TextField("Living, Bucătărie, Dormitor…", text: $numeCamera)
            Button("Păstrează") { s.numeste(numeCamera); numeCamera = "" }
        }
    }

    @ViewBuilder private var lista: some View {
        List {
            switch s.pas {
            case .verific:
                Section { ProgressView("Verific legătura cu Home Assistant…") }
            case .eroare(let t):
                Section {
                    Label(t, systemImage: "xmark.octagon").foregroundStyle(.red)
                    Button("Încearcă din nou") { Task { await s.verifica() } }
                }
            case .trimis(let n):
                Section {
                    Label("Gata! \(n) camere trimise în Home Assistant. Planul apare singur pe card.", systemImage: "checkmark.seal.fill")
                        .foregroundStyle(.green)
                }
            default:
                EmptyView()
            }
            Section("Camere scanate") {
                if s.camere.isEmpty {
                    Text("Încă nicio cameră. Scanează-le pe rând, una după alta, fără să închizi aplicația.")
                        .foregroundStyle(.secondary)
                }
                ForEach(s.camere) { c in
                    VStack(alignment: .leading, spacing: 2) {
                        Label(c.nume, systemImage: "square.split.bottomrightquarter")
                        let r = c.camera
                        Text("pereți \(r.walls.count) · uși \(r.doors.count) · geamuri \(r.windows.count) · goluri \(r.openings.count) · mobilă \(r.objects.count)")
                            .font(.caption).foregroundStyle(.secondary)
                        let g = c.gasite
                        if g.geamuri.count + g.dulapuri.count > 0 {
                            Text("găsite: \(g.geamuri.count) geamuri de acoperiș, \(g.dulapuri.count) uși de dulap")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
                .onDelete { s.sterge($0) }
            }
            if !s.camere.isEmpty {
                Section {
                    Button { Task { await s.vedePlanul() } } label: {
                        if s.salvez { ProgressView("Se construiește planul 3D…") }
                        else { Label("Vezi planul 3D (și salvează-l pe telefon)", systemImage: "cube.transparent") }
                    }
                    .disabled(s.salvez || s.pas == .trimit)
                } footer: {
                    Text("Planul arată ca în Home Assistant și se rotește cu degetul. Din „AR și trimitere” îl pui în cameră (AR) sau îl trimiți ca model 3D (USDZ).")
                }
            }
            if s.pas == .gata || s.pas == .trimit || (s.camere.count > 0 && !isTrimis) {
                Section {
                    Button { opreste = false; procesez = false; scanez = true } label: {
                        Label(s.camere.isEmpty ? "Scanează prima cameră" : "Scanează încă o cameră", systemImage: "camera.viewfinder")
                    }
                    .disabled(s.pas == .trimit)
                    if !s.camere.isEmpty && s.cerere != nil {
                        Button { Task { await s.trimite() } } label: {
                            if s.pas == .trimit { ProgressView("Se construiește planul și se trimite…") }
                            else { Label("Gata, trimite în Home Assistant", systemImage: "paperplane.fill") }
                        }
                        .disabled(s.pas == .trimit)
                    }
                } footer: {
                    Text("Mergi încet de-a lungul pereților, cu telefonul la înălțimea pieptului, și îndreaptă-l în fiecare colț, sus și jos. Ușile de dulap deschide-le o clipă. Treci prin ușă spre camera următoare: aplicația le leagă singură. Dacă la o cameră lipsește ceva, șterge-o (glisează spre stânga) și scaneaz-o din nou.")
                }
            }
        }
    }

    private var acasa: some View {
        List {
            Section {
                VStack(spacing: 12) {
                    Image(systemName: "house.and.flag").font(.system(size: 50)).foregroundStyle(.tint)
                    Text("Planul 3D al casei tale").font(.title2.bold())
                    Text("Scanează camerele pe rând cu LiDAR-ul telefonului. Aplicația le leagă într-un plan 3D pe care îl vezi, îl pui în cameră (AR) și îl trimiți ca fișier.")
                        .multilineTextAlignment(.center).foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                Button { cerNumeEtaj = true } label: {
                    Label("Scanează o casă sau un etaj", systemImage: "camera.viewfinder").font(.headline)
                }
            }
            Section {
                NavigationLink { EcranPlanuri() } label: { Label("Planurile mele", systemImage: "cube.transparent") }
            }
            Section("Home Assistant") {
                Text("Ai Home Assistant? Cu integrarea gratuită Plan 3D, planul apare într-un card, cu lumini și termostate puse pe el. Deschide cardul Plan 3D pe telefon și apasă 📱 Scanează: aplicația se deschide singură pe etajul ales.")
                    .font(.callout).foregroundStyle(.secondary)
            }
        }
    }

    private var isTrimis: Bool { if case .trimis = s.pas { true } else { false } }

    private var ecranScanare: some View {
        ZStack(alignment: .bottom) {
            Scanare(sesiune: s.sesiune, opreste: $opreste,
                    gata: { cam in scanez = false; s.cameraGata(cam) },
                    eroare: { t in scanez = false; s.pas = .eroare("Scanarea nu a mers: \(t)") })
                .ignoresSafeArea()
            HStack {
                Button("Renunță") { scanez = false }
                    .buttonStyle(.bordered)
                Spacer()
                Button(procesez ? "Se pregătește…" : "Gata camera") { procesez = true; opreste = true }
                    .buttonStyle(.borderedProminent)
                    .disabled(procesez)
            }
            .padding()
            .padding(.bottom, 20)
        }
    }
}

private extension Ecran {
    var ecranDetalii: some View {
        ZStack(alignment: .bottom) {
            EcranDetalii(sesiune: s.sesiune).ignoresSafeArea()
            VStack(spacing: 12) {
                Text("Încă 10–20 de secunde: îndreaptă încet telefonul spre tavan (geamuri de acoperiș) și spre pereții cu dulapuri.")
                    .font(.callout).multilineTextAlignment(.center)
                HStack(spacing: 18) {
                    Label("\(s.gasiteAcum.geamuri.count) geamuri de acoperiș", systemImage: "skew")
                    Label("\(s.gasiteAcum.dulapuri.count) uși de dulap", systemImage: "cabinet")
                }
                .font(.footnote.bold())
                HStack {
                    Button("Sari peste") { s.detaliiGata(false) }.buttonStyle(.bordered)
                    Spacer()
                    Button("Gata") { s.detaliiGata(true) }.buttonStyle(.borderedProminent)
                }
            }
            .padding()
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 18))
            .padding()
            .padding(.bottom, 12)
        }
        .task {
            while s.laDetalii != nil {
                try? await Task.sleep(for: .seconds(1))
                s.actualizeazaDetaliile()
            }
        }
    }
}

private struct Mesaj: View {
    let icon: String, titlu: String, text: String
    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: icon).font(.system(size: 54)).foregroundStyle(.tint)
            Text(titlu).font(.title2.bold())
            Text(text).multilineTextAlignment(.center).foregroundStyle(.secondary)
        }
        .padding(32)
    }
}
