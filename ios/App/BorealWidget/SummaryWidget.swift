// BF_PORTAL_WIDGET_COMMAND_CENTRE_v1
import SwiftUI
import WidgetKit

// Regression-visible URL contract: bfportal://pipeline bfportal://tasks
// bfportal://messages bfportal://commission bfportal://crm

struct BorealSummaryWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "BorealPortalSummary", intent: SummaryConfiguration.self, provider: SummaryProvider()) { entry in
            SummaryWidgetView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        // BF_PORTAL_MARKETING_WIDGET_v1 - the sales and pipeline widget; marketing has its own (Boreal Marketing).
        .configurationDisplayName("Boreal Sales & Pipeline")
        .description("Pipeline, tasks, inbox and commission for the business you pick.")
        // BF_PORTAL_BLOCK_v592_WIDGET_SIZES - iPad extra-large, plus the three lock-screen sizes.
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge, .accessoryInline, .accessoryCircular, .accessoryRectangular])
    }
}

private func deepLink(_ destination: String, _ silo: WidgetSilo, _ query: String = "") -> URL {
    URL(string: "bfportal://\(destination)?silo=\(silo.rawValue)\(query)")!
}

struct SummaryWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: SummaryEntry
    private var isAccessory: Bool { family == .accessoryInline || family == .accessoryCircular || family == .accessoryRectangular }
    var body: some View {
        if !entry.needsData && !entry.summary.available { // BF_PORTAL_v854_KS_WIDGETS
            KeystoneUnavailable(entry: entry, compact: isAccessory)
        } else if entry.needsData && isAccessory {
            Text("Open Boreal").widgetURL(URL(string: "bfportal://dashboard")!) // BF_PORTAL_BLOCK_v592_WIDGET_SIZES
        } else if entry.needsData {
            VStack(spacing: 4) { Text("Boreal").font(.headline); Text("Open the portal once to update").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                .widgetURL(URL(string: "bfportal://dashboard")!)
        } else {
            switch family {
            case .systemSmall: SmallSummary(entry: entry).widgetURL(entry.configuration.metrics[0].destination(silo: entry.silo))
            case .systemMedium: MediumSummary(entry: entry)
            case .systemExtraLarge: ExtraLargeSummary(entry: entry) // BF_PORTAL_BLOCK_v592_WIDGET_SIZES
            case .accessoryInline: InlineSummary(entry: entry).widgetURL(deepLink("pipeline", entry.silo))
            case .accessoryCircular: CircularSummary(entry: entry).widgetURL(deepLink("pipeline", entry.silo))
            case .accessoryRectangular: RectangularSummary(entry: entry).widgetURL(deepLink("pipeline", entry.silo))
            default: LargeSummary(entry: entry)
            }
        }
    }
}

/// BF_PORTAL_v854_KS_WIDGETS - Keystone picked by someone whose account has no Keystone access: the reason, and no numbers.
struct KeystoneUnavailable: View {
    let entry: SummaryEntry
    let compact: Bool
    var body: some View {
        if compact {
            Text("Keystone not enabled").widgetURL(URL(string: "bfportal://dashboard")!)
        } else {
            VStack(spacing: 4) {
                Text(entry.silo.title).font(.headline).foregroundStyle(entry.silo.accent)
                Text(entry.summary.unavailableReason ?? "Keystone isn't turned on for your account.")
                    .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center).lineLimit(4)
            }.widgetURL(URL(string: "bfportal://dashboard")!)
        }
    }
}

/// The command-centre header is deliberately one line so WidgetKit never has
/// to compress it against the rounded top edge of medium and large widgets.
struct CommandCentreHeader: View {
    let entry: SummaryEntry
    var body: some View {
        Link(destination: deepLink("dashboard", entry.silo)) {
            HStack(spacing: 6) {
                Circle().fill(entry.silo.accent).frame(width: 7, height: 7)
                Text(entry.silo.title).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                Spacer(minLength: 6)
                Text(updated).font(.caption2).foregroundStyle(stale ? .tertiary : .secondary).lineLimit(1).fixedSize(horizontal: true, vertical: false)
            }
        }.buttonStyle(.plain)
    }
    private var stale: Bool { entry.summary.asOf.map { Date().timeIntervalSince($0) > 3600 } ?? true }
    private var updated: String { guard let date = entry.summary.asOf else { return "" }; return "Updated " + date.formatted(date: .omitted, time: .shortened) }
}

