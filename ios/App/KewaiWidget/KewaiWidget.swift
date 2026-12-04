import WidgetKit
import SwiftUI

// The kewai widgets, for the home screen and the lock screen: the next class, and a word to practise.
// It draws only what the app last saved to the storage they share; it never goes online itself.

struct KClass: Decodable {
    let at: Double      // start, milliseconds
    let end: Double
    let title: String   // the student's name on the tutor's phone, "Chinese class" on a student's
    let sub: String     // "Online", or the place
    var start: Date { Date(timeIntervalSince1970: at / 1000) }
    var finish: Date { Date(timeIntervalSince1970: end / 1000) }
}

struct KWord: Decodable {
    let h: String       // the characters
    let p: String?      // pinyin
    let m: String?      // meaning
}

struct KData: Decodable {
    let side: String
    let accent: String?
    let ready: Int?
    var write: Int? = nil   // the tutor's side: classes that are over and have no sheet yet
    let trad: Bool?
    let words: [KWord]?
    let classes: [KClass]

    static func load() -> KData? {
        guard let s = UserDefaults(suiteName: "group.app.kewai.ios")?.string(forKey: "widget"),
              let d = s.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(KData.self, from: d)
    }

    // What the widget picker shows: the person's own colour, classes and words where there are some, the sample where not.
    static func forPicker() -> KData {
        guard let d = load() else { return sample }
        let now = Date().timeIntervalSince1970 * 1000, coming = d.classes.filter { $0.end > now }
        return KData(side: d.side, accent: d.accent ?? sample.accent, ready: d.ready, write: d.write, trad: d.trad,
                     words: (d.words ?? []).isEmpty && d.side != "tutor" ? sample.words : d.words,
                     classes: coming.isEmpty ? sample.classes : coming)
    }

