import Capacitor
import WidgetKit

// The page hands over what the home-screen widget should show (coming classes, words ready).
// It is kept in the storage the app and its widget share, and the widget is told to redraw.
@objc(KewaiWidgetPlugin)
public class KewaiWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KewaiWidgetPlugin"
    public let jsName = "KewaiWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

    @objc func set(_ call: CAPPluginCall) {
        let json = call.getString("json") ?? ""
        guard json.utf8.count < 20_000, let store = UserDefaults(suiteName: "group.app.kewai.ios") else {
            call.reject("Couldn't save for the widget.")
            return
        }
        if json.isEmpty { store.removeObject(forKey: "widget") } else { store.set(json, forKey: "widget") }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}

// The app's one screen. Same as Capacitor's own, plus the widget hand-off above.
class KewaiViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(KewaiWidgetPlugin())
    }
}
