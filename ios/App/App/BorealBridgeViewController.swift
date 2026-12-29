import Capacitor
import UIKit
import LocalAuthentication
import UniformTypeIdentifiers
import AuthenticationServices // BF_PORTAL_v864_NATIVE_PASSKEYS
import Speech // BF_PORTAL_HEY_MAYA_v1
import AVFoundation // BF_PORTAL_HEY_MAYA_v1

class BorealBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(WidgetBridgePlugin())
        // BF_PORTAL_FACE_ID_v243
        bridge?.registerPluginInstance(BiometricUnlockPlugin())
        // BF_PORTAL_IPAD_WIRING_v238 - Quick Look, Pencil and card scan were never registered.
        bridge?.registerPluginInstance(IPadWorkstationPlugin())
        bridge?.registerPluginInstance(PortalLauncherPlugin()) // BF_PORTAL_BLOCK_v556
        bridge?.registerPluginInstance(BorealVoicePlugin()) // BF_PORTAL_v817_IPAD_VOIP
        bridge?.registerPluginInstance(NativeFilePickerPlugin()) // BF_PORTAL_v842_MAC_FILE_PICKER
        bridge?.registerPluginInstance(NativePasskeyPlugin()) // BF_PORTAL_v864_NATIVE_PASSKEYS
        bridge?.registerPluginInstance(MayaWakeWordPlugin()) // BF_PORTAL_HEY_MAYA_v1
        // BF_PORTAL_v843_MAC_UPLOADS - Safari's Develop menu can inspect the app, so an upload problem can be seen.
        if #available(iOS 16.4, *) { bridge?.webView?.isInspectable = true }
    }

    // BF_PORTAL_v823_KEYBOARD - hardware-keyboard shortcuts the iPad lists when you hold Cmd. Each one is handed to
    // the web app as a "boreal:shortcut" event (useCommandShortcuts / useKeyboardShortcuts act on it), so the iPad and
    // the browser run the same code.
    override var keyCommands: [UIKeyCommand]? {
        let entries: [(input: String, modifiers: UIKeyModifierFlags, title: String, action: String)] = [
            ("k", .command, "Ask Maya", "focus-maya"),
            ("1", .command, "Application tab", "tab-1"),
            ("2", .command, "Banking Analysis tab", "tab-2"),
            ("3", .command, "Financials tab", "tab-3"),
            ("4", .command, "Documents tab", "tab-4"),
            ("d", [.command, .shift], "Go to Dashboard", "go-dashboard"),
            ("p", [.command, .shift], "Go to Pipeline", "go-pipeline"),
            ("c", [.command, .shift], "Go to CRM", "go-crm"),
            ("m", [.command, .shift], "Go to Communications", "go-communications"),
            ("t", [.command, .shift], "Go to Tasks", "go-tasks"),
            ("/", .command, "Keyboard shortcuts", "help"),
        ]
        return entries.map { entry in
            let command = UIKeyCommand(title: entry.title, action: #selector(borealShortcut(_:)), input: entry.input,
                                       modifierFlags: entry.modifiers, propertyList: entry.action)
            command.wantsPriorityOverSystemBehavior = true
            return command
        }
    }

    @objc private func borealShortcut(_ sender: UIKeyCommand) {
        guard let action = sender.propertyList as? String,
              action.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else { return }
        bridge?.webView?.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('boreal:shortcut', { detail: '\(action)' }))",
            completionHandler: nil
        )
    }
}

// BF_PORTAL_FACE_ID_v243
// Face ID / Touch ID with device passcode fallback. Lives in this file because it
// is already in the App target, so no Xcode project edit is needed.
@objc(BiometricUnlockPlugin)
public class BiometricUnlockPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BiometricUnlockPlugin"
    public let jsName = "BiometricUnlock"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        let context = LAContext()
        var error: NSError?
        let available = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        var type = "none"
        if available {
            switch context.biometryType {
            case .faceID: type = "faceID"
            case .touchID: type = "touchID"
            default: type = "faceID"
            }
        }
        call.resolve(["available": available, "biometryType": type])
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Unlock Boreal Portal"
        let context = LAContext()
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, _ in
            DispatchQueue.main.async { call.resolve(["ok": success]) }
        }
    }
}

