// Text in images, with macOS Vision. usage: ocr img... -> one JSON line per image: [{"t":text,"c":conf,"x":,"y":,"w":,"h":}] (top-left origin, 0..1)
import Foundation
import Vision
import AppKit
for p in CommandLine.arguments.dropFirst() {
  var out: [[String: Any]] = []
  if let img = NSImage(contentsOfFile: p), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    let r = VNRecognizeTextRequest()
    r.recognitionLevel = .accurate
    r.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: cg).perform([r])
    for o in r.results ?? [] {
      guard let c = o.topCandidates(1).first else { continue }
      let b = o.boundingBox
      out.append(["t": c.string, "c": c.confidence, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height])
    }
  }
  let d = try! JSONSerialization.data(withJSONObject: out)
  print(String(data: d, encoding: .utf8)!)
}