/// Small widgets retain their purpose-built proportions and do not have to
/// accommodate the wider command-centre timestamp.
struct SmallHeader: View {
    let entry: SummaryEntry
    var body: some View {
        HStack(spacing: 5) {
            Capsule().fill(entry.silo.accent).frame(width: 22, height: 3)
            Text(entry.silo.title).font(.caption2.weight(.semibold)).foregroundStyle(.secondary).lineLimit(1)
        }
    }
}

struct SmallSummary: View {
    let entry: SummaryEntry
    private var metric: WidgetMetric { entry.configuration.metrics[0] }
    private var status: String {
        switch metric { case .pipeline: return entry.silo == .ks ? "\(attentionTotal(entry)) need attention" : "\(entry.summary.documentsRequired + entry.summary.additionalStepsRequired + entry.summary.offersOutstanding) need attention"; case .tasksDueToday: return "\(entry.summary.tasksOverdue) overdue"; case .unreadMessages: return entry.summary.unreadMessages > 0 ? "New inbound" : "Inbox clear"; case .commissionEarned: return entry.silo == .ks ? "Paying now" : (entry.silo == .bi ? "Earned to date" : "This month")
        case .pgiRegistered: return "+\(MarketingStore.load()?.registeredThisWeek ?? 0) this week"
        case .followUps: let o = MarketingStore.load()?.followUpsOverdue ?? 0; return o > 0 ? "\(o) overdue" : "none overdue"
        case .engagedToday: return "clicks, replies, accepts"
        case .linkedinLeft: return "\(MarketingStore.load()?.linkedinInvitesLeft ?? 0) invitations" }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            SmallHeader(entry: entry); Spacer(minLength: 0)
            Image(systemName: metric.tileSymbol(for: entry.silo)).foregroundStyle(entry.silo.accent)
            Text(metric.display(from: entry.summary)).font(.system(size: 38, weight: .bold)).minimumScaleFactor(0.55).lineLimit(1)
            Text(metric.tileTitle(for: entry.silo)).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
            Spacer(minLength: 0); Text(status).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
    }
}

struct MetricCard: View {
    let metric: WidgetMetric; let entry: SummaryEntry; var compact = false
    var body: some View {
        Link(destination: metric.destination(silo: entry.silo)) {
            VStack(alignment: .leading, spacing: compact ? 1 : 3) {
                Image(systemName: metric.tileSymbol(for: entry.silo)).font(.caption).foregroundStyle(entry.silo.accent)
                Text(metric.display(from: entry.summary)).font(compact ? .headline.bold() : .title2.bold()).minimumScaleFactor(0.55).lineLimit(1)
                Text(metric.tileTitle(for: entry.silo)).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }.frame(maxWidth: .infinity, alignment: .leading).padding(compact ? 6 : 8).background(.quaternary, in: RoundedRectangle(cornerRadius: 10))
        }.buttonStyle(.plain)
    }
}

struct Attention { let count: Int; let label: String; let url: URL }
private func attention(_ entry: SummaryEntry) -> [Attention] {
    // BF_PORTAL_v854_KS_WIDGETS - Keystone: overdue tasks, finished demos nobody is following up, open support tickets.
    if entry.silo == .ks {
        return [Attention(count: entry.summary.tasksOverdue, label: "Overdue Tasks", url: deepLink("tasks", entry.silo, "&view=overdue")),
                Attention(count: entry.summary.demosNeedFollowUp, label: "Demos to Follow Up", url: deepLink("pipeline", entry.silo)),
                Attention(count: entry.summary.openSupportTickets, label: "Open Support Tickets", url: deepLink("support", entry.silo))].filter { $0.count > 0 }
    }
    return [Attention(count: entry.summary.tasksOverdue, label: "Overdue Tasks", url: deepLink("tasks", entry.silo, "&view=overdue")),
     Attention(count: entry.summary.documentsRequired, label: "Documents Required", url: deepLink("pipeline", entry.silo)),
     Attention(count: entry.summary.additionalStepsRequired, label: "Additional Steps Required", url: deepLink("pipeline", entry.silo)),
     Attention(count: entry.summary.offersOutstanding, label: "Offer Follow-up", url: deepLink("pipeline", entry.silo))].filter { $0.count > 0 }
}