// BF_PORTAL_v842_MAC_FILE_PICKER
// On a Mac the iPad app's web file picker (WebKit's WKFileUploadPanel) crashed the app when files came from OneDrive:
// "index 0 beyond bounds for empty array" inside -[WKFileUploadPanel documentPicker:didPickDocumentsAtURLs:], before
// any of our code ran (Oct 22). This picker asks the system for copies (asCopy: true), so cloud files are downloaded
// first, and hands the web app paths it can read. The web app uses it only on a Mac (status().onMac); the iPad keeps
// WebKit's picker with its camera and photo options. Lives in this file because it is already in the App target.
@objc(NativeFilePickerPlugin)
public class NativeFilePickerPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "NativeFilePickerPlugin"
    public let jsName = "NativeFilePicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["onMac": ProcessInfo.processInfo.isiOSAppOnMac])
    }

    @objc func pick(_ call: CAPPluginCall) {
        let multiple = call.getBool("multiple") ?? false
        let accept = call.getString("accept") ?? ""
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("The file picker is not available right now.")
                return
            }
            // A picker left open from an earlier tap is answered as cancelled, so its promise never hangs.
            self.pending?.resolve(["files": [] as [Any]])
            self.pending = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: NativeFilePickerPlugin.types(for: accept), asCopy: true)
            picker.allowsMultipleSelection = multiple
            picker.delegate = self
            presenter.present(picker, animated: true)
        }
    }

    /// The <input accept="..."> list ("application/pdf,.docx,image/*") as content types; anything when empty.
    static func types(for accept: String) -> [UTType] {
        var out: [UTType] = []
        for raw in accept.split(separator: ",") {
            let token = raw.trimmingCharacters(in: .whitespaces).lowercased()
            if token.isEmpty { continue }
            if token.hasPrefix(".") {
                if let type = UTType(filenameExtension: String(token.dropFirst())) { out.append(type) }
            } else if token == "image/*" {
                out.append(.image)
            } else if token == "video/*" {
                out.append(.movie)
            } else if token == "audio/*" {
                out.append(.audio)
            } else if let type = UTType(mimeType: token) {
                out.append(type)
            }
        }
        return out.isEmpty ? [.item] : out
    }

    // BF_PORTAL_v843_MAC_UPLOADS - the file contents go back in the answer itself (base64), so the web app does not
    // have to fetch them from a capacitor:// address (v842 did, and on the Mac nothing arrived). Read off the main
    // thread; any file that cannot be read is named in "failed" so the web app can say so.
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = pending else { return }
        pending = nil
        DispatchQueue.global(qos: .userInitiated).async {
            var files: [[String: Any]] = []
            var failed: [[String: Any]] = []
            for url in urls {
                let name = url.lastPathComponent
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                var coordError: NSError?
                var data: Data?
                var readError: Error?
                NSFileCoordinator().coordinate(readingItemAt: url, options: [.withoutChanges], error: &coordError) { readable in
                    do { data = try Data(contentsOf: readable) } catch { readError = error }
                }
                if let data = data {
                    let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
                    files.append(["name": name, "mimeType": mime, "size": data.count, "data": data.base64EncodedString()])
                } else {
                    let problem: Error? = readError ?? (coordError as Error?)
                    let reason = problem?.localizedDescription ?? "the file could not be read"
                    failed.append(["name": name, "reason": reason])
                }
                try? FileManager.default.removeItem(at: url) // asCopy: our own copy
            }
            call.resolve(["files": files, "failed": failed])
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pending?.resolve(["files": [] as [Any]])
        pending = nil
    }
}