    static let sample = KData(side: "student", accent: "#E8421A", ready: 8, trad: false,
        words: [KWord(h: "奶茶", p: "nǎichá", m: "milk tea")], classes: [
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
        completion(KEntry(date: Date(), data: context.isPreview ? KData.forPicker() : KData.load()))
    }

    // One entry for now, one at each midnight of the coming week (so "Tomorrow" becomes "Today"),
    // one when each class starts and one when it ends (so the widget moves on to the next).
    func getTimeline(in context: Context, completion: @escaping (Timeline<KEntry>) -> Void) {
        let now = Date(), data = KData.load(), cal = Calendar.current
        var times: [Date] = [now]
        for n in 1...7 { if let d = cal.date(byAdding: .day, value: n, to: cal.startOfDay(for: now)) { times.append(d) } }
        for c in data?.classes ?? [] { times.append(c.start); times.append(c.finish) }
        if (data?.words?.count ?? 0) > 1 {   // the word on show changes every three hours
            let step = 3.0 * 3600, first = (now.timeIntervalSince1970 / step).rounded(.down) * step
            for n in 1...16 { times.append(Date(timeIntervalSince1970: first + Double(n) * step)) }
        }
        // "in 2 hr", "in 45 min": a class within a day and a half gets an entry each time those words change.
        for c in data?.classes ?? [] where c.start > now && c.start.timeIntervalSince(now) < 36 * 3600 {
            for h in 2...12 { times.append(c.start.addingTimeInterval(Double(-h) * 3600)) }
            for q in 4...7 { times.append(c.start.addingTimeInterval(Double(-q) * 900)) }
            for m in 0...11 { times.append(c.start.addingTimeInterval(Double(-m) * 300)) }
        }
        let entries = Array(Set(times)).filter { $0 >= now }.sorted().prefix(120).map { KEntry(date: $0, data: data) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

extension Color {
    init(hex: String?, fallback: UInt32 = 0xE8421A) {
        var v = fallback
        if let h = hex?.trimmingCharacters(in: CharacterSet(charactersIn: "#")), h.count == 6, let n = UInt32(h, radix: 16) { v = n }
        self.init(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
    }
    // The same colour, moved part of the way to white.
    init(hex: String?, lift: Double) {
        var v: UInt32 = 0xE8421A
        if let h = hex?.trimmingCharacters(in: CharacterSet(charactersIn: "#")), h.count == 6, let n = UInt32(h, radix: 16) { v = n }
        func up(_ n: UInt32) -> Double { let x = Double(n & 255); return (x + (255 - x) * lift) / 255 }
        self.init(red: up(v >> 16), green: up(v >> 8), blue: up(v))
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

// For a list, where room is short: "Today", or the day as three letters.
func dayShort(_ d: Date, from now: Date) -> String {
    if Calendar.current.isDate(d, inSameDayAs: now) { return "Today" }
    let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate("EEE")
    return f.string(from: d)
}

// How long until a class today: "in 3 hr", "in 1 hr 15 min", "in 20 min".
func inWord(_ d: Date, from now: Date) -> String {
    let m = Int((d.timeIntervalSince(now) / 60).rounded(.up))
    if m <= 1 { return "starting now" }
    if m >= 120 { return "in \(m / 60) hr" }
    if m >= 60 { let q = (m - 60) / 15 * 15; return q > 0 ? "in 1 hr \(q) min" : "in 1 hr" }
    return "in \((m + 4) / 5 * 5) min"
}

func timeWord(_ d: Date) -> String {
    let f = DateFormatter(); f.timeStyle = .short; f.dateStyle = .none
    return f.string(from: d)
}

func readyWord(_ n: Int) -> String { n == 1 ? "1 word ready" : "\(n) words ready" }

// The time with its AM or PM set apart, so the digits can be large and the rest quiet.
func timeParts(_ d: Date) -> (String, String) {
    let s = timeWord(d), f = DateFormatter()
    for sym in [f.amSymbol, f.pmSymbol] {
        if let sym = sym, !sym.isEmpty, s.hasSuffix(sym) { return (String(s.dropLast(sym.count)).trimmingCharacters(in: .whitespaces), sym) }
    }
    return (s, "")
}

// The day in Chinese with its pinyin and what it means: 今天, 明天, 星期四, or a date further out.
func dayZh(_ d: Date, from now: Date, live: Bool, trad: Bool) -> (zh: String, py: String, en: String) {
    let cal = Calendar.current
    if live { return (trad ? "現在" : "现在", "xiànzài", "now") }
    if cal.isDate(d, inSameDayAs: now) { return ("今天", "jīntiān", "today") }
    if let t = cal.date(byAdding: .day, value: 1, to: now), cal.isDate(d, inSameDayAs: t) { return ("明天", "míngtiān", "tomorrow") }
    let days = cal.dateComponents([.day], from: cal.startOfDay(for: now), to: cal.startOfDay(for: d)).day ?? 0
    if days < 7 {
        let w = [("日", "rì"), ("一", "yī"), ("二", "èr"), ("三", "sān"), ("四", "sì"), ("五", "wǔ"), ("六", "liù")][(cal.component(.weekday, from: d) + 6) % 7]
        return ("星期" + w.0, "xīngqī" + w.1, dayWord(d, from: now))
    }
    return ("\(cal.component(.month, from: d))月\(cal.component(.day, from: d))日", "", dayWord(d, from: now))
}

func hanzi(_ size: CGFloat, trad: Bool, light: Bool = true) -> Font {
    .custom((trad ? "PingFangTC-" : "PingFangSC-") + (light ? "Light" : "Regular"), size: size)
}

// The sheet of paper that lies over the colour. Its edge leans the way the cut in the app icon leans.
struct SheetBelow: Shape {     // small widget: the paper covers the lower part
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: -20, y: r.height * 0.635)); p.addLine(to: CGPoint(x: r.width + 20, y: r.height * 0.515))
        p.addLine(to: CGPoint(x: r.width + 20, y: r.height + 20)); p.addLine(to: CGPoint(x: -20, y: r.height + 20)); p.closeSubpath()
        return p
    }
}
struct SheetBeside: Shape {    // medium widget: the paper covers the right part
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.width * 0.425, y: -20)); p.addLine(to: CGPoint(x: r.width + 20, y: -20))
        p.addLine(to: CGPoint(x: r.width + 20, y: r.height + 20)); p.addLine(to: CGPoint(x: r.width * 0.365, y: r.height + 20)); p.closeSubpath()
        return p
    }
}
// The squares a learner writes characters in (田字格): a box for each character, with a faint dashed cross.
struct GridBoxes: Shape {
    let n: Int
    func path(in r: CGRect) -> Path {
        var p = Path(roundedRect: r.insetBy(dx: 0.5, dy: 0.5), cornerRadius: 4, style: .continuous)
        let w = r.width / CGFloat(max(n, 1))
        for i in 1..<max(n, 1) { p.move(to: CGPoint(x: w * CGFloat(i), y: 0.5)); p.addLine(to: CGPoint(x: w * CGFloat(i), y: r.height - 0.5)) }
        return p
    }
}
struct GridGuides: Shape {
    let n: Int
    func path(in r: CGRect) -> Path {
        var p = Path()
        let w = r.width / CGFloat(max(n, 1))
        p.move(to: CGPoint(x: 3, y: r.height / 2)); p.addLine(to: CGPoint(x: r.width - 3, y: r.height / 2))
        for i in 0..<max(n, 1) { let x = w * (CGFloat(i) + 0.5); p.move(to: CGPoint(x: x, y: 3)); p.addLine(to: CGPoint(x: x, y: r.height - 3)) }
        return p
    }
}
struct HanziGrid: View {
    let text: String
    let cell: CGFloat
    let ink: Color
    let line: Color
    let trad: Bool
    var body: some View {
        let chars = Array(text)
        return ZStack {
            GridGuides(n: chars.count).stroke(line.opacity(0.75), style: StrokeStyle(lineWidth: 0.75, dash: [2, 2.5]))
            GridBoxes(n: chars.count).stroke(line, lineWidth: 1)
            HStack(spacing: 0) {
                ForEach(Array(chars.enumerated()), id: \.offset) { _, ch in
                    Text(String(ch)).font(hanzi(cell * 0.7, trad: trad, light: false)).foregroundColor(ink).frame(width: cell, height: cell)
                }
            }
        }
        .frame(width: cell * CGFloat(chars.count), height: cell)
    }
}

struct KView: View {
    @Environment(\.colorScheme) var scheme
    let look: String        // which of the layouts below to draw
    let entry: KEntry

