allprojects {
    repositories {
        // Prefer local DNS-bypass Maven proxy when available (see maven-proxy.ps1).
        maven { url = uri("http://127.0.0.1:8765/google/") }
        maven { url = uri("http://127.0.0.1:8765/maven2/") }
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
