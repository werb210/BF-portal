// BF_PORTAL_WIDGET_v29
import AppIntents
import WidgetKit

enum MetricChoice: String, AppEnum {
    case pipeline, tasksDueToday, unreadMessages, commissionEarned
    // BF_PORTAL_WIDGET_BI_MARKETING_v1 - Boreal Risk Management marketing figures (from the Marketing widget's feed).
    case pgiRegistered, followUps, engagedToday, linkedinLeft
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Metric"
    static var caseDisplayRepresentations: [MetricChoice: DisplayRepresentation] = [
        .pipeline: "Pipeline", .tasksDueToday: "Tasks Due Today",
        .unreadMessages: "Unread Messages", .commissionEarned: "Commission Earned",
        .pgiRegistered: "Registered with PGI (Risk Management)", .followUps: "Follow-ups (Risk Management)",
        .engagedToday: "Engaged Today (Risk Management)", .linkedinLeft: "LinkedIn Left Today (Risk Management)"
    ]
    var metric: WidgetMetric { WidgetMetric(rawValue: rawValue)! }
}

enum SiloChoice: String, AppEnum {
    // BF_PORTAL_WIDGET_BI_MARKETING_v1 (Todd 2026-12-22) - only Boreal Financial and Boreal Risk Management to pick.
    case followApp, bf, bi
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Business"
    static var caseDisplayRepresentations: [SiloChoice: DisplayRepresentation] = [
        .followApp: "Follow the portal", .bf: "Boreal Financial", .bi: "Boreal Risk Management"
    ]
    var silo: WidgetSilo {
        switch self {
        // BF_PORTAL_v854_KS_WIDGETS - upper-cased: the portal mirrors BF / BI / SLF / KS (older builds wrote lower case).
        case .followApp:
            // The portal can be on SLF or Keystone; the widget then shows Boreal Financial.
            let s = WidgetSilo(rawValue: (WidgetStore.silo ?? "BF").uppercased()) ?? .bf
            return s == .bi ? .bi : .bf
        case .bf: return .bf
        case .bi: return .bi
        }
    }
}

struct SummaryConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Boreal Portal"
    static var description = IntentDescription("Pick the business and what each tile shows.")
    @Parameter(title: "Business", default: .followApp) var silo: SiloChoice
    @Parameter(title: "First", default: .pipeline) var first: MetricChoice
    @Parameter(title: "Second", default: .tasksDueToday) var second: MetricChoice
    @Parameter(title: "Third", default: .unreadMessages) var third: MetricChoice
    @Parameter(title: "Fourth", default: .commissionEarned) var fourth: MetricChoice
    var metrics: [WidgetMetric] { [first.metric, second.metric, third.metric, fourth.metric] }
}