    var raw: Color { Color(hex: entry.data?.accent) }
    // The four darkest accents sit too close to a dark widget's sheet. There the block keeps its colour but a shade lighter
    // (the black one becomes a warm grey), and coloured writing on the sheet turns to paper.
    var pale: Bool { scheme == .dark && ["#1A1614", "#1F2F5C", "#4A1D4F", "#14503F"].contains(entry.data?.accent?.uppercased() ?? "") }
    var block: Color { pale ? Color(hex: entry.data?.accent, lift: entry.data?.accent?.uppercased() == "#1A1614" ? 0.3 : 0.16) : raw }   // the block of colour
    var onBlock: Color { .paper }                                  // writing on it
    var back: Color { scheme == .dark ? .ink : .paper }            // the sheet lying over it
    var fg: Color { scheme == .dark ? .paper : .ink }              // writing on the sheet
    var accent: Color { pale ? .paper : raw }                      // coloured writing on the sheet
    var tutor: Bool { entry.data?.side == "tutor" }
    var trad: Bool { entry.data?.trad ?? false }

    @ViewBuilder var body: some View {
        switch look {
        case "medium": medium
        case "word": wordSmall
        case "rect": lock
        case "inline": inline
        case "wordRect": wordRect
        case "wordCircle": wordCircle
        case "wordInline": wordInline
        default: small
        }
    }

    func live(_ c: KClass) -> Bool { c.start <= entry.date }
    // The day the next class is on; with no class, a word that says so.
    var day: (zh: String, py: String, en: String) {
        if let c = entry.coming.first { return dayZh(c.start, from: entry.date, live: live(c), trad: trad) }
        return entry.data == nil ? ("你好", "nǐhǎo", "hello") : ("休息", "xiūxi", "rest")
    }
    // For a class that is today, how soon; for one that is on, when it ends. Otherwise nothing, and the day says it.
    var soon: String? {
        guard let c = entry.coming.first else { return nil }
        if live(c) { return "until " + timeWord(c.finish) }
        return Calendar.current.isDate(c.start, inSameDayAs: entry.date) ? inWord(c.start, from: entry.date) : nil
    }
    var idleLine: String { entry.data == nil ? "Open the app to sign in" : "No class coming up" }
    var ready: Int { tutor ? 0 : max(0, entry.data?.ready ?? 0) }
    var word: KWord? {
        guard let w = entry.data?.words, !w.isEmpty else { return nil }
        return w[Int(entry.date.timeIntervalSince1970 / (3 * 3600)) % w.count]
    }

