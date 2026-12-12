pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // GeckoView, Mozilla's Android build of Firefox's engine.
        maven("https://maven.mozilla.org/maven2/")
    }
}
rootProject.name = "cairn-android"
include(":core", ":app")
