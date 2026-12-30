import AppKit
import WebKit

let lan = CommandLine.arguments.dropFirst().first == "--lan"
func localAddress(_ host: String) -> Bool {
    if !lan { return host == "127.0.0.1" }
    var first: UnsafeMutablePointer<ifaddrs>?
    guard getifaddrs(&first) == 0, let start = first else { return false }
    defer { freeifaddrs(start) }
    for entry in sequence(first: start, next: { $0.pointee.ifa_next }) {
        guard let address = entry.pointee.ifa_addr, address.pointee.sa_family == AF_INET,
              String(cString: entry.pointee.ifa_name).hasPrefix("en") else { continue }
        var name = [CChar](repeating: 0, count: Int(NI_MAXHOST))
        if getnameinfo(address, socklen_t(address.pointee.sa_len), &name, socklen_t(name.count), nil, 0, NI_NUMERICHOST) == 0,
           String(cString: name) == host { return true }
    }
    return false
}
guard let input = readLine(), let url = URL(string: input),
      let host = url.host, localAddress(host), url.scheme == "http", url.port != nil,
      url.fragment?.hasPrefix("join=") == true else { exit(2) }

let application = NSApplication.shared
application.setActivationPolicy(.prohibited)
let configuration = WKWebViewConfiguration()
configuration.websiteDataStore = .nonPersistent()
let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: lan ? 390 : 820, height: lan ? 844 : 1024), configuration: configuration)
let probe = """
(() => {
  const name = document.getElementById('name')
  if(name && !window.joining) {
    window.joining = true
    name.value = '星海'
    document.querySelector('[data-do=enter]').click()
    return 'joining'
  }
  if(document.getElementById('invite') || document.querySelector('[data-do=start]')) return 'failed'
  if(document.querySelector('.lobby') && !window.exiting) {
    if(document.documentElement.scrollWidth > innerWidth) return 'failed'
    if(\(lan) ? !document.querySelector('.lan-badge') || document.querySelector('[data-do=listen],[data-dictate]') : !document.querySelector('[data-do=listen]')) return 'failed'
    window.exiting = true
    document.querySelector('[data-do=leave]').click()
    document.querySelector('[data-do=quit]').click()
    return 'leaving'
  }
  if(window.exiting && name) return 'done'
  return 'waiting'
})()
"""
func poll() {
    webView.evaluateJavaScript(probe) { result, error in
        if error != nil || result as? String == "failed" { exit(3) }
        if result as? String == "done" {
            if lan {
                print("WebKit 手机尺寸局域网入座、手动操作和退出通过")
                exit(0)
            }
            print("WebKit 平板尺寸入座、访客权限、收听入口和退出通过")
            exit(0)
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { poll() }
    }
}
webView.load(URLRequest(url: url))
DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { poll() }
DispatchQueue.main.asyncAfter(deadline: .now() + 15) { exit(4) }
application.run()
