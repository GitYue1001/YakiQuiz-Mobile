import UIKit
import WebKit
import Foundation

/// Serves bundled `assets/` over `yakiquiz://app/...` so WKWebView has a stable origin
/// for `localStorage` persistence across launches with zero network dependency.
final class LocalAssetSchemeHandler: NSObject, WKURLSchemeHandler {
    private let assetsRoot: URL

    init(assetsRoot: URL) {
        self.assetsRoot = assetsRoot
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let reqURL = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(NSError(domain: "YakiQuiz", code: 400))
            return
        }
        var rel = reqURL.path
        if rel.isEmpty || rel == "/" { rel = "/index.html" }
        while rel.hasPrefix("/") { rel.removeFirst() }

        let target = assetsRoot.appendingPathComponent(rel).standardizedFileURL
        guard target.path.hasPrefix(assetsRoot.standardizedFileURL.path),
              let data = try? Data(contentsOf: target) else {
            let resp = HTTPURLResponse(url: reqURL, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!
            urlSchemeTask.didReceive(resp)
            urlSchemeTask.didFinish()
            return
        }

        let mime = Self.mimeType(for: target.pathExtension.lowercased())
        let headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache"
        ]
        let resp = HTTPURLResponse(url: reqURL, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(resp)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for ext: String) -> String {
        switch ext {
        case "html", "htm": return "text/html; charset=utf-8"
        case "js", "mjs":   return "application/javascript; charset=utf-8"
        case "css":         return "text/css; charset=utf-8"
        case "json":        return "application/json; charset=utf-8"
        case "svg":         return "image/svg+xml"
        case "png":         return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "woff2":       return "font/woff2"
        default:            return "application/octet-stream"
        }
    }
}