// BF_PORTAL_v864_NATIVE_PASSKEYS
// The web app runs from capacitor://localhost, which is not https://staff.boreal.financial, so WebKit's WebAuthn in
// the app's web view either is missing (window.PublicKeyCredential undefined) or refuses the staff relying party.
// That is why the iPad app - and the same app on a Mac ("Designed for iPad") - only offered the texted code. Passkeys
// go through Apple's native API instead (ASAuthorizationPlatformPublicKeyCredentialProvider), which works on iPadOS
// 16+ and on Apple silicon Macs, for an app whose Associated Domains entitlement lists webcredentials:<RP ID> and whose
// RP domain serves /.well-known/apple-app-site-association naming this app. The answers are returned in the same JSON
// shape as @simplewebauthn/browser, so BF-Server verifies them unchanged (origin https://<RP ID>).
// Lives in this file because it is already in the App target, so no Xcode project edit is needed.
@objc(NativePasskeyPlugin)
public class NativePasskeyPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "NativePasskeyPlugin"
    public let jsName = "NativePasskey"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?
    private var controller: ASAuthorizationController?

    @objc func status(_ call: CAPPluginCall) {
        if #available(iOS 16.0, *) {
            call.resolve(["available": true, "onMac": ProcessInfo.processInfo.isiOSAppOnMac])
        } else {
            call.resolve(["available": false, "onMac": false])
        }
    }

    static func b64urlDecode(_ s: String) -> Data? {
        var b = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while b.count % 4 != 0 { b += "=" }
        return Data(base64Encoded: b)
    }

    static func b64url(_ d: Data) -> String {
        return d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private func credentialIds(_ call: CAPPluginCall, _ key: String) -> [Data] {
        let list = call.getArray(key, JSObject.self) ?? []
        return list.compactMap { ($0["id"] as? String).flatMap(NativePasskeyPlugin.b64urlDecode) }
    }

    @objc func register(_ call: CAPPluginCall) {
        guard #available(iOS 16.0, *) else { call.reject("Passkeys need iPadOS 16 or later.", "unsupported"); return }
        guard let rpId = call.getString("rpId"), !rpId.isEmpty,
              let challenge = call.getString("challenge").flatMap(NativePasskeyPlugin.b64urlDecode),
              let userId = call.getString("userId").flatMap(NativePasskeyPlugin.b64urlDecode),
              let userName = call.getString("userName") else {
            call.reject("The passkey options were incomplete.", "invalid_options")
            return
        }
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialRegistrationRequest(challenge: challenge, name: userName, userID: userId)
        if #available(iOS 17.4, *) {
            request.excludedCredentials = credentialIds(call, "excludeCredentials").map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
        }
        run(request, call)
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        guard #available(iOS 16.0, *) else { call.reject("Passkeys need iPadOS 16 or later.", "unsupported"); return }
        guard let rpId = call.getString("rpId"), !rpId.isEmpty,
              let challenge = call.getString("challenge").flatMap(NativePasskeyPlugin.b64urlDecode) else {
            call.reject("The passkey options were incomplete.", "invalid_options")
            return
        }
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
        let request = provider.createCredentialAssertionRequest(challenge: challenge)
        request.allowedCredentials = credentialIds(call, "allowCredentials").map { ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0) }
        run(request, call)
    }

    private func run(_ request: ASAuthorizationRequest, _ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // A request left open from an earlier tap is answered as cancelled, so its promise never hangs.
            self.pending?.reject("Cancelled.", "cancelled")
            self.pending = call
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.controller = controller
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pending else { return }
        pending = nil
        self.controller = nil
        if #available(iOS 16.0, *) {
            if let reg = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialRegistration {
                let id = NativePasskeyPlugin.b64url(reg.credentialID)
                call.resolve([
                    "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform",
                    "clientExtensionResults": [String: Any](),
                    "response": [
                        "clientDataJSON": NativePasskeyPlugin.b64url(reg.rawClientDataJSON),
                        "attestationObject": NativePasskeyPlugin.b64url(reg.rawAttestationObject ?? Data()),
                        "transports": ["internal", "hybrid"]
                    ]
                ])
                return
            }
            if let assertion = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion {
                let id = NativePasskeyPlugin.b64url(assertion.credentialID)
                call.resolve([
                    "id": id, "rawId": id, "type": "public-key", "authenticatorAttachment": "platform",
                    "clientExtensionResults": [String: Any](),
                    "response": [
                        "clientDataJSON": NativePasskeyPlugin.b64url(assertion.rawClientDataJSON),
                        "authenticatorData": NativePasskeyPlugin.b64url(assertion.rawAuthenticatorData),
                        "signature": NativePasskeyPlugin.b64url(assertion.signature),
                        "userHandle": NativePasskeyPlugin.b64url(assertion.userID)
                    ]
                ])
                return
            }
        }
        call.reject("Unexpected passkey answer.", "unexpected")
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pending else { return }
        pending = nil
        self.controller = nil
        let code = (error as? ASAuthorizationError)?.code
        if code == .canceled {
            call.reject("Passkey cancelled.", "cancelled")
        } else {
            // Most often: the Associated Domains entitlement or apple-app-site-association is not in place yet.
            call.reject(error.localizedDescription, "failed")
        }
    }
}


