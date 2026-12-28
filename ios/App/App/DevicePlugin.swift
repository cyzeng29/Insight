import AVFoundation
import Capacitor
import Foundation
import Security
import Speech
import UIKit
import WidgetKit

/// The few things the web part of the app cannot do itself. Used by app/src/platform/device.ts.
@objc(DevicePlugin)
public class DevicePlugin: CAPInstancePlugin, CAPBridgedPlugin {
    public let identifier = "DevicePlugin"
    public let jsName = "InsightDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "protectData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startListening", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopListening", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "tap", returnType: CAPPluginReturnPromise)
    ]
    /// Used on the main thread only.
    private lazy var listener = SpeechListener()

    private let tokenItem: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.insight.journal",
        kSecAttrAccount as String: "server-token"
    ]

    @objc func getToken(_ call: CAPPluginCall) {
        var query = tokenItem
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecItemNotFound {
            call.resolve(["token": NSNull()])
        } else if status == errSecSuccess, let data = found as? Data, let token = String(data: data, encoding: .utf8) {
            call.resolve(["token": token])
        } else {
            call.reject("Keychain read failed (\(status))")
        }
    }

    @objc func setToken(_ call: CAPPluginCall) {
        SecItemDelete(tokenItem as CFDictionary)
        guard let token = call.getString("token") else {
            call.resolve()
            return
        }
        var item = tokenItem
        item[kSecValueData as String] = Data(token.utf8)
        item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        if status == errSecSuccess {
            call.resolve()
        } else {
            call.reject("Keychain write failed (\(status))")
        }
    }

    /// New files in a folder take on its protection, so this also covers files SQLite creates later.
    @objc func protectData(_ call: CAPPluginCall) {
        let files = FileManager.default
        let protection: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.complete]
        do {
            // The same folder as iosDatabaseLocation in capacitor.config.json.
            let folder = try files.url(for: .libraryDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
                .appendingPathComponent("CapacitorDatabase", isDirectory: true)
            try files.setAttributes(protection, ofItemAtPath: folder.path)
            for name in try files.contentsOfDirectory(atPath: folder.path) {
                try files.setAttributes(protection, ofItemAtPath: folder.appendingPathComponent(name).path)
            }
            call.resolve()
        } catch {
            call.reject("Could not protect the database", nil, error)
        }
    }

    /// A light tap in the hand, when a ticket tears or a bar fills.
    @objc func tap(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            call.resolve()
        }
    }

    /// Hands the widget its questions. Without "json", it removes them.
    @objc func setWidget(_ call: CAPPluginCall) {
        do {
            if let json = call.getString("json") {
                try WidgetStore.save(json)
            } else {
                try WidgetStore.clear()
            }
            WidgetCenter.shared.reloadTimelines(ofKind: WidgetStore.kind)
            call.resolve()
        } catch {
            call.reject("Could not update the widget", nil, error)
        }
    }

    /// Resolves once the microphone is on. What is heard follows as "speech" events.
    @objc func startListening(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        let server = call.getBool("server") ?? false
        DispatchQueue.main.async {
            self.listener.onEvent = { [weak self] event in self?.notifyListeners("speech", data: event) }
            self.listener.start(id: id, server: server) { code in
                if let code = code {
                    call.reject("Could not listen", code)
                } else {
                    call.resolve()
                }
            }
        }
    }

    /// Resolves at once. The last words and an "end" event follow.
    @objc func stopListening(_ call: CAPPluginCall) {
        let id = call.getInt("id") ?? 0
        DispatchQueue.main.async {
            self.listener.stop(id: id)
            call.resolve()
        }
    }
}

/// Turns speech into words, on the iPhone itself where it can. Everything runs on the main thread, except the sound.
final class SpeechListener {
    /// The events for app/src/platform/speech.ts: "guess", "phrase", "level" and "end".
    var onEvent: (([String: Any]) -> Void)?

    private var engine = AVAudioEngine()
    private var recognizer: SFSpeechRecognizer?
    private var task: SFSpeechRecognitionTask?
    private var observers: [NSObjectProtocol] = []
    /// The start that counts now. A stop or a newer start changes it.
    private var id: Int?
    private var running = false
    private var opened = false
    private var stopping = false
    private var server = false
    /// Goes up with every request, so that a late answer to an old one is not heard.
    private var turn = 0
    private var turnBegan = Date()
    private var quickEnds = 0

    /// The request is changed on the main thread and fed from the sound's own thread.
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var lastLevel = Date.distantPast