struct AttentionRow: View {
    let item: Attention; let accent: Color
    var body: some View { Link(destination: item.url) { HStack(spacing: 5) { Image(systemName: "exclamationmark.circle.fill").foregroundStyle(accent); Text("\(item.count)").bold(); Text(item.label); Spacer(minLength: 4); Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.tertiary) }.font(.caption2).lineLimit(1) }.buttonStyle(.plain) }
}

struct MediumSummary: View {
    let entry: SummaryEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            CommandCentreHeader(entry: entry)
            HStack(spacing: 8) { ForEach(entry.configuration.metrics.prefix(2), id: \.rawValue) { MetricCard(metric: $0, entry: entry) } }
            if let urgent = attention(entry).first { AttentionRow(item: urgent, accent: entry.silo.accent) }
            else { Label("No urgent items", systemImage: "checkmark.circle.fill").font(.caption).foregroundStyle(.secondary) }
        }
    }
}

struct LargeSummary: View {
    let entry: SummaryEntry
    private var attentionItems: [Attention] { attention(entry) }
    private var nextItem: NextItem? {
        let task = entry.summary.nextTask
        let meeting = entry.summary.nextMeeting
        switch (task?.dueAt, meeting?.start) {
        case let (taskDate?, meetingDate?): return taskDate <= meetingDate ? task.map(NextItem.task) : meeting.map(NextItem.meeting)
        case (_?, nil): return task.map(NextItem.task)
        case (nil, _?): return meeting.map(NextItem.meeting)
        case (nil, nil): return task.map(NextItem.task) ?? meeting.map(NextItem.meeting)
        }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            CommandCentreHeader(entry: entry)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 5) {
                ForEach(entry.configuration.metrics.prefix(4), id: \.rawValue) { MetricCard(metric: $0, entry: entry, compact: true) }
            }.padding(.top, 5)
            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text("NEEDS ATTENTION")
                    Spacer()
                    if attentionItems.count > 2 {
                        Link("+\(attentionItems.count - 2) more", destination: deepLink("pipeline", entry.silo)).font(.caption2).fontWeight(.regular).buttonStyle(.plain)
                    }
                }.font(.caption2.bold()).foregroundStyle(.secondary)
                if attentionItems.isEmpty { Label("No urgent items", systemImage: "checkmark.circle.fill").font(.caption2).foregroundStyle(.secondary) }
                else { ForEach(Array(attentionItems.prefix(2).enumerated()), id: \.offset) { AttentionRow(item: $0.element, accent: entry.silo.accent) } }
            }.padding(.top, 5)
            if let nextItem {
                VStack(alignment: .leading, spacing: 2) {
                    Text("NEXT").font(.caption2.bold()).foregroundStyle(.secondary)
                    Link(destination: nextItem.destination(for: entry.silo)) { NextRow(date: nextItem.date, title: nextItem.title, symbol: nextItem.symbol) }.buttonStyle(.plain)
                }.padding(.top, 5)
            }
            HStack { Quick("Pipeline", "pipeline", entry); Spacer(); Quick("CRM", "crm", entry); Spacer(); Quick("Tasks", "tasks", entry); Spacer(); Quick("Inbox", "messages", entry, "&filter=unread") }
                .padding(.top, 5)
        }.padding(.vertical, 7)
    }
    private func Quick(_ title: String, _ destination: String, _ entry: SummaryEntry, _ query: String = "") -> some View { Link(title, destination: deepLink(destination, entry.silo, query)).font(.caption.bold()).buttonStyle(.plain).foregroundStyle(entry.silo.accent) }
}

struct NextRow: View {
    let date: Date?; let title: String; let symbol: String
    var body: some View { HStack(spacing: 6) { Image(systemName: symbol).foregroundStyle(.secondary); if let date { Text(date, style: .time).font(.caption.bold()).fixedSize(horizontal: true, vertical: false) }; Text(title).font(.caption).lineLimit(1).truncationMode(.tail).layoutPriority(1) } }
}

