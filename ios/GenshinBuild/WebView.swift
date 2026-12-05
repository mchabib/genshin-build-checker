import SwiftUI
import WebKit

/// UI web asli (backend/public/index.html) + backend yang di-bundle ke server.js, jalan lokal di WKWebView.
/// Tidak ada server: request /api/* diproses di dalam halaman, file & HTTP lewat jembatan "gbc" (Bridge.swift).
struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "gbc")
        config.websiteDataStore = .default()

        let webView = WKWebView(frame: .zero, configuration: config)
        let bg = UIColor(red: 10 / 255, green: 12 / 255, blue: 22 / 255, alpha: 1)
        webView.isOpaque = false
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }

        if let web = Bundle.main.url(forResource: "Web", withExtension: nil) {
            webView.loadFileURL(web.appendingPathComponent("index.html"), allowingReadAccessTo: web)
        } else {
            webView.loadHTMLString("<h3 style='color:#fff'>Folder Web tidak ada di bundle</h3>", baseURL: nil)
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage,
            replyHandler: @escaping (Any?, String?) -> Void
        ) {
            guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
                replyHandler(nil, "pesan tidak valid")
                return
            }
            if op == "http" {
                Task {
                    let result = await Bridge.http(body)
                    await MainActor.run { replyHandler(result, nil) }
                }
                return
            }
            DispatchQueue.global(qos: .userInitiated).async {
                let result = Bridge.fs(op, body)
                DispatchQueue.main.async { replyHandler(result, nil) }
            }
        }

        // Link luar (KQM guide, dsb.) dibuka di Safari, bukan di dalam aplikasi.
        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction,
            decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
        ) {
            if let url = navigationAction.request.url,
               let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https",
               navigationAction.targetFrame?.isMainFrame ?? true {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(
            _ webView: WKWebView,
            createWebViewWith configuration: WKWebViewConfiguration,
            for navigationAction: WKNavigationAction,
            windowFeatures: WKWindowFeatures
        ) -> WKWebView? {
            if let url = navigationAction.request.url { UIApplication.shared.open(url) }
            return nil
        }
    }
}
