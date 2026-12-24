import Foundation
import Network

/// Live iOS network path monitor (Wi-Fi vs Cellular vs Offline).
/// Lets Bubob immediately prefer local Wi-Fi (0ms wasted on cellular, instant promotion when joining Wi-Fi).
@MainActor
final class NetworkMonitor: ObservableObject {
    @Published private(set) var isOnline: Bool = true
    @Published private(set) var isOnWifi: Bool = false
    @Published private(set) var isOnCellular: Bool = false
    @Published private(set) var isExpensive: Bool = false

    var onNetworkChanged: ((_ wasWifi: Bool, _ nowWifi: Bool, _ isOnline: Bool) -> Void)?

    private let monitor = NWPathMonitor()
    private let queue = DispatchQueue(label: "com.bubob.network.monitor", qos: .utility)
    private var started = false
    private var hasInitialPath = false

    var interfaceLabel: String {
        if !isOnline { return "Offline" }
        if isOnWifi { return "Wi-Fi" }
        if isOnCellular { return "Seluler" }
        return "Online"
    }

    func start() {
        guard !started else { return }
        started = true
        monitor.pathUpdateHandler = { [weak self] path in
            let online = path.status == .satisfied
            let wifi = path.usesInterfaceType(.wifi) || path.usesInterfaceType(.wiredEthernet)
            let cell = path.usesInterfaceType(.cellular)
            let expensive = path.isExpensive
            Task { @MainActor [weak self] in
                guard let self else { return }
                let prevWifi = self.isOnWifi
                let prevOnline = self.isOnline
                let first = !self.hasInitialPath
                self.hasInitialPath = true
                self.isOnline = online
                self.isOnWifi = wifi
                self.isOnCellular = cell
                self.isExpensive = expensive
                if !first && (prevWifi != wifi || prevOnline != online) {
                    self.onNetworkChanged?(prevWifi, wifi, online)
                }
            }
        }
        monitor.start(queue: queue)
    }

    func stop() {
        guard started else { return }
        started = false
        monitor.cancel()
    }
}