private enum NextItem {
    case task(WidgetTask)
    case meeting(WidgetMeeting)
    var date: Date? { switch self { case .task(let task): return task.dueAt; case .meeting(let meeting): return meeting.start } }
    var title: String { switch self { case .task(let task): return task.title; case .meeting(let meeting): return meeting.title } }
    var symbol: String { switch self { case .task: return "checkmark.circle"; case .meeting: return "calendar" } }
    func destination(for silo: WidgetSilo) -> URL { switch self { case .task: return deepLink("tasks", silo); case .meeting: return deepLink("calendar", silo) } }
}

// BF_PORTAL_BLOCK_v592_WIDGET_SIZES
private func attentionTotal(_ entry: SummaryEntry) -> Int {
    if entry.silo == .ks { return attention(entry).reduce(0) { $0 + $1.count } } // BF_PORTAL_v854_KS_WIDGETS
    return entry.summary.tasksOverdue + entry.summary.documentsRequired + entry.summary.additionalStepsRequired + entry.summary.offersOutstanding
}

/// Lock screen, one line: "BF · 3 need attention".
struct InlineSummary: View {
    let entry: SummaryEntry
    var body: some View {
        let n = attentionTotal(entry)
        Text(n > 0 ? "\(entry.silo.rawValue) · \(n) need attention" : "\(entry.silo.rawValue) · All clear")
    }
}

/// Lock screen, circle: the needs-attention count.
struct CircularSummary: View {
    let entry: SummaryEntry
    var body: some View {
        VStack(spacing: 0) {
            Text("\(attentionTotal(entry))").font(.title2.bold()).minimumScaleFactor(0.6)
            Text(entry.silo.rawValue).font(.system(size: 9, weight: .semibold))
        }
    }
}

/// Lock screen, rectangle: count, the most urgent item and what's next.
struct RectangularSummary: View {
    let entry: SummaryEntry
    var body: some View {
        let items = attention(entry)
        VStack(alignment: .leading, spacing: 1) {
            Text(entry.silo == .ks ? "Keystone" : "Boreal \(entry.silo.rawValue)").font(.headline).lineLimit(1) // BF_PORTAL_v854_KS_WIDGETS
            if let first = items.first { Text("\(first.count) \(first.label)").lineLimit(1) }
            else { Text("No urgent items").lineLimit(1) }
            if let task = entry.summary.nextTask { Text("Next: \(task.title)").lineLimit(1) }
            else if let meeting = entry.summary.nextMeeting { Text("Next: \(meeting.title)").lineLimit(1) }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// iPad extra-large: every metric, every item that needs attention, and both the next task and meeting.
struct ExtraLargeSummary: View {
    let entry: SummaryEntry
    var body: some View {
        let items = attention(entry)
        VStack(alignment: .leading, spacing: 10) {
            CommandCentreHeader(entry: entry)
            HStack(spacing: 8) { ForEach(entry.configuration.metrics.prefix(4), id: \.rawValue) { MetricCard(metric: $0, entry: entry) } }
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("NEEDS ATTENTION").font(.caption2.bold()).foregroundStyle(.secondary)
                    if items.isEmpty { Label("No urgent items", systemImage: "checkmark.circle.fill").font(.caption).foregroundStyle(.secondary) }
                    else { ForEach(Array(items.enumerated()), id: \.offset) { AttentionRow(item: $0.element, accent: entry.silo.accent) } }
                }.frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .leading, spacing: 4) {
                    Text("NEXT").font(.caption2.bold()).foregroundStyle(.secondary)
                    if let task = entry.summary.nextTask {
                        Link(destination: deepLink("tasks", entry.silo)) { NextRow(date: task.dueAt, title: task.title, symbol: "checkmark.circle") }.buttonStyle(.plain)
                    }
                    if let meeting = entry.summary.nextMeeting {
                        Link(destination: deepLink("calendar", entry.silo)) { NextRow(date: meeting.start, title: meeting.title, symbol: "calendar") }.buttonStyle(.plain)
                    }
                    if entry.summary.nextTask == nil && entry.summary.nextMeeting == nil {
                        Text("Nothing scheduled").font(.caption).foregroundStyle(.secondary)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading)
            }
            Spacer(minLength: 0)
            HStack {
                ForEach([("Pipeline", "pipeline", ""), ("CRM", "crm", ""), ("Tasks", "tasks", ""), ("Calendar", "calendar", ""), ("Inbox", "messages", "&filter=unread")], id: \.0) { item in
                    Link(item.0, destination: deepLink(item.1, entry.silo, item.2)).font(.caption.bold()).buttonStyle(.plain).foregroundStyle(entry.silo.accent)
                    Spacer()
                }
            }
        }.padding(.vertical, 7)
    }
}

// MARK: - BF_PORTAL_MARKETING_WIDGET_v1 (Todd 2026-12-15)
// "Boreal Marketing": the PGI marketing work for Boreal Risk Management - firms registered with PGicover, follow-ups
// waiting, engagement today, LinkedIn left today and the Friday registration email. The figures come from
// GET /api/widget/marketing (BF-Server passes the staff token on to BI-Server), refreshed every 15 minutes.

struct MarketingFollowUp: Codable, Equatable {
    let contactId: String
    let name: String?
    let company: String?
    let dueAt: String?
}

struct MarketingSummary: Codable, Equatable {
    var registered: Int = 0
    var registeredThisWeek: Int = 0
    var followUps: Int = 0
    var followUpsOverdue: Int = 0
    var engagedToday: Int = 0
    var linkedinStepsLeft: Int = 0
    var linkedinInvitesLeft: Int = 0
    var fridayEmailOn: Bool = false
    var fridayEmailLastSent: String? = nil
    var fridayEmailNext: String? = nil
    var nextFollowUp: MarketingFollowUp? = nil
    var asOf: String? = nil

