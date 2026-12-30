import CoreGraphics
import Foundation
import ImageIO

func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 255) / 255,
            green: CGFloat((hex >> 8) & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: alpha)
}
func render(size: Int, url: URL) {
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                        bytesPerRow: size*4, space: space,
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.scaleBy(x: CGFloat(size)/1024, y: CGFloat(size)/1024)
    let mask = CGPath(roundedRect: CGRect(x: 94, y: 94, width: 836, height: 836),
                      cornerWidth: 186, cornerHeight: 186, transform: nil)
    ctx.addPath(mask)
    ctx.clip()
    let center = CGPoint(x: 512, y: 512)
    func halo(_ point: CGPoint, _ radius: CGFloat, _ colors: [CGColor]) {
        let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: nil)!
        ctx.drawRadialGradient(gradient,startCenter: point,startRadius: 0,endCenter: point,endRadius: radius,options: [])
    }
    ctx.setFillColor(color(0x07091b))
    ctx.fill(CGRect(x: 0,y: 0,width: 1024,height: 1024))
    halo(center,565,[color(0xffb468),color(0x474696),color(0x0A0C22)])
    halo(CGPoint(x: 692,y: 665),285,[color(0xffedac),color(0xf48e62,0.7),color(0x7053ac,0)])
    let disc=CGRect(x: 258,y: 258,width: 508,height: 508)
    ctx.setFillColor(color(0x0a0c20))
    ctx.fillEllipse(in: disc)
    ctx.setStrokeColor(color(0xf7d99b))
    ctx.setLineWidth(12)
    ctx.strokeEllipse(in: disc)
    ctx.translateBy(x: 512,y: 512)
    ctx.rotate(by: 0.44)
    ctx.setLineWidth(9)
    ctx.setStrokeColor(color(0xfff3d7))
    ctx.strokeEllipse(in: CGRect(x:-390,y:-72,width:780,height:144))
    ctx.rotate(by: -0.44)
    let star = CGPoint(x: 192,y: 167)
    halo(star,105,[color(0xffffff),color(0xffbd70,0)])
    ctx.beginPath()
    for step in 0..<8 {
        let radius: CGFloat = step%2 == 0 ? 102 : 19
        let angle = CGFloat(step) * .pi / 4
        let point = CGPoint(x:star.x+cos(angle)*radius,y:star.y+sin(angle)*radius)
        if step==0 {ctx.move(to:point)} else {ctx.addLine(to:point)}
    }
    ctx.setFillColor(color(0xfff4dc))
    ctx.fillPath()
    let destination = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, ctx.makeImage()!, nil)
    precondition(CGImageDestinationFinalize(destination))
}
let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
for points in [16,32,128,256,512] {
    for scale in [1,2] {
        let suffix = scale == 2 ? "@2x" : ""
        let name = "icon_\(points)x\(points)\(suffix).png"
        render(size: points * scale, url: directory.appendingPathComponent(name))
    }
}
