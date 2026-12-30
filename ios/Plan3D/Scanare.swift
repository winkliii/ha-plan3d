import ARKit
import RoomPlan
import SwiftUI

/// RoomPlan's own capture screen for one room, on the floor's shared AR session.
struct Scanare: UIViewRepresentable {
    let sesiune: ARSession
    @Binding var opreste: Bool
    let gata: (CapturedRoom) -> Void
    let eroare: (String) -> Void

    func makeCoordinator() -> Coordonator { Coordonator(self) }

    func makeUIView(context: Context) -> RoomCaptureView {
        let v = RoomCaptureView(frame: .zero, arSession: sesiune)
        v.delegate = context.coordinator
        v.captureSession.run(configuration: RoomCaptureSession.Configuration())
        return v
    }

    func updateUIView(_ v: RoomCaptureView, context: Context) {
        context.coordinator.parinte = self
        if opreste && !context.coordinator.oprit {
            context.coordinator.oprit = true
            // Keep the AR session running: the next room continues in the same coordinates.
            v.captureSession.stop(pauseARSession: false)
        }
    }

    @objc(Plan3DCoordonator)
    final class Coordonator: NSObject, RoomCaptureViewDelegate {
        var parinte: Scanare
        var oprit = false

        init(_ p: Scanare) { parinte = p }
        required init?(coder: NSCoder) { nil }
        func encode(with coder: NSCoder) {}

        func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool { true }

        func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
            if let error {
                parinte.eroare(error.localizedDescription)
            } else {
                parinte.gata(processedResult)
            }
        }
    }
}
