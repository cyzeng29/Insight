import Capacitor
import Foundation
import Security

/// The few things the web part of the app cannot do itself. Used by app/src/platform/device.ts.
@objc(DevicePlugin)
public class DevicePlugin: CAPInstancePlugin, CAPBridgedPlugin {
    public let identifier = "DevicePlugin"
    public let jsName = "InsightDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "protectData", returnType: CAPPluginReturnPromise)
    ]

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
}