    func start(id: Int, server: Bool, done: @escaping (String?) -> Void) {
        if let old = self.id { end(old, reason: nil) }
        guard let recognizer = SFSpeechRecognizer() ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")) else {
            return done("unavailable")
        }
        // Journal words stay on the phone, unless the user has agreed to Apple's servers.
        if !recognizer.supportsOnDeviceRecognition && !server { return done("needs-server") }
        self.id = id
        self.server = server
        self.recognizer = recognizer
        stopping = false
        quickEnds = 0
        let refuse = { [weak self] (code: String) in
            if self?.id == id { self?.id = nil }
            done(code)
        }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async { [weak self] in
                guard status == .authorized else { return refuse("denied") }
                guard self != nil else { return }
                AVAudioApplication.requestRecordPermission { granted in
                    DispatchQueue.main.async { [weak self] in
                        guard granted else { return refuse("denied") }
                        // Stopped while the questions were on the screen.
                        guard let self = self, self.id == id else { return done(nil) }
                        do {
                            self.watch(id)
                            try self.openMicrophone()
                            self.running = true
                            self.listen(id)
                            UIApplication.shared.isIdleTimerDisabled = true
                            done(nil)
                        } catch {
                            self.close()
                            refuse("no-microphone")
                        }
                    }
                }
            }
        }
    }

    func stop(id: Int) {
        guard self.id == id, !stopping else { return }
        guard running else { return end(id, reason: nil) }
        stopping = true
        closeMicrophone()
        feed(nil)?.endAudio()
        // The last words normally follow within a second.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.end(id, reason: nil) }
    }

    /// Ends for good. The web part keeps the last guess.
    private func end(_ id: Int, reason: String?) {
        guard self.id == id else { return }
        close()
        self.id = nil
        var event: [String: Any] = ["id": id, "kind": "end"]
        if let reason = reason { event["reason"] = reason }
        onEvent?(event)
    }

    private func close() {
        turn += 1
        task?.cancel()
        task = nil
        _ = feed(nil)
        closeMicrophone()
        running = false
        stopping = false
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers = []
        UIApplication.shared.isIdleTimerDisabled = false
    }

    /// Sets where the sound goes, and returns where it went before.
    @discardableResult
    private func feed(_ next: SFSpeechAudioBufferRecognitionRequest?) -> SFSpeechAudioBufferRecognitionRequest? {
        lock.lock()
        defer { lock.unlock() }
        let before = request
        request = next
        return before
    }

    /// Listens to one stretch of speech. The recognizer ends each after a while, and then the next one follows.
    private func listen(_ id: Int) {
        guard let recognizer = recognizer else { return }
        turn += 1
        turnBegan = Date()
        let turn = self.turn
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        request.addsPunctuation = true
        request.taskHint = .dictation
        feed(request)
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.id == id, self.turn == turn else { return }
                if let result = result {
                    let text = result.bestTranscription.formattedString
                    if !result.isFinal {
                        let pause = result.speechRecognitionMetadata != nil
                        self.onEvent?(["id": id, "kind": "guess", "text": text, "pause": pause])
                        if error == nil { return }
                        // It broke off. What was heard is kept, or the next stretch would replace it.
                        self.onEvent?(["id": id, "kind": "phrase", "text": ""])
                    } else {
                        self.onEvent?(["id": id, "kind": "phrase", "text": text])
                    }
                } else {
                    // Without new words. The last guess counts as said.
                    self.onEvent?(["id": id, "kind": "phrase", "text": ""])
                }
                self.next(id)
            }
        }
    }

    /// One stretch is over: goes on, unless the user has stopped or it keeps failing.
    private func next(_ id: Int) {
        if stopping { return end(id, reason: nil) }
        quickEnds = Date().timeIntervalSince(turnBegan) < 1 ? quickEnds + 1 : 0
        if quickEnds >= 3 { return end(id, reason: "lost") }
        listen(id)
    }

    private func openMicrophone() throws {
        let session = AVAudioSession.sharedInstance()
        // From here on there is something to close, also when the rest fails.
        opened = true
        try session.setCategory(.record, mode: .measurement, options: .duckOthers)
        try session.setActive(true, options: .notifyOthersOnDeactivation)
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        // A tap without a microphone would crash the app.
        guard format.sampleRate > 0, format.channelCount > 0 else { throw CocoaError(.featureUnsupported) }
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in self?.hear(buffer) }
        engine.prepare()
        try engine.start()
    }

    private func closeMicrophone() {
        guard opened else { return }
        opened = false
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        // Music that was playing before comes back.
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// Runs on the sound's own thread.
    private func hear(_ buffer: AVAudioPCMBuffer) {
        lock.lock()
        request?.append(buffer)
        let now = Date()
        let due = now.timeIntervalSince(lastLevel) > 0.06
        if due { lastLevel = now }
        lock.unlock()
        guard due, let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
        let decibels = 10 * log10(max(sum / Float(buffer.frameLength), 1e-9))
        // From a quiet room, at about -55, to a voice close by, at about -15.
        let level = Double(min(1, max(0, (decibels + 55) / 40)))
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let id = self.id, self.running, !self.stopping else { return }
            self.onEvent?(["id": id, "kind": "level", "level": level])
        }
    }

    /// A phone call, another app or a locked phone ends it. New headphones do not.
    private func watch(_ id: Int) {
        let center = NotificationCenter.default
        func on(_ name: Notification.Name, _ action: @escaping (Notification) -> Void) {
            observers.append(center.addObserver(forName: name, object: nil, queue: .main, using: action))
        }
        on(AVAudioSession.interruptionNotification) { [weak self] note in
            let type = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            if type == AVAudioSession.InterruptionType.began.rawValue { self?.end(id, reason: "interrupted") }
        }
        on(AVAudioSession.mediaServicesWereResetNotification) { [weak self] _ in
            self?.end(id, reason: "lost")
            // After a reset, the old engine never works again.
            self?.engine = AVAudioEngine()
        }
        on(UIApplication.didEnterBackgroundNotification) { [weak self] _ in self?.end(id, reason: "interrupted") }
        on(.AVAudioEngineConfigurationChange) { [weak self] _ in
            guard let self = self, self.id == id, self.running, !self.stopping, !self.engine.isRunning else { return }
            do {
                try self.openMicrophone()
            } catch {
                self.end(id, reason: "no-microphone")
            }
        }
    }
}
