import WidgetKit
import SwiftUI

// The kewai home-screen widget: the next class, and for a student how many words are ready.
// It draws only what the app last saved to the storage they share; it never goes online itself.

struct KClass: Decodable {
    let at: Double      // start, milliseconds
    let end: Double
    let title: String   // the student's name on the tutor's phone, "Chinese class" on a student's
    let sub: String     // "Online", or the place
    var start: Date { Date(timeIntervalSince1970: at / 1000) }
    var finish: Date { Date(timeIntervalSince1970: end / 1000) }
}

struct KData: Decodable {
    let side: String
    let accent: String?
    let ready: Int?
    let classes: [KClass]

    static func load() -> KData? {
        guard let s = UserDefaults(suiteName: "group.app.kewai.ios")?.string(forKey: "widget"),
              let d = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(KData.self, from: d)
    }

    static let sample = KData(side: "student", accent: "#E8421A", ready: 8, classes: [
        KClass(at: (Date().timeIntervalSince1970 + 26 * 3600) * 1000, end: (Date().timeIntervalSince1970 + 27 * 3600) * 1000, title: "Chinese class", sub: "Online")
    ])
}

struct KEntry: TimelineEntry {
    let date: Date
    let data: KData?
    var coming: [KClass] { (data?.classes ?? []).filter { $0.finish > date }.sorted { $0.at < $1.at } }
}

struct KProvider: TimelineProvider {
    func placeholder(in context: Context) -> KEntry { KEntry(date: Date(), data: KData.sample) }

    func getSnapshot(in context: Context, completion: @escaping (KEntry) -> Void) {
        completion(KEntry(date: Date(), data: context.isPreview ? KData.sample : KData.load()))
    }

    // One entry for now, one at each midnight of the coming week (so "Tomorrow" becomes "Today"),
    // one when each class starts and one when it ends (so the widget moves on to the next).
    func getTimeline(in context: Context, completion: @escaping (Timeline<KEntry>) -> Void) {
        let now = Date(), data = KData.load(), cal = Calendar.current
        var times: [Date] = [now]
        for n in 1...7 { if let d = cal.date(byAdding: .day, value: n, to: cal.startOfDay(for: now)) { times.append(d) } }
        for c in data?.classes ?? [] { times.append(c.start); times.append(c.finish) }
        let entries = Array(Set(times)).filter { $0 >= now }.sorted().prefix(40).map { KEntry(date: $0, data: data) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

extension Color {
    init(hex: String?, fallback: UInt32 = 0xE8421A) {
        var v = fallback
        if let h = hex?.trimmingCharacters(in: CharacterSet(charactersIn: "#")), h.count == 6, let n = UInt32(h, radix: 16) { v = n }
        self.init(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
    }
    static let paper = Color(red: 0.957, green: 0.937, blue: 0.890)   // #F4EFE3
    static let ink = Color(red: 0.102, green: 0.098, blue: 0.082)     // #1A1915
}

func dayWord(_ d: Date, from now: Date) -> String {
    let cal = Calendar.current
    if cal.isDate(d, inSameDayAs: now) { return "Today" }
    if let t = cal.date(byAdding: .day, value: 1, to: now), cal.isDate(d, inSameDayAs: t) { return "Tomorrow" }
    let f = DateFormatter()
    let days = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: d)).day ?? 0
    f.setLocalizedDateFormatFromTemplate(days < 7 ? "EEEE" : "EEEMMMd")
    return f.string(from: d)
}

func timeWord(_ d: Date) -> String {
    let f = DateFormatter(); f.timeStyle = .short; f.dateStyle = .none
    return f.string(from: d)
}

func readyWord(_ n: Int) -> String { n == 1 ? "1 word ready" : "\(n) words ready" }

struct KView: View {
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme
    let entry: KEntry

    var accent: Color {
        // The darkest accents would vanish on a dark widget, so there the mark and labels use the paper colour.
        let c = Color(hex: entry.data?.accent)
        if scheme == .dark, let h = entry.data?.accent?.uppercased(), ["#1A1614", "#1F2F5C", "#4A1D4F", "#14503F"].contains(h) { return .paper }
        return c
    }
    var fg: Color { scheme == .dark ? .paper : .ink }
    var tutor: Bool { entry.data?.side == "tutor" }

    var body: some View {
        switch family {
        case .accessoryRectangular: lock
        case .systemMedium: medium
        default: small
        }
    }

    // The label over the time: "Now" while a class is on, otherwise the day.
    func when(_ c: KClass) -> String { c.start <= entry.date ? "Now" : dayWord(c.start, from: entry.date) }

    @ViewBuilder func head(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(text.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundColor(accent)
            Spacer(minLength: 4)
            Text("外").font(.system(size: 15, weight: .regular)).foregroundColor(accent)
        }
    }

    @ViewBuilder func next(_ c: KClass) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(timeWord(c.start)).font(.system(size: 28, weight: .semibold)).minimumScaleFactor(0.6).lineLimit(1).foregroundColor(fg)
            Text(tutor ? c.title : c.sub).font(.system(size: 15, weight: .medium)).lineLimit(1).foregroundColor(fg)
            if tutor { Text(c.sub).font(.system(size: 13)).lineLimit(1).foregroundColor(fg.opacity(0.62)) }
        }
    }

