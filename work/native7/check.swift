import Foundation
import CoreImage

let executable = URL(fileURLWithPath: CommandLine.arguments[1])

func encode(_ value: String) throws -> (Int32, Data) {
    let input = Pipe(), output = Pipe(), helper = Process()
    helper.executableURL = executable
    helper.arguments = ["--qr"]
    helper.standardInput = input
    helper.standardOutput = output
    try helper.run()
    try input.fileHandleForWriting.write(contentsOf: Data(value.utf8))
    try input.fileHandleForWriting.close()
    let data = output.fileHandleForReading.readDataToEndOfFile()
    helper.waitUntilExit()
    return (helper.terminationStatus, data)
}

let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                          options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
for url in ["http://192.0.2.1:49152/#join=ABC123",
            "http://192.0.2.25:51234/#join=" + String(repeating: "J0_g", count: 8),
            "http://198.51.100.128:65535/#join=" + String(repeating: "aB0123", count: 10)] {
    let (code, data) = try encode(url)
    guard code == 0, let image = CIImage(data: data),
          let decoded = detector.features(in: image).first as? CIQRCodeFeature,
          decoded.messageString == url else {
        fatalError("二维码解码验证失败")
    }
}
for bad in ["", String(repeating: "x", count: 1025)] {
    let (code, data) = try encode(bad)
    precondition(code != 0 && data.isEmpty, "无效输入被接受")
}
print("二维码验证通过")
