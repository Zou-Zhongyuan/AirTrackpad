import AppKit

// Finder places the app and the Applications shortcut over this backdrop.
func render(_ factor: Int, file: String) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 660 * factor, pixelsHigh: 400 * factor,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    bitmap.size = NSSize(width: 660, height: 400)
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)!
    let blue = NSColor(srgbRed: 0.04, green: 0.40, blue: 0.89, alpha: 1)
    let ink = NSColor(srgbRed: 0.08, green: 0.14, blue: 0.24, alpha: 1)
    let muted = NSColor(srgbRed: 0.28, green: 0.36, blue: 0.47, alpha: 1)
    let sky = NSColor(srgbRed: 0.86, green: 0.93, blue: 1, alpha: 1)
    NSGradient(starting: .white, ending: sky)!.draw(in: NSRect(x: 0, y: 0, width: 660, height: 400), angle: 270)
    func caption(_ text: String, _ y: CGFloat, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor) {
        let string = NSAttributedString(string: text, attributes: [.font: NSFont.systemFont(ofSize: size, weight: weight),
                                                                    .foregroundColor: color])
        string.draw(at: NSPoint(x: (660 - string.size().width) / 2, y: y))
    }
    caption("AirTrackpad", 329, 32, .bold, ink)
    caption("将左侧应用拖入右侧的“应用程序”文件夹", 294, 17, .medium, muted)
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 283, y: 192))
    arrow.line(to: NSPoint(x: 377, y: 192))
    arrow.move(to: NSPoint(x: 357, y: 212))
    arrow.line(to: NSPoint(x: 377, y: 192))
    arrow.line(to: NSPoint(x: 357, y: 172))
    arrow.lineWidth = 6
    arrow.lineCapStyle = .round
    arrow.lineJoinStyle = .round
    blue.setStroke()
    arrow.stroke()
    caption("Drag AirTrackpad into Applications", 41, 15, .semibold, ink)
    caption("macOS 14+   ·   Apple silicon", 19, 12, .medium, muted)
    try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: file))
}

try render(1, file: "install.png")
try render(2, file: "install@2x.png")