final class MainViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private var webView: WKWebView!
    private let ttsEngine = JaTtsEngine()
    private let impactLight = UIImpactFeedbackGenerator(style: .light)
    private let defaults = UserDefaults.standard

    private var isDarkUI: Bool = true
    private var themeMode: String = "system"

    override var preferredStatusBarStyle: UIStatusBarStyle {
        isDarkUI ? .lightContent : .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        themeMode = defaults.string(forKey: "theme_mode") ?? "system"
        isDarkUI = resolveDark(for: traitCollection)
        applyChromeColors(dark: isDarkUI)

        guard let assetsRoot = Bundle.main.resourceURL?.appendingPathComponent("assets", isDirectory: true) else {
            return
        }

        let contentController = WKUserContentController()
        contentController.add(self, name: "yqBridge")

        // Inject synchronous Android-compatible bridge shim at document start
        let initCaps = makeCapsJson()
        let sysDarkInit = (traitCollection.userInterfaceStyle == .dark) ? "true" : "false"
        let shimJS = """
        (function() {
          window.__yqSysDark = \(sysDarkInit);
          window.__yqCaps = \(initCaps);
          window.Android = {
            isSystemDark: function() { return !!window.__yqSysDark; },
            setThemeMode: function(mode) {
              try { window.webkit.messageHandlers.yqBridge.postMessage({ act: 'setThemeMode', mode: String(mode || 'system') }); } catch (e) {}
            },
            setTheme: function(dark) {
              try { window.webkit.messageHandlers.yqBridge.postMessage({ act: 'setTheme', dark: !!dark }); } catch (e) {}
            },
            ttsCaps: function() { return JSON.stringify(window.__yqCaps); },
            ttsAvailable: function() { return !!(window.__yqCaps.local || window.__yqCaps.sysJa); },
            speakJa: function(text, rate, isKana, id) {
              try {
                window.webkit.messageHandlers.yqBridge.postMessage({
                  act: 'speakJa',
                  text: String(text || ''),
                  rate: Number(rate || 1),
                  isKana: !!isKana,
                  id: String(id || '')
                });
              } catch (e) {}
            },
            speakJaWithAccent: function(text, rate, isKana, id, accent, reading) {
              try {
                var a = (accent === undefined || accent === null) ? -1 : Number(accent);
                if (!isFinite(a)) a = -1;
                window.webkit.messageHandlers.yqBridge.postMessage({
                  act: 'speakJa',
                  text: String(text || ''),
                  rate: Number(rate || 1),
                  isKana: !!isKana,
                  id: String(id || ''),
                  accent: Math.trunc(a),
                  reading: String(reading || '')
                });
              } catch (e) {}
            },
            stopSpeak: function() {
              try { window.webkit.messageHandlers.yqBridge.postMessage({ act: 'stopSpeak' }); } catch (e) {}
            },
            vibrate: function(ms) {
              try { window.webkit.messageHandlers.yqBridge.postMessage({ act: 'vibrate', ms: Number(ms || 12) }); } catch (e) {}
            },
            setVoiceStyle: function(styleId) {
              try { window.webkit.messageHandlers.yqBridge.postMessage({ act: 'setVoiceStyle', styleId: Number(styleId) }); } catch (e) {}
            },
            getVoiceStyle: function() {
              var v = window.__yqCaps ? window.__yqCaps.voiceStyle : undefined;
              return (typeof v === 'number') ? v : 10005;
            }
          };
        })();
        """
        contentController.addUserScript(WKUserScript(source: shimJS, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        // Safe-area top/bottom inset & iOS polish for v2.6 topbar, drawer, immersive quiz/result
        let iosSafeCss = """
        (function() {
          var s = document.createElement('style');
          s.textContent = '#view{padding-top:calc(52px + env(safe-area-inset-top));}body.immersive #view{padding-top:0;}.quiz-top,.result-top{padding-top:calc(12px + env(safe-area-inset-top));}.drawer{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);}body{-webkit-user-select:none;-webkit-touch-callout:none;}input,textarea{-webkit-user-select:text;}';
          (document.head || document.documentElement).appendChild(s);
        })();
        """
        contentController.addUserScript(WKUserScript(source: iosSafeCss, injectionTime: .atDocumentEnd, forMainFrameOnly: true))

        let config = WKWebViewConfiguration()
        config.userContentController = contentController
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(LocalAssetSchemeHandler(assetsRoot: assetsRoot), forURLScheme: "yakiquiz")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.backgroundColor = isDarkUI
            ? UIColor(red: 0x11/255.0, green: 0x11/255.0, blue: 0x13/255.0, alpha: 1)
            : UIColor(red: 0xF4/255.0, green: 0xF4/255.0, blue: 0xF2/255.0, alpha: 1)
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        // Native iOS left-edge swipe back -> unified JS navigation history stack
        let edgeBack = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleEdgeBack(_:)))
        edgeBack.edges = .left
        view.addGestureRecognizer(edgeBack)

        ttsEngine.onStateChanged = { [weak self] in
            DispatchQueue.main.async {
                self?.pushTtsStateToWeb()
            }
        }
        ttsEngine.warmUp()

        if let url = URL(string: "yakiquiz://app/index.html") {
            webView.load(URLRequest(url: url))
        }
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        guard traitCollection.hasDifferentColorAppearance(comparedTo: previousTraitCollection) else { return }
        let sysDark = traitCollection.userInterfaceStyle == .dark
        if themeMode == "system" {
            isDarkUI = sysDark
            applyChromeColors(dark: sysDark)
        }
        evalJS("window.__yqSysDark=\(sysDark ? "true" : "false");window.__onSystemThemeChanged && window.__onSystemThemeChanged(\(sysDark ? "true" : "false"));")
    }

    private func resolveDark(for traits: UITraitCollection) -> Bool {
        if themeMode == "dark" { return true }
        if themeMode == "light" { return false }
        return traits.userInterfaceStyle == .dark
    }

    @objc private func handleEdgeBack(_ gr: UIScreenEdgePanGestureRecognizer) {
        if gr.state == .recognized || (gr.state == .ended && gr.translation(in: view).x > 48) {
            evalJS("window.__onBack && window.__onBack();")
        }
    }

    private func applyChromeColors(dark: Bool) {
        let bg = dark
            ? UIColor(red: 0x11/255.0, green: 0x11/255.0, blue: 0x13/255.0, alpha: 1)
            : UIColor(red: 0xF4/255.0, green: 0xF4/255.0, blue: 0xF2/255.0, alpha: 1)
        view.backgroundColor = bg
        webView?.backgroundColor = bg
        webView?.scrollView.backgroundColor = bg
        setNeedsStatusBarAppearanceUpdate()
    }

    private func makeCapsJson() -> String {
        let local = ttsEngine.isReady ? "true" : "false"
        let loading = ttsEngine.isLoading ? "true" : "false"
        let sysJa = ttsEngine.hasSystemJapanese ? "true" : "false"
        let st = ttsEngine.statusText.replacingOccurrences(of: "\"", with: "\\\"")
        let voiceStyle = ttsEngine.getVoiceStyle()
        return "{\"local\":\(local),\"loading\":\(loading),\"sysJa\":\(sysJa),\"state\":\"\(st)\",\"waitMs\":\(JaTtsEngine.initWaitMs),\"voiceStyle\":\(voiceStyle)}"
    }

    private func pushTtsStateToWeb() {
        let json = makeCapsJson()
        let readyCall = (ttsEngine.isReady || ttsEngine.hasSystemJapanese) ? "window.__ttsReady && window.__ttsReady();" : ""
        evalJS("window.__yqCaps=\(json);window.__ttsCaps && window.__ttsCaps(\(json));\(readyCall)")
    }

    private func evalJS(_ js: String) {
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    // MARK: - WKScriptMessageHandler
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let act = body["act"] as? String else { return }

        switch act {
        case "checkRelease":
            let id = (body["id"] as? String) ?? ""
            guard id.range(of: "^[0-9]{1,20}$", options: .regularExpression) != nil else { return }
            guard message.frameInfo.isMainFrame,
                  let endpoint = URL(string: "https://api.github.com/repos/Rensama808/YakiQuiz-Mobile/releases/latest") else { return }
            let installedVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""
            var request = URLRequest(url: endpoint, timeoutInterval: 14)
            request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
            request.setValue("YakiQuiz-Mobile-Update-Checker", forHTTPHeaderField: "User-Agent")
            URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
                let status = error == nil ? ((response as? HTTPURLResponse)?.statusCode ?? 0) : 0
                let body = data ?? Data()
                let payload = status == 200 && body.count <= 262144 ? String(decoding: body, as: UTF8.self) : ""
                let args: [Any] = [id, installedVersion, status, payload]
                guard let encoded = try? JSONSerialization.data(withJSONObject: args) else { return }
                let jsArgs = String(decoding: encoded, as: UTF8.self)
                self?.evalJS("window.YQ && YQ.Update && YQ.Update.receive.apply(null, \(jsArgs));")
            }.resume()

        case "openRelease":
            guard message.frameInfo.isMainFrame, let string = body["url"] as? String,
                  let url = URL(string: string), url.host?.lowercased() == "github.com", url.scheme == "https",
                  url.user == nil, url.password == nil, url.port == nil, url.query == nil, url.fragment == nil else { return }
            let allowed = url.path == "/Rensama808/YakiQuiz-Mobile/releases" ||
                url.path.range(of: "^/Rensama808/YakiQuiz-Mobile/releases/download/v?[0-9]+\\.[0-9]+\\.[0-9]+/YakiQuiz-iOS-[0-9]+\\.[0-9]+\\.[0-9]+\\.ipa$", options: .regularExpression) != nil
            guard allowed else { return }
            DispatchQueue.main.async { UIApplication.shared.open(url) }

        case "setThemeMode":
            let mode = (body["mode"] as? String) ?? "system"
            themeMode = mode
            defaults.set(mode, forKey: "theme_mode")
            isDarkUI = resolveDark(for: traitCollection)
            applyChromeColors(dark: isDarkUI)

        case "setTheme":
            let dark = (body["dark"] as? Bool) ?? true
            isDarkUI = dark
            applyChromeColors(dark: dark)

        case "speakJa":
            let text = (body["text"] as? String) ?? ""
            let rate = (body["rate"] as? Double) ?? 1.0
            let isKana = (body["isKana"] as? Bool) ?? false
            let id = (body["id"] as? String) ?? ""
            let accent = (body["accent"] as? NSNumber)?.intValue ?? -1
            let reading = (body["reading"] as? String) ?? ""
            ttsEngine.speak(
                text: text, rate: rate, isKana: isKana, id: id,
                accent: accent, reading: reading,
                onTimings: { [weak self] timingsId, timingsJson in
                    // The engine invokes this on the main thread as AVAudioPlayer starts.
                    let escaped = timingsId
                        .replacingOccurrences(of: "\\", with: "\\\\")
                        .replacingOccurrences(of: "\"", with: "\\\"")
                    self?.evalJS("window.__onTtsTimings && window.__onTtsTimings(\"\(escaped)\", \(timingsJson));")
                }
            ) { [weak self] doneId, ok in
                let escaped = doneId.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
                self?.evalJS("window.__onNativeTtsDone && window.__onNativeTtsDone(\"\(escaped)\", \(ok ? "true" : "false"));")
            }

        case "stopSpeak":
            ttsEngine.stop()

        case "setVoiceStyle":
            let styleId = (body["styleId"] as? NSNumber)?.intValue ?? 10005
            ttsEngine.setVoiceStyle(styleId)
            // Refresh window.__yqCaps.voiceStyle so getVoiceStyle()/ttsCaps() stay current.
            pushTtsStateToWeb()

        case "vibrate":
            impactLight.prepare()
            impactLight.impactOccurred()

        default:
            break
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pushTtsStateToWeb()
    }
}
