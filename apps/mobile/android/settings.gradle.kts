pluginManagement {
    val flutterSdkPath =
        run {
            val properties = java.util.Properties()
            file("local.properties").inputStream().use { properties.load(it) }
            val flutterSdkPath = properties.getProperty("flutter.sdk")
            require(flutterSdkPath != null) { "flutter.sdk not set in local.properties" }
            flutterSdkPath
        }

    includeBuild("$flutterSdkPath/packages/flutter_tools/gradle")

    repositories {
        // Prefer local DNS-bypass Maven proxy when available (see maven-proxy.ps1).
        maven { url = uri("http://127.0.0.1:8765/google/") }
        maven { url = uri("http://127.0.0.1:8765/maven2/") }
        maven { url = uri("http://127.0.0.1:8765/plugins/") }
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    // AGP 9 skips Kotlin on file_picker 11; stay on 8.x so the plugin compiles.
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "2.1.0" apply false
}

include(":app")