    func clock(_ d: Date, _ size: CGFloat) -> Text {
        let p = timeParts(d)
        return Text(p.0).font(.system(size: size, weight: .semibold)).tracking(-0.5).foregroundColor(fg)
            + Text(p.1.isEmpty ? "" : " " + p.1).font(.system(size: size * 0.5, weight: .semibold)).foregroundColor(fg.opacity(0.55))
    }
    // The block of colour with the day written on it in practice squares, and under it how to say it.
    @ViewBuilder func dayBlock(wide: CGFloat, cap: CGFloat = 46) -> some View { blockText(zh: day.zh, py: day.py, en: soon ?? day.en, wide: wide, most: 3, cap: cap) }
    @ViewBuilder func blockText(zh: String, py: String, en: String, wide: CGFloat, most: Int, cap: CGFloat = 46) -> some View {
        let d = (zh: zh, py: py, en: en), n = zh.count, boxed = n <= most && zh.unicodeScalars.allSatisfy { $0.value >= 0x4E00 }
        VStack(alignment: .leading, spacing: 6) {
            if boxed {
                HanziGrid(text: d.zh, cell: min(cap, (wide / CGFloat(n)).rounded(.down)), ink: onBlock, line: onBlock.opacity(0.42), trad: trad)
            } else {
                Text(d.zh).font(hanzi(32, trad: trad, light: false)).minimumScaleFactor(0.6).lineLimit(1).foregroundColor(onBlock).frame(height: 46)
            }
            // how to say it and what it means, so nobody has to know the characters already
            Text([d.py, d.en].filter { !$0.isEmpty }.joined(separator: " · ")).font(.system(size: 12.5, weight: .medium)).foregroundColor(onBlock.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.8).frame(width: wide, alignment: .leading).fixedSize(horizontal: false, vertical: true)
        }
    }
    var colour: some View {
        block.overlay(LinearGradient(colors: [Color.white.opacity(0.07), Color.black.opacity(0.12)], startPoint: .topLeading, endPoint: .bottomTrailing))
    }

    var small: some View {
        let c = entry.coming.first
        return ZStack(alignment: .topLeading) {
            colour
            SheetBelow().fill(back).shadow(color: Color.black.opacity(0.22), radius: 5, x: 0, y: -1.5)
            VStack(alignment: .leading, spacing: 0) {
                dayBlock(wide: 138)
                Spacer(minLength: 0)
                if let c = c {
                    if tutor { Text(c.title).font(.system(size: 21, weight: .semibold)).tracking(-0.4).minimumScaleFactor(0.65).lineLimit(1).foregroundColor(fg) }
                    else { clock(c.start, 25).lineLimit(1).minimumScaleFactor(0.7) }
                    Text(tutor ? timeWord(c.start) + " · " + c.sub : "Class · " + c.sub)
                        .font(.system(size: 12.5, weight: .medium)).minimumScaleFactor(0.85).lineLimit(1).foregroundColor(fg.opacity(0.62))
                } else {
                    Text(idleLine).font(.system(size: 15, weight: .semibold)).lineLimit(2).minimumScaleFactor(0.8).foregroundColor(fg)
                }
            }
            .padding(.horizontal, 16).padding(.top, 15).padding(.bottom, 14)
        }
    }