// BF_PORTAL_HEY_MAYA_v1 (Todd 2026-12-29) - "Hey Maya" while the portal is open and in front. Speech is turned into
// text ON THE DEVICE (requiresOnDeviceRecognition): nothing leaves the iPad until the words "hey Maya" are heard, and
// then only the command that follows them is handed to the web app (which sends it to Maya). Stops when the app goes
// to the background. The web app starts and stops it (off by default, muted on calls, 30-minute idle switch-off).
public class MayaWakeWordPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MayaWakeWordPlugin"
    public let jsName = "MayaWakeWord"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var running = false
    private var awake = false
    private var commandTimer: Timer?
    private var lastCommand = ""
    private var observers: [NSObjectProtocol] = []

    public override func load() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.halt(reason: "background")
        })
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] _ in
            self?.halt(reason: "interrupted")
        })
    }

    private var onDevice: Bool { recognizer?.supportsOnDeviceRecognition ?? false }

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["available": onDevice, "running": running])
    }

    @objc func start(_ call: CAPPluginCall) {
        guard onDevice, let recognizer = recognizer, recognizer.isAvailable else {
            call.resolve(["ok": false, "error": "not_on_device"]); return
        }
        SFSpeechRecognizer.requestAuthorization { auth in
            DispatchQueue.main.async {
                guard auth == .authorized else { call.resolve(["ok": false, "error": "speech_denied"]); return }
                AVAudioSession.sharedInstance().requestRecordPermission { granted in
                    DispatchQueue.main.async {
                        guard granted else { call.resolve(["ok": false, "error": "mic_denied"]); return }
                        do {
                            try self.begin()
                            call.resolve(["ok": true])
                        } catch {
                            self.halt(reason: "error")
                            call.resolve(["ok": false, "error": "start_failed"])
                        }
                    }
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.halt(reason: "stopped")
            call.resolve(["ok": true])
        }
    }

    private func begin() throws {
        if running { return }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetooth])
        try session.setActive(true, options: .notifyOthersOnDeactivation)
        let input = engine.inputNode
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { [weak self] buffer, _ in
            self?.request?.append(buffer)
        }
        engine.prepare()
        try engine.start()
        running = true
        startTask()
        notifyListeners("state", data: ["running": true])
    }

    /// One recognition task at a time; a task ends after a pause or about a minute, so a new one starts.
    private func startTask() {
        guard running, let recognizer = recognizer else { return }
        task?.cancel()
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.requiresOnDeviceRecognition = true
        req.shouldReportPartialResults = true
        request = req
        awake = false
        lastCommand = ""
        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async { self?.handle(result: result, error: error) }
        }
    }

    private func handle(result: SFSpeechRecognitionResult?, error: Error?) {
        guard running else { return }
        if let text = result?.bestTranscription.formattedString {
            let lower = text.lowercased()
            if let range = lower.range(of: "hey maya", options: .backwards) ?? lower.range(of: "hey myah", options: .backwards) {
                if !awake {
                    awake = true
                    notifyListeners("wake", data: [:])
                }
                lastCommand = String(text[range.upperBound...]).trimmingCharacters(in: CharacterSet(charactersIn: " ,.!?"))
                // The command ends after 1.5 seconds without new words.
                commandTimer?.invalidate()
                commandTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in self?.finishCommand() }
            }
        }
        if error != nil || (result?.isFinal ?? false) {
            if awake { finishCommand() } else { startTask() }
        }
    }

    private func finishCommand() {
        commandTimer?.invalidate()
        commandTimer = nil
        let command = lastCommand
        awake = false
        lastCommand = ""
        notifyListeners("command", data: ["text": command])
        startTask()
    }

    private func halt(reason: String) {
        commandTimer?.invalidate()
        commandTimer = nil
        task?.cancel()
        task = nil
        request?.endAudio()
        request = nil
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        let wasRunning = running
        running = false
        awake = false
        if wasRunning {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            notifyListeners("state", data: ["running": false, "reason": reason])
        }
    }
}