    @ViewBuilder var foot: some View {
        if !tutor, let n = entry.data?.ready, n > 0 {
            Text(readyWord(n)).font(.system(size: 13, weight: .medium)).foregroundColor(fg.opacity(0.62))
        }
    }

    @ViewBuilder var empty: some View {
        if entry.data == nil {
            Text("Open kewai to sign in").font(.system(size: 15, weight: .medium)).foregroundColor(fg)
        } else {
            Text("No class coming up").font(.system(size: 17, weight: .semibold)).foregroundColor(fg)
        }
    }

    var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let c = entry.coming.first {
                head(when(c)); Spacer(minLength: 6); next(c); Spacer(minLength: 6); foot
            } else {
                head(entry.data == nil ? "kewai" : "Next class"); Spacer(minLength: 6); empty; Spacer(minLength: 6); foot
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    var medium: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 0) {
                if let c = entry.coming.first {
                    Text(when(c).uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundColor(accent)
                    Spacer(minLength: 6); next(c); Spacer(minLength: 6); foot
                } else {
                    Text((entry.data == nil ? "kewai" : "Next class").uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundColor(accent)
                    Spacer(minLength: 6); empty; Spacer(minLength: 6); foot
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            VStack(alignment: .leading, spacing: 7) {
                HStack { Text("AFTER THAT").font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundColor(fg.opacity(0.5)); Spacer(); Text("外").font(.system(size: 15)).foregroundColor(accent) }
                let rest = Array(entry.coming.dropFirst().prefix(3))
                if rest.isEmpty {
                    Text("Nothing else yet").font(.system(size: 13)).foregroundColor(fg.opacity(0.62))
                } else {
                    ForEach(Array(rest.enumerated()), id: \.offset) { _, c in
                        VStack(alignment: .leading, spacing: 0) {
                            Text(dayWord(c.start, from: entry.date) + ", " + timeWord(c.start)).font(.system(size: 13, weight: .medium)).lineLimit(1).foregroundColor(fg)
                            Text(tutor ? c.title : c.sub).font(.system(size: 12)).lineLimit(1).foregroundColor(fg.opacity(0.62))
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }

    var lock: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let c = entry.coming.first {
                Text(when(c) + ", " + timeWord(c.start)).font(.headline).lineLimit(1)
                Text(tutor ? c.title : "Chinese class").lineLimit(1)
                Text(c.sub).lineLimit(1).opacity(0.7)
            } else {
                Text("kewai 课外").font(.headline)
                Text(entry.data == nil ? "Open to sign in" : "No class coming up")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct KFrame: View {
    @Environment(\.colorScheme) var scheme
    @Environment(\.widgetFamily) var family
    let entry: KEntry
    var back: Color { scheme == .dark ? .ink : .paper }

    var body: some View {
        if #available(iOSApplicationExtension 17.0, *) {
            KView(entry: entry).containerBackground(for: .widget) { back }
        } else if family == .accessoryRectangular {
            KView(entry: entry)
        } else {
            KView(entry: entry).padding(16).background(back)
        }
    }
}

@main
struct KewaiWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.kewai.next", provider: KProvider()) { entry in KFrame(entry: entry) }
            .configurationDisplayName("Next class")
            .description("Your next Chinese class, and the words that are ready to practise.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