    var medium: some View {
        let c = entry.coming.first
        let then = entry.coming.dropFirst().first
        return GeometryReader { g in
            ZStack(alignment: .topLeading) {
                colour
                SheetBeside().fill(back).shadow(color: Color.black.opacity(0.22), radius: 5, x: -1.5, y: 0)
                // On the colour: the day.
                dayBlock(wide: 116, cap: 58)
                    .frame(height: g.size.height, alignment: .center)
                    .padding(.leading, 18)
                // On the paper: the class, and at the foot one line: a word to practise, or the class after.
                VStack(alignment: .leading, spacing: 0) {
                    if let c = c {
                        if tutor { Text(c.title).font(.system(size: 26, weight: .semibold)).tracking(-0.4).minimumScaleFactor(0.65).lineLimit(1).foregroundColor(fg) }
                        else { clock(c.start, 34).lineLimit(1) }
                        Text(tutor ? timeWord(c.start) + " · " + c.sub : "Class · " + c.sub).font(.system(size: 14.5, weight: .medium)).lineLimit(1).foregroundColor(fg.opacity(0.62))
                    } else {
                        Text(idleLine).font(.system(size: 20, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8).foregroundColor(fg)
                    }
                    Spacer(minLength: 6)
                    if let w = word {
                        // set apart and named, so the word isn't read as where the class is
                        Rectangle().fill(fg.opacity(0.13)).frame(height: 1)
                        Text("WORD TO PRACTISE").font(.system(size: 10, weight: .bold)).tracking(0.9).lineLimit(1).foregroundColor(fg.opacity(0.5)).padding(.top, 8).padding(.bottom, 1)
                        HStack(alignment: .center, spacing: 10) {
                            Text(w.h).font(hanzi(28, trad: trad, light: false)).foregroundColor(accent).minimumScaleFactor(0.6).layoutPriority(1)
                            VStack(alignment: .leading, spacing: 0) {
                                if let p = w.p, !p.isEmpty { Text(p).font(.system(size: 14, weight: .semibold)).foregroundColor(fg) }
                                if let m = w.m, !m.isEmpty { Text(m).font(.system(size: 13.5, weight: .medium)).foregroundColor(fg.opacity(0.62)) }
                            }
                        }.lineLimit(1)
                    } else if let n = then {
                        Text("Then " + (tutor ? n.title + ", " : "") + dayShort(n.start, from: entry.date) + " " + timeWord(n.start))
                            .font(.system(size: 14.5, weight: .medium)).lineLimit(1).minimumScaleFactor(0.75).foregroundColor(fg.opacity(0.62))
                    }
                }
                .padding(.trailing, 16).padding(.top, 16).padding(.bottom, 14)
                .frame(width: g.size.width * 0.545, height: g.size.height, alignment: .topLeading)
                .offset(x: g.size.width * 0.455)
            }
        }
    }

    // A word from the student's own list on the home screen: the characters on the colour, what they mean on the paper.
    var wordSmall: some View {
        let w = word
        return ZStack(alignment: .topLeading) {
            colour
            SheetBelow().fill(back).shadow(color: Color.black.opacity(0.22), radius: 5, x: 0, y: -1.5)
            VStack(alignment: .leading, spacing: 0) {
                blockText(zh: w?.h ?? (trad ? "生詞" : "生词"), py: w?.p ?? "shēngcí", en: w == nil ? "new words" : "", wide: 138, most: 4)
                Spacer(minLength: 0)
                Text(w.map { $0.m ?? "" } ?? "No words yet").font(.system(size: 16, weight: .semibold)).tracking(-0.2).lineLimit(2).minimumScaleFactor(0.8).foregroundColor(fg)
                if w == nil { Text(tutor ? "For a student's phone" : "Open the app to add some")
                    .font(.system(size: 12.5, weight: .medium)).minimumScaleFactor(0.8).lineLimit(1).foregroundColor(fg.opacity(0.62)) }
            }
            .padding(.horizontal, 16).padding(.top, 15).padding(.bottom, 14)
        }
    }

    // ---- The lock screen. The phone draws these in one colour over the wallpaper, so they are words and nothing else. ----

    @ViewBuilder var disc: some View {
        #if PREVIEW
        Circle().fill(Color.white.opacity(0.18))
        #else
        AccessoryWidgetBackground()
        #endif
    }
    // The day in English, for a student who can't read it yet: "Now", "Today", "Tomorrow", "Friday".
    func dayEn(_ c: KClass) -> String { live(c) ? "Now" : dayWord(c.start, from: entry.date) }
    // Next class: when, in bold, and under it who or where.
    var lock: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let c = entry.coming.first {
                Text(day.zh + " " + timeWord(c.start)).font(.system(size: 18, weight: .bold)).lineLimit(1).minimumScaleFactor(0.8)
                Text(tutor ? c.title : dayEn(c) + " · " + c.sub).font(.system(size: 15)).lineLimit(2)
            } else {
                Text(day.zh + " " + day.py).font(.system(size: 18, weight: .bold)).lineLimit(1)
                Text(idleLine).font(.system(size: 15)).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    // Next class on the line above the clock.
    var inline: some View {
        Group {
            if let c = entry.coming.first { Text(day.zh + " " + timeWord(c.start) + " · " + (tutor ? c.title : dayEn(c))) }
            else { Text(entry.data == nil ? idleLine : "休息 · " + idleLine) }
        }
    }

    // A word to practise: the characters and how to say them, then what they mean.
    var wordRect: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let w = word {
                Text(w.h).font(.system(size: 19, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                Text([(w.p ?? "").isEmpty ? "" : "(" + (w.p ?? "") + ")", w.m ?? ""].filter { !$0.isEmpty }.joined(separator: " ")).font(.system(size: 15)).lineLimit(2)
            } else {
                Text(trad ? "生詞" : "生词").font(.system(size: 19, weight: .bold))
                Text(tutor ? "Words show on a student's phone" : "No words yet. Open the app to add some.").font(.system(size: 15)).lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    // How many words are ready; on the tutor's phone, how many sheets are still to write.
    var wordCircle: some View {
        let n = tutor ? max(0, entry.data?.write ?? 0) : ready
        return ZStack {
            disc
            if entry.data != nil {
                VStack(spacing: -2) {
                    Text("\(n)").font(.system(size: 24, weight: .bold)).lineLimit(1).minimumScaleFactor(0.6)
                    Text(tutor ? "to write" : n == 1 ? "word" : "words").font(.system(size: 10, weight: .semibold)).opacity(0.85)
                }.padding(.horizontal, 5)
            } else {
                // Signed out: the same hello the other widgets show, small enough to fit the circle.
                VStack(spacing: -1) {
                    Text("你好").font(.system(size: 19, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                    Text("sign in").font(.system(size: 10, weight: .semibold)).opacity(0.85)
                }.padding(.horizontal, 5)
            }
        }
    }
    var wordInline: some View {
        var t = ready > 0 ? readyWord(ready) : "No words yet"
        if let w = word {
            let p: String = w.p ?? "", m: String = w.m ?? ""
            t = w.h + " " + p
            if !m.isEmpty { t += " · " + m }
        }
        return Text(t)
    }
}

#if !PREVIEW
struct KFrame: View {
    @Environment(\.colorScheme) var scheme
    @Environment(\.widgetFamily) var family
    let entry: KEntry
    let word: Bool
    var back: Color { scheme == .dark ? .ink : .paper }
    var look: String {
        switch family {
        case .accessoryRectangular: return word ? "wordRect" : "rect"
        case .accessoryCircular: return "wordCircle"
        case .accessoryInline: return word ? "wordInline" : "inline"
        case .systemMedium: return "medium"
        default: return word ? "word" : "small"
        }
    }
    var home: Bool { family == .systemSmall || family == .systemMedium }

    var body: some View {
        if #available(iOSApplicationExtension 17.0, *) {
            KView(look: look, entry: entry).containerBackground(for: .widget) { back }
        } else if home {
            KView(look: look, entry: entry).background(back)
        } else {
            KView(look: look, entry: entry)
        }
    }
}

extension WidgetConfiguration {
    // The widget draws edge to edge, so it sets its own margins.
    func edgeToEdge() -> some WidgetConfiguration {
        if #available(iOSApplicationExtension 17.0, *) { return self.contentMarginsDisabled() } else { return self }
    }
}

struct KewaiWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.kewai.next", provider: KProvider()) { entry in KFrame(entry: entry, word: false) }
            .configurationDisplayName("Next class")
            .description("Your next Chinese class: the day in Chinese, the time, and how soon.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
            .edgeToEdge()
    }
}

struct KewaiWordWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "app.kewai.word", provider: KProvider()) { entry in KFrame(entry: entry, word: true) }
            .configurationDisplayName("A word to practise")
            .description("A word from your own list, with its pinyin and meaning. It changes through the day.")
            .supportedFamilies([.systemSmall, .accessoryRectangular, .accessoryCircular, .accessoryInline])
            .edgeToEdge()
    }
}

@main
struct KewaiWidgets: WidgetBundle {
    var body: some Widget {
        KewaiWidget()
        KewaiWordWidget()
    }
}
#endif
