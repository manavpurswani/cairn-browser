plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// CI runs the UI tests a second time against the shrunk release build (-Pcairn.testRelease),
// signed with the debug key, so R8 can't quietly break what the tests already cover.
val testRelease = providers.gradleProperty("cairn.testRelease").isPresent

android {
    namespace = "org.cairnbrowser.android"
    // GeckoView 162 and Compose 1.13 compile against Android 17 (API 37.2).
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        applicationId = "com.cairnbrowser.android"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // CI's emulator needs only its own ABI: -Pcairn.abi=x86_64 keeps the test app small.
        providers.gradleProperty("cairn.abi").orNull?.let { ndk { abiFilters += it } }
        // The intent extras the UI tests start from (MainActivity.debugSetup). Never in a store build.
        buildConfigField("boolean", "TEST_HOOKS", "$testRelease")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    signingConfigs {
        // The upload key comes from CI secrets; without them a release build is left unsigned.
        val store = System.getenv("CAIRN_ANDROID_KEYSTORE")
        if (store != null) create("upload") {
            storeFile = file(store)
            storePassword = System.getenv("CAIRN_ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("CAIRN_ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("CAIRN_ANDROID_KEY_PASSWORD")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("upload") ?: if (testRelease) signingConfigs.getByName("debug") else null
            if (testRelease) proguardFiles("proguard-test.pro")
            testProguardFiles("proguard-androidtest.pro")
        }
        debug {
            buildConfigField("boolean", "TEST_HOOKS", "true")
        }
    }
    testBuildType = if (testRelease) "release" else "debug"

    // The UI tests read the same library fixture the desktop's code writes.
    sourceSets["androidTest"].assets.directories.add("../../ios/CairnKit/Tests/CairnKitTests/Fixtures")

    packaging {
        resources.excludes += setOf("META-INF/{AL2.0,LGPL2.1}", "META-INF/versions/9/OSGI-INF/MANIFEST.MF")
    }
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(project(":core"))
    implementation("org.mozilla.geckoview:geckoview:162.0.20261204170453")
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    // Google Drive sync: the sign-in that gives Cairn its own hidden folder in your Drive.
    implementation("com.google.android.gms:play-services-auth:22.0.0")

    debugImplementation("androidx.compose.ui:ui-tooling")
    androidTestImplementation(platform("androidx.compose:compose-bom:2026.12.00"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
}
