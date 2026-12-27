import SwiftUI
import WidgetKit

struct QuestionEntry: TimelineEntry {
    let date: Date
    let day: WidgetDay?
}

struct QuestionProvider: TimelineProvider {
    private static let sample = WidgetDay(date: "", questionId: "", text: "What did you almost say out loud today?")

    func placeholder(in context: Context) -> QuestionEntry {
        QuestionEntry(date: .now, day: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (QuestionEntry) -> Void) {
        let day = context.isPreview ? Self.sample : Self.day(at: .now, in: (try? WidgetStore.days()) ?? [])
        completion(QuestionEntry(date: .now, day: day))
    }

    /// Now, and the next two midnights. The regular reload catches a new time zone.
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuestionEntry>) -> Void) {
        let now = Date.now
        let days = try? WidgetStore.days()
        let calendar = Calendar(identifier: .gregorian)
        let today = calendar.startOfDay(for: now)
        let midnights = [1, 2].compactMap { calendar.date(byAdding: .day, value: $0, to: today) }
        let entries = ([now] + midnights).map { QuestionEntry(date: $0, day: Self.day(at: $0, in: days ?? [])) }
        let wait: TimeInterval = days == nil ? 15 * 60 : 4 * 3600
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(wait))))
    }

    private static func day(at moment: Date, in days: [WidgetDay]) -> WidgetDay? {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: moment)
        guard let year = parts.year, let month = parts.month, let day = parts.day else { return nil }
        let date = String(format: "%04d-%02d-%02d", year, month, day)
        return days.first { $0.date == date }
    }
}

struct QuestionView: View {
    @Environment(\.redactionReasons) private var redaction
    @Environment(\.widgetFamily) private var family
    /// False where iOS takes the paper away, such as on a tinted home screen.
    @Environment(\.showsWidgetContainerBackground) private var onPaper
    let day: WidgetDay?

    var body: some View {
        Group {
            if family == .systemMedium {
                card
            } else {
                words
                    .font(.caption)
                    .minimumScaleFactor(0.85)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            }
        }
        // Past this size, a long question would lose its end.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .containerBackground(for: .widget) {
            if family == .systemMedium { Paper() }
        }
        .widgetURL(link)
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(day == nil ? "Tonight’s page" : "A question for tonight")
                .font(.caption2.weight(.semibold))
                .tracking(1.3)
                .textCase(.uppercase)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(onPaper ? Paper.mutedInk : Color.secondary)
            words
                .font(.custom("Lora-Italic", size: 18, relativeTo: .body))
                .minimumScaleFactor(0.6)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .foregroundStyle(onPaper ? Paper.ink : Color.primary)
        }
        .padding(.vertical, 16)
        .padding(.leading, Paper.margin + 12)
        .padding(.trailing, 18)
        .accessibilityElement(children: .combine)
    }

    private var words: some View {
        Text(question ?? (day == nil ? "Write a few lines today." : "Your question for today is ready."))
            .privacySensitive(question != nil)
    }

    /// Nil when there is none, when the user hides it, or when iOS does while the phone is locked.
    private var question: String? {
        redaction.contains(.privacy) ? nil : day?.text
    }

    private var link: URL? {
        var parts = URLComponents()
        parts.scheme = "insightplus"
        parts.host = day == nil ? "today" : "write"
        if let day {
            parts.queryItems = [URLQueryItem(name: "question", value: day.questionId)]
        }
        return parts.url
    }
}

/// The app's paper card, with the red margin line of its notebook. Colors as in the Dark theme.
struct Paper: View {
    static let margin: CGFloat = 31
    static let ink = Color(red: 42 / 255, green: 36 / 255, blue: 24 / 255)
    static let mutedInk = Color(red: 103 / 255, green: 91 / 255, blue: 69 / 255)

    var body: some View {
        Color(red: 239 / 255, green: 230 / 255, blue: 211 / 255)
            .overlay(alignment: .leading) {
                Color(red: 232 / 255, green: 131 / 255, blue: 107 / 255)
                    .opacity(0.6)
                    .frame(width: 1)
                    .padding(.leading, Self.margin)
            }
    }
}

@main
struct DailyQuestionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetStore.kind, provider: QuestionProvider()) { entry in
            QuestionView(day: entry.day)
        }
        .configurationDisplayName("Question of the day")
        .description("Today's question, drawn from your journal.")
        .supportedFamilies([.systemMedium, .accessoryRectangular])
        .contentMarginsDisabled()
    }
}
