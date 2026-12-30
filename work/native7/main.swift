import AppKit
import CoreImage
import ImageIO
import Darwin

private func makeQRCode() -> Bool {
    let message = FileHandle.standardInput.readDataToEndOfFile()
    guard !message.isEmpty, message.count <= 1024,
          String(data: message, encoding: .utf8) != nil,
          let filter = CIFilter(name: "CIQRCodeGenerator") else { return false }
    filter.setValue(message, forKey: "inputMessage")
    filter.setValue("M", forKey: "inputCorrectionLevel")
    guard let image = filter.outputImage,
          let modules = CIContext(options: [.useSoftwareRenderer: true])
              .createCGImage(image, from: image.extent) else { return false }
    let scale = 12, quietZone = 4 * scale, width = modules.width * scale
    let side = width + 2 * quietZone
    guard let canvas = CGContext(data: nil, width: side, height: side,
                                 bitsPerComponent: 8, bytesPerRow: side,
                                 space: CGColorSpaceCreateDeviceGray(),
                                 bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
    canvas.interpolationQuality = .none
    canvas.setFillColor(gray: 1, alpha: 1)
    canvas.fill(CGRect(x: 0, y: 0, width: side, height: side))
    canvas.draw(modules, in: CGRect(x: quietZone, y: quietZone, width: width, height: width))
    let bytes = NSMutableData()
    guard let result = canvas.makeImage(),
          let destination = CGImageDestinationCreateWithData(bytes, "public.png" as CFString, 1, nil)
    else { return false }
    CGImageDestinationAddImage(destination, result, nil)
    guard CGImageDestinationFinalize(destination) else { return false }
    FileHandle.standardOutput.write(bytes as Data)
    return true
}

if CommandLine.arguments.dropFirst().first == "--qr" {
    exit(makeQRCode() ? 0 : 1)
}

private let entryFile = "server.mjs", fragmentName = "host=", titleText = "Life Orbit"
private func localized(_ chinese: String, _ english: String) -> String {
    Locale.preferredLanguages.first?.hasPrefix("en") == true ? english : chinese
}

private let productLine = localized("人生沙盘  ·  Mac 主机", "Life simulation  ·  Mac host")

private extension NSColor {
    convenience init(hex: Int) {
        self.init(srgbRed: CGFloat((hex >> 16) & 255) / 255,
                  green: CGFloat((hex >> 8) & 255) / 255,
                  blue: CGFloat(hex & 255) / 255, alpha: 1)
    }
    static let paper = NSColor(hex: 0x0B0F20)
    static let gold = NSColor(hex: 0xF2DDAC)
    static let coral = NSColor(hex: 0xE8BFA2)
    static let muted = NSColor(hex: 0xB8BFD7)
}

final class HostButton: NSButton {
    var primary = false
    override var isFlipped: Bool { false }
    override func resetCursorRects() {
        addCursorRect(bounds, cursor: isEnabled ? .pointingHand : .arrow)
    }
    override func draw(_ dirtyRect: NSRect) {
        let border = NSBezierPath(roundedRect: bounds.insetBy(dx: 1, dy: 1), xRadius: 12, yRadius: 12)
        let fill: NSColor = primary ? .gold : .paper
        (isHighlighted ? fill.blended(withFraction: 0.13, of: primary ? .white : .gold)! : fill)
            .withAlphaComponent(isEnabled ? 1 : 0.46).setFill()
        border.fill()
        if !primary {
            NSColor.gold.withAlphaComponent(0.23).setStroke()
            border.lineWidth = 1.25
            border.stroke()
        }
        let font = NSFont.systemFont(ofSize: 15, weight: .semibold)
        let color: NSColor = primary ? .paper : .gold
        let text = NSAttributedString(string: title, attributes: [.font: font, .foregroundColor: color])
        text.draw(at: NSPoint(x: round((bounds.width - text.size().width) / 2),
                             y: round((bounds.height - text.size().height) / 2)))
    }
}

final class HostDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private var window: NSWindow!
    private var gameURL: URL?
    private var process: Process?
    private var input: Pipe?
    private var stopping = false
    private var status = NSTextField(labelWithString: "")
    private var hint = NSTextField(labelWithString: "")
    private var dot = NSView()
    private var primary = HostButton()

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let appItem = menu.addItem(withTitle: titleText, action: nil, keyEquivalent: "")
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: localized("退出 ", "Quit ") + titleText, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        NSApp.mainMenu = menu

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 406, height: 310),
                          styleMask: [.titled, .closable, .miniaturizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = titleText
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = true
        window.backgroundColor = .paper
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        let root = window.contentView!
        let icon = NSImageView(frame: NSRect(x: 19, y: 182, width: 92, height: 92))
        icon.image = NSApp.applicationIconImage
        icon.imageScaling = .scaleProportionallyUpOrDown
        root.addSubview(icon)

        func label(_ title: String, _ frame: NSRect, _ size: CGFloat,
                   _ weight: NSFont.Weight, _ color: NSColor) -> NSTextField {
            let field = NSTextField(labelWithString: title)
            field.font = NSFont.systemFont(ofSize: size, weight: weight)
            field.frame = frame
            field.textColor = color
            root.addSubview(field)
            return field
        }
        _ = label(titleText, NSRect(x: 119, y: 225, width: 230, height: 39), 30, .bold, .gold)
        _ = label(productLine, NSRect(x: 120, y: 199, width: 230, height: 22), 14, .medium, .muted)
        let divider = NSView(frame: NSRect(x: 30, y: 167, width: 346, height: 1))
        divider.wantsLayer = true
        divider.layer?.backgroundColor = NSColor.gold.withAlphaComponent(0.14).cgColor
        root.addSubview(divider)
        dot = NSView(frame: NSRect(x: 32, y: 131, width: 10, height: 10))
        dot.wantsLayer = true
        dot.layer?.cornerRadius = 5
        root.addSubview(dot)
        status = label("", NSRect(x: 50, y: 123, width: 325, height: 24), 16, .semibold, .gold)
        hint = label("", NSRect(x: 29, y: 90, width: 351, height: 23), 13, .regular, .muted)
        func button(_ title: String, frame: NSRect, action: Selector, primary: Bool) -> HostButton {
            let control = HostButton(frame: frame)
            control.primary = primary
            control.isBordered = false
            control.title = title
            control.target = self
            control.action = action
            control.setButtonType(.momentaryChange)
            root.addSubview(control)
            return control
        }
        primary = button(localized("打开游戏", "Open game"), frame: NSRect(x: 29, y: 27, width: 186, height: 46),
                         action: #selector(openOrRetry), primary: true)
        _ = button(localized("停止并退出", "Stop & quit"), frame: NSRect(x: 227, y: 27, width: 150, height: 46),
                   action: #selector(stopHost), primary: false)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        launch()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        window.deminiaturize(nil)
        window.makeKeyAndOrderFront(nil)
        return true
    }

    private func launch() {
        guard process == nil else { return }
        gameURL = nil
        primary.isEnabled = false
        primary.title = localized("正在启动…", "Starting…")
        dot.layer?.backgroundColor = NSColor.coral.cgColor
        status.stringValue = localized("正在启动游戏主机", "Starting host")
        hint.stringValue = localized("准备就绪后，将自动打开默认浏览器。", "Your browser will open when the game is ready.")
        guard let launcher = Bundle.main.executableURL, let resources = Bundle.main.resourceURL else {
            return failed()
        }
        let binaries = launcher.deletingLastPathComponent()
        let game = resources.appendingPathComponent("game")
        let child = Process(), output = Pipe(), control = Pipe()
        input = control
        child.executableURL = binaries.appendingPathComponent("node")
        child.arguments = [game.appendingPathComponent(entryFile).path]
        child.currentDirectoryURL = game
        var environment = ProcessInfo.processInfo.environment
        environment.removeValue(forKey: "NODE_OPTIONS")
        environment.removeValue(forKey: "NODE_PATH")
        environment["PORT"] = "0"
        environment["QR_HELPER"] = launcher.path
        child.environment = environment
        child.standardInput = control
        child.standardOutput = output
        child.standardError = FileHandle.nullDevice
        child.terminationHandler = { [weak self] task in
            DispatchQueue.main.async {
                guard let self = self, self.process === task else { return }
                self.process = nil
                self.input = nil
                if self.stopping { NSApp.reply(toApplicationShouldTerminate: true) }
                else { self.failed() }
            }
        }
        process = child
        do { try child.run() } catch {
            process = nil
            input = nil
            failed()
            return
        }

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            var firstLine = Data()
            var received = false
            while true {
                let bytes = output.fileHandleForReading.availableData
                if bytes.isEmpty { break }
                if received { continue }
                firstLine.append(bytes)
                if let end = firstLine.firstIndex(of: 10) {
                    received = true
                    let line = String(decoding: firstLine[..<end], as: UTF8.self)
                    firstLine.removeAll()
                    DispatchQueue.main.async {
                        guard let self = self, self.process === child, !self.stopping else { return }
                        self.ready(line)
                    }
                } else if firstLine.count > 4096 {
                    received = true
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self = self, self.process === child, self.gameURL == nil,
                  child.isRunning, !self.stopping else { return }
            child.terminate()
        }
    }

    private func failed() {
        gameURL = nil
        dot.layer?.backgroundColor = NSColor.coral.cgColor
        status.stringValue = localized("游戏主机未运行", "Host is offline")
        hint.stringValue = localized("请重新启动。若仍然失败，请重新解压完整的应用。", "Restart or extract the full app again.")
        primary.title = localized("重新启动", "Restart")
        primary.isEnabled = true
    }

    private func ready(_ line: String) {
        guard let url = URL(string: line), url.scheme == "http", url.host == "127.0.0.1",
              url.user == nil, url.password == nil, url.port != nil, url.path == "/",
              let fragment = url.fragment, fragment.hasPrefix(fragmentName), fragment.count > fragmentName.count else {
            if let process = process, process.isRunning { process.terminate() }
            return
        }
        gameURL = url
        dot.layer?.backgroundColor = NSColor(hex: 0x9EB0FF).cgColor
        status.stringValue = localized("本机游戏已启动", "Game running")
        hint.stringValue = localized("对局期间请保持 Mac 联网、唤醒，并保留此窗口。", "Stay online. Keep this window open and Mac awake.")
        primary.title = localized("重新打开游戏", "Reopen game")
        primary.isEnabled = true
        openOrRetry()
    }

    @objc private func openOrRetry() {
        if let url = gameURL {
            if !NSWorkspace.shared.open(url) { hint.stringValue = localized("无法打开默认浏览器，请检查浏览器设置后重试。", "Check your default browser and try again.") }
        } else { launch() }
    }

    @objc private func stopHost() { NSApp.terminate(nil) }

    func windowWillClose(_ notification: Notification) { if !stopping { stopHost() } }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        stopping = true
        guard let child = process, child.isRunning else { return .terminateNow }
        try? input?.fileHandleForWriting.close()
        if child.isRunning { child.terminate() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            guard let self = self, self.process === child, child.isRunning else { return }
            kill(child.processIdentifier, SIGKILL)
        }
        return .terminateLater
    }
}

let application = NSApplication.shared
let delegate = HostDelegate()
application.setActivationPolicy(.regular)
application.appearance = NSAppearance(named: .darkAqua)
application.delegate = delegate
application.run()
