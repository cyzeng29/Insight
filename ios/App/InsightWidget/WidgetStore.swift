import Foundation

struct WidgetDay: Decodable {
    let date: String
    let questionId: String
    let text: String?
}

/// The one file that the app shares with its widget. See docs/decisions/0004-widget.md.
enum WidgetStore {
    static let kind = "DailyQuestion"
    private static let group = "group.com.insight.journal"

    private struct Feed: Decodable {
        let version: Int
        let days: [WidgetDay]
    }

    private static func file() throws -> URL {
        guard let folder = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            throw CocoaError(.fileNoSuchFile)
        }
        return folder.appendingPathComponent("widget.json")
    }

    static func save(_ json: String) throws {
        var url = try file()
        try Data(json.utf8).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
    }

    static func clear() throws {
        let url = try file()
        if FileManager.default.fileExists(atPath: url.path) {
            try FileManager.default.removeItem(at: url)
        }
    }

    static func days() throws -> [WidgetDay] {
        let url = try file()
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        let feed = try JSONDecoder().decode(Feed.self, from: Data(contentsOf: url))
        return feed.version == 1 ? feed.days : []
    }
}