    private enum CodingKeys: String, CodingKey {
        case registered, registeredThisWeek, followUps, followUpsOverdue, engagedToday, linkedinStepsLeft, linkedinInvitesLeft
        case fridayEmailOn, fridayEmailLastSent, fridayEmailNext, nextFollowUp, asOf
    }
    init() {}
    init(from decoder: Decoder) throws {
        let v = try decoder.container(keyedBy: CodingKeys.self)
        registered = (try? v.decodeIfPresent(Int.self, forKey: .registered)) ?? 0
        registeredThisWeek = (try? v.decodeIfPresent(Int.self, forKey: .registeredThisWeek)) ?? 0
        followUps = (try? v.decodeIfPresent(Int.self, forKey: .followUps)) ?? 0
        followUpsOverdue = (try? v.decodeIfPresent(Int.self, forKey: .followUpsOverdue)) ?? 0
        engagedToday = (try? v.decodeIfPresent(Int.self, forKey: .engagedToday)) ?? 0
        linkedinStepsLeft = (try? v.decodeIfPresent(Int.self, forKey: .linkedinStepsLeft)) ?? 0
        linkedinInvitesLeft = (try? v.decodeIfPresent(Int.self, forKey: .linkedinInvitesLeft)) ?? 0
        fridayEmailOn = (try? v.decodeIfPresent(Bool.self, forKey: .fridayEmailOn)) ?? false
        fridayEmailLastSent = try? v.decodeIfPresent(String.self, forKey: .fridayEmailLastSent)
        fridayEmailNext = try? v.decodeIfPresent(String.self, forKey: .fridayEmailNext)
        nextFollowUp = try? v.decodeIfPresent(MarketingFollowUp.self, forKey: .nextFollowUp)
        asOf = try? v.decodeIfPresent(String.self, forKey: .asOf)
    }

    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: value) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: value)
    }
}

enum MarketingStore {
    static let key = "widget_marketing_BI"
    static func load() -> MarketingSummary? {
        guard let text = UserDefaults(suiteName: WidgetStore.group)?.string(forKey: key), let data = text.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(MarketingSummary.self, from: data)
    }
    static func refresh() async {
        guard let token = WidgetSharedSession.token, let base = WidgetSharedSession.apiBase,
              let url = URL(string: base + "/api/widget/marketing"),
              let defaults = UserDefaults(suiteName: WidgetStore.group) else { return }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("BI", forHTTPHeaderField: "X-Silo")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              let http = response as? HTTPURLResponse, http.statusCode == 200,
              (try? JSONDecoder().decode(MarketingSummary.self, from: data)) != nil,
              let text = String(data: data, encoding: .utf8) else { return }
        defaults.set(text, forKey: key)
    }
}

