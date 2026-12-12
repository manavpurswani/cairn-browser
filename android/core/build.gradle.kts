plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.kotlin.plugin.serialization")
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    testImplementation(kotlin("test"))
}

tasks.test {
    useJUnitPlatform()
    // The fixtures the Mac's own code writes (test/ios-contract.test.ts), shared with the iPhone's tests.
    systemProperty("cairn.fixtures", rootProject.file("../ios/CairnKit/Tests/CairnKitTests/Fixtures").absolutePath)
}
