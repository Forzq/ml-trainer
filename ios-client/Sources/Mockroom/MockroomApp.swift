import SwiftUI
import UIKit
import WebKit

@main
struct MockroomApp: App {
    var body: some Scene {
        WindowGroup {
            MockroomScreen()
        }
    }
}

private struct MockroomScreen: View {
    @State private var failure = false
    @State private var retry = 0

    var body: some View {
        ZStack {
            MockroomWebView(failure: $failure, retry: retry)
            if failure {
                VStack(spacing: 16) {
                    Text("Не удалось открыть Mockroom")
                        .font(.headline)
                    Text("Проверь подключение к интернету и попробуй ещё раз.")
                        .foregroundStyle(.secondary)
                    Button("Повторить") {
                        failure = false
                        retry += 1
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.purple)
                }
                .multilineTextAlignment(.center)
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(.background)
            }
        }
    }
}

private struct MockroomWebView: UIViewRepresentable {
    @Binding var failure: Bool
    let retry: Int

    static let home = URL(string: "https://mockroom.dynv6.net/")!

    func makeCoordinator() -> Coordinator {
        Coordinator(failure: $failure, retry: retry)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.load(URLRequest(url: Self.home))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        guard context.coordinator.retry != retry else { return }
        context.coordinator.retry = retry
        if view.reload() == nil {
            view.load(URLRequest(url: Self.home))
        }
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let failure: Binding<Bool>
        var retry: Int

        init(failure: Binding<Bool>, retry: Int) {
            self.failure = failure
            self.retry = retry
        }

        private func isMockroom(_ url: URL) -> Bool {
            url.scheme == "https" && url.host == MockroomWebView.home.host
                && (url.port == nil || url.port == 443)
        }

        func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            if isMockroom(url) {
                if action.targetFrame == nil {
                    view.load(action.request)
                    return .cancel
                }
                return .allow
            }
            if action.navigationType == .linkActivated, url.scheme == "https", action.sourceFrame.isMainFrame {
                await UIApplication.shared.open(url)
            }
            return .cancel
        }

        func webView(
            _ view: WKWebView,
            requestMediaCapturePermissionFor origin: WKSecurityOrigin,
            initiatedByFrame frame: WKFrameInfo,
            type: WKMediaCaptureType
        ) async -> WKPermissionDecision {
            guard frame.isMainFrame, origin.protocol == "https",
                origin.host == MockroomWebView.home.host,
                origin.port == 0 || origin.port == 443, type == .microphone
            else { return .deny }
            return .prompt
        }

        func webView(_ view: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: any Error) {
            if (error as NSError).code != NSURLErrorCancelled {
                failure.wrappedValue = true
            }
        }

        func webViewWebContentProcessDidTerminate(_ view: WKWebView) {
            failure.wrappedValue = true
        }
    }
}