struct MarketingEntry: TimelineEntry {
    let date: Date
    let summary: MarketingSummary?
}

struct MarketingProvider: TimelineProvider {
    func placeholder(in context: Context) -> MarketingEntry { MarketingEntry(date: Date(), summary: MarketingSummary()) }
    func getSnapshot(in context: Context, completion: @escaping (MarketingEntry) -> Void) {
        completion(MarketingEntry(date: Date(), summary: MarketingStore.load() ?? MarketingSummary()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MarketingEntry>) -> Void) {
        Task {
            await MarketingStore.refresh()
            let entry = MarketingEntry(date: Date(), summary: MarketingStore.load())
            let next = Calendar.current.date(byAdding: .minute, value: 15, to: Date()) ?? Date().addingTimeInterval(900)
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }
}

struct BorealMarketingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "BorealMarketing", provider: MarketingProvider()) { entry in
            MarketingWidgetView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("Boreal Marketing")
        .description("PGI marketing: firms registered, follow-ups, LinkedIn and the Friday email.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}

private func marketingLink(_ tab: String) -> URL { URL(string: "bfportal://marketing?silo=BI&tab=\(tab)")! }
private func contactLink(_ id: String) -> URL { URL(string: "bfportal://contact?silo=BI&id=\(id)")! }

struct MarketingTile: View {
    let symbol: String; let value: String; let title: String; let detail: String?; let url: URL
    var body: some View {
        Link(destination: url) {
            VStack(alignment: .leading, spacing: 2) {
                Image(systemName: symbol).font(.caption).foregroundStyle(WidgetSilo.bi.accent)
                Text(value).font(.title3.bold()).minimumScaleFactor(0.55).lineLimit(1)
                Text(title).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                if let detail { Text(detail).font(.caption2).foregroundStyle(.tertiary).lineLimit(1) }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(7).background(.quaternary, in: RoundedRectangle(cornerRadius: 10))
        }.buttonStyle(.plain)
    }
}

struct MarketingWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: MarketingEntry

    var body: some View {
        if let s = entry.summary {
            switch family {
            case .systemSmall: small(s).widgetURL(marketingLink("register"))
            case .systemMedium: medium(s)
            default: large(s)
            }
        } else {
            VStack(spacing: 4) {
                Text("Boreal Marketing").font(.headline)
                Text("Open the portal once to update").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.widgetURL(URL(string: "bfportal://dashboard")!)
        }
    }

    private func header(_ s: MarketingSummary) -> some View {
        HStack(spacing: 6) {
            Circle().fill(WidgetSilo.bi.accent).frame(width: 7, height: 7)
            Text("Marketing").font(.caption.weight(.semibold)).lineLimit(1)
            Spacer(minLength: 6)
            if let d = MarketingSummary.date(s.asOf) {
                Text("Updated " + d.formatted(date: .omitted, time: .shortened)).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }

    private func tiles(_ s: MarketingSummary) -> [MarketingTile] {
        [MarketingTile(symbol: "building.columns.fill", value: "\(s.registered)", title: "Registered with PGI", detail: "+\(s.registeredThisWeek) this week", url: marketingLink("register")),
         MarketingTile(symbol: "arrowshape.turn.up.left.fill", value: "\(s.followUps)", title: "Follow-ups", detail: s.followUpsOverdue > 0 ? "\(s.followUpsOverdue) overdue" : "none overdue", url: marketingLink("outreach")),
         MarketingTile(symbol: "bolt.fill", value: "\(s.engagedToday)", title: "Engaged today", detail: "clicks, replies, accepts", url: marketingLink("outreach")),
         MarketingTile(symbol: "person.badge.plus", value: "\(s.linkedinStepsLeft)", title: "LinkedIn left today", detail: "\(s.linkedinInvitesLeft) invitations", url: marketingLink("linkedin"))]
    }

    private func attention(_ s: MarketingSummary) -> [(String, URL)] {
        var out: [(String, URL)] = []
        if s.followUpsOverdue > 0 { out.append(("\(s.followUpsOverdue) follow-ups overdue", marketingLink("outreach"))) }
        if s.linkedinStepsLeft > 0 { out.append(("LinkedIn session: \(s.linkedinStepsLeft) steps left", marketingLink("linkedin"))) }
        if !s.fridayEmailOn { out.append(("Friday email to PGI is off", marketingLink("register"))) }
        return out
    }

    private func small(_ s: MarketingSummary) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) {
                Capsule().fill(WidgetSilo.bi.accent).frame(width: 22, height: 3)
                Text("Marketing").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "building.columns.fill").foregroundStyle(WidgetSilo.bi.accent)
            Text("\(s.registered)").font(.system(size: 36, weight: .bold)).minimumScaleFactor(0.55).lineLimit(1)
            Text("Registered with PGI").font(.caption.weight(.semibold)).foregroundStyle(.secondary).lineLimit(1)
            Spacer(minLength: 0)
            Text("+\(s.registeredThisWeek) this week · \(s.followUps) follow-ups").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        }
    }

    private func medium(_ s: MarketingSummary) -> some View {
        let t = tiles(s)
        return VStack(alignment: .leading, spacing: 8) {
            header(s)
            HStack(spacing: 8) { t[0]; t[1] }
            if let first = attention(s).first {
                Link(destination: first.1) { Label(first.0, systemImage: "exclamationmark.circle.fill").font(.caption2).lineLimit(1) }.buttonStyle(.plain)
            } else {
                Label("All caught up", systemImage: "checkmark.circle.fill").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private func large(_ s: MarketingSummary) -> some View {
        let t = tiles(s)
        let items = attention(s)
        return VStack(alignment: .leading, spacing: 6) {
            header(s)
            if family == .systemExtraLarge {
                HStack(spacing: 8) { t[0]; t[1]; t[2]; t[3] }
            } else {
                VStack(spacing: 5) { HStack(spacing: 5) { t[0]; t[1] }; HStack(spacing: 5) { t[2]; t[3] } }
            }
            Text("NEEDS ATTENTION").font(.caption2.bold()).foregroundStyle(.secondary).padding(.top, 2)
            if items.isEmpty {
                Label("All caught up", systemImage: "checkmark.circle.fill").font(.caption2).foregroundStyle(.secondary)
            } else {
                ForEach(Array(items.prefix(family == .systemExtraLarge ? 3 : 2).enumerated()), id: \.offset) { pair in
                    Link(destination: pair.element.1) {
                        HStack(spacing: 5) {
                            Image(systemName: "exclamationmark.circle.fill").foregroundStyle(WidgetSilo.bi.accent)
                            Text(pair.element.0)
                            Spacer(minLength: 4)
                            Image(systemName: "chevron.right").font(.caption2).foregroundStyle(.tertiary)
                        }.font(.caption2).lineLimit(1)
                    }.buttonStyle(.plain)
                }
            }
            Text("NEXT").font(.caption2.bold()).foregroundStyle(.secondary).padding(.top, 2)
            if let f = s.nextFollowUp {
                Link(destination: contactLink(f.contactId)) {
                    HStack(spacing: 6) {
                        Image(systemName: "arrowshape.turn.up.left").foregroundStyle(.secondary)
                        Text("Follow up: " + [f.name, f.company].compactMap { $0 }.joined(separator: ", ")).font(.caption).lineLimit(1)
                    }
                }.buttonStyle(.plain)
            }
            if s.fridayEmailOn, let next = MarketingSummary.date(s.fridayEmailNext) {
                Link(destination: marketingLink("register")) {
                    HStack(spacing: 6) {
                        Image(systemName: "envelope").foregroundStyle(.secondary)
                        Text("Registration email to PGI " + next.formatted(.dateTime.weekday(.abbreviated).hour().minute())).font(.caption).lineLimit(1)
                    }
                }.buttonStyle(.plain)
            }
            Spacer(minLength: 0)
            HStack {
                Link("Register", destination: marketingLink("register")); Spacer()
                Link("Outreach", destination: marketingLink("outreach")); Spacer()
                Link("LinkedIn", destination: marketingLink("linkedin")); Spacer()
                Link("Flows", destination: marketingLink("flows"))
            }.font(.caption.bold()).buttonStyle(.plain).foregroundStyle(WidgetSilo.bi.accent)
        }.padding(.vertical, 7)
    }
}
