import AppKit
import WebKit

// Use a disposable WebKit controller. No Safari profile or developer setting is involved.
@main
struct WebKitCheck {
    enum Failure: Error {
        case missingOptions
        case pageTimeout
        case unexpectedZone(String)
    }

    @MainActor
    static func waitForPage(_ view: WKWebView, condition: String) async throws {
        for _ in 0..<120 {
            try await Task.sleep(for: .milliseconds(50))
            if !view.isLoading, try await view.evaluateJavaScript(condition) as? Bool == true { return }
        }
        throw Failure.pageTimeout
    }

    @MainActor
    static func run() async throws {
        _ = NSApplication.shared
        let source = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let webExtension = try await WKWebExtension(resourceBaseURL: source)
        let context = WKWebExtensionContext(for: webExtension)
        let controller = WKWebExtensionController(configuration: .nonPersistent())
        context.grantedPermissions = Dictionary(
            uniqueKeysWithValues: webExtension.requestedPermissions.map { ($0, Date.distantFuture) })
        let pattern = try WKWebExtension.MatchPattern(string: "http://127.0.0.1/*")
        context.grantedPermissionMatchPatterns = [pattern: Date.distantFuture]
        try controller.load(context)
        if let error = context.errors.first { throw error }
        guard let config = context.webViewConfiguration, let url = context.optionsPageURL else {
            throw Failure.missingOptions
        }

        let options = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        options.load(URLRequest(url: url))
        try await waitForPage(options, condition: "document.querySelector('main')?.inert === false")

        // Seed an existing registration to exercise migration without a browser permission prompt.
        let zone = TimeZone.current.identifier == "Asia/Tokyo" ? "Europe/Paris" : "Asia/Tokyo"
        _ = try await options.callAsyncJavaScript(
            """
            const { load, api, save } = await import('./store.js')
            const { registration } = await import('./rules.js')
            await api.scripting.registerContentScripts([registration('http://127.0.0.1/*', zone)])
            const saved = await load(api, [zone])
            if (saved.rules[0]?.zone !== zone) throw Error('Could not read the registered time zone')
            await save(api, [zone], saved, { ...saved, rules: [{ ...saved.rules[0], group: 'Local' }] })
            if ((await load(api, [zone])).rules[0]?.group !== 'Local') throw Error('Group was not saved')
            """, arguments: ["zone": zone], in: nil, contentWorld: .page)

        let pageConfig = WKWebViewConfiguration()
        pageConfig.webExtensionController = controller
        let fixture = WKWebView(frame: .zero, configuration: pageConfig)
        fixture.load(URLRequest(url: URL(string: CommandLine.arguments[2])!))
        try await waitForPage(fixture, condition: "!!document.querySelector('#zone')?.textContent")
        let observed = try await fixture.evaluateJavaScript("document.querySelector('#zone').textContent")
        guard observed as? String == zone else { throw Failure.unexpectedZone(String(describing: observed)) }
        try controller.unload(context)
        print("Verified the options page, rule storage and local page formatting in WebKit.")
    }

    static func main() async {
        do {
            try await run()
        } catch {
            print("WebKit check failed", error)
            exit(1)
        }
    }
}
