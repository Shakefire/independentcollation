import java.util.Properties
import java.io.FileInputStream

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

fun signingValue(property: String, envName: String): String? {
    val fromEnv = System.getenv(envName)?.trim()?.takeIf { it.isNotEmpty() }
    if (fromEnv != null) return fromEnv
    return keystoreProperties.getProperty(property)?.trim()?.takeIf { it.isNotEmpty() }
}

val releaseStoreFile = signingValue("storeFile", "RELEASE_STORE_FILE")
val releaseStorePassword = signingValue("storePassword", "RELEASE_STORE_PASSWORD")
val releaseKeyAlias = signingValue("keyAlias", "RELEASE_KEY_ALIAS")
val releaseKeyPassword = signingValue("keyPassword", "RELEASE_KEY_PASSWORD")
val releaseSecrets = listOf(releaseStoreFile, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
val releaseSecretsComplete = releaseSecrets.all { it != null }

fun assertReleaseSigning() {
    if (!releaseSecretsComplete) {
        throw GradleException(
            "Release signing credentials are missing or incomplete. " +
                "Provide android/key.properties (storeFile, storePassword, keyAlias, keyPassword) " +
                "or RELEASE_STORE_FILE, RELEASE_STORE_PASSWORD, RELEASE_KEY_ALIAS, and RELEASE_KEY_PASSWORD. " +
                "Release builds do not fall back to the debug keystore.",
        )
    }
    val store = file(releaseStoreFile!!)
    if (!store.isFile) {
        throw GradleException(
            "Release keystore file was not found. Release builds do not fall back to the debug keystore.",
        )
    }
}

val releaseRequested = gradle.startParameter.taskNames.any { name ->
    name.contains("Release", ignoreCase = true)
}
if (releaseRequested) {
    assertReleaseSigning()
}

android {
    namespace = "com.submissionsportal.submissions_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.electionresults.field"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            if (releaseSecretsComplete) {
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
            }
        }
    }

    buildTypes {
        release {
            // Never assign signingConfigs.debug here. A release without credentials must fail.
            if (releaseSecretsComplete) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    // lintVitalRelease frequently stalls on this host while resolving Maven lint deps.
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

tasks.configureEach {
    val signsRelease = name.contains("Release", ignoreCase = true) &&
        (name.startsWith("package") || name.startsWith("sign") || name.startsWith("assemble") || name.startsWith("bundle"))
    if (signsRelease) {
        doFirst { assertReleaseSigning() }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
