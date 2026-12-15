// BF_PORTAL_WIDGET_v29
import SwiftUI
import WidgetKit

@main
struct BorealWidgetBundle: WidgetBundle {
    var body: some Widget {
        BorealSummaryWidget()
        BorealMarketingWidget() // BF_PORTAL_MARKETING_WIDGET_v1
    }
}
