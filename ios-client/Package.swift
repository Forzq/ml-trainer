// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Mockroom",
    platforms: [.iOS(.v16)],
    products: [.library(name: "Mockroom", type: .dynamic, targets: ["Mockroom"])],
    targets: [.target(name: "Mockroom")]
)
