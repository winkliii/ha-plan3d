import SwiftUI

@main
struct Plan3DApp: App {
    @StateObject private var stare = Stare()

    var body: some Scene {
        WindowGroup {
            Ecran()
                .environmentObject(stare)
                .onOpenURL { url in stare.deschide(url) }
        }
    }
}
