import SwiftUI

@main
struct GenshinBuildApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}

struct ContentView: View {
    var body: some View {
        WebView()
            .background(Color(red: 10 / 255, green: 12 / 255, blue: 22 / 255))
            .ignoresSafeArea(.container, edges: .bottom)
            .preferredColorScheme(.dark)
    }
}
