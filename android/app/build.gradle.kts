import java.util.Properties

plugins {
    id("com.android.application")
}

// AdMob IDs. Debug builds always use Google's test IDs (never click real ads on your own device).
// For release, add to ~/.gradle/gradle.properties (or pass -P):  admobAppId=ca-app-pub-XXX~YYY  admobRewardedId=ca-app-pub-XXX/ZZZ
val testAdmobAppId = "ca-app-pub-3940256099942544~3347511713"
val testRewardedId = "ca-app-pub-3940256099942544/5224354917"
val admobAppId = (project.findProperty("admobAppId") as String?) ?: testAdmobAppId
val admobRewardedId = (project.findProperty("admobRewardedId") as String?) ?: testRewardedId

// Release signing: create android/keystore.properties (never commit it) with
// storeFile=/abs/path/upload.jks, storePassword=..., keyAlias=upload, keyPassword=...
val ksProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.mosaicbloom.game"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mosaicbloom.game"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures { buildConfig = true }

    signingConfigs {
        if (!ksProps.isEmpty()) {
            create("release") {
                storeFile = file(ksProps.getProperty("storeFile"))
                storePassword = ksProps.getProperty("storePassword")
                keyAlias = ksProps.getProperty("keyAlias")
                keyPassword = ksProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            manifestPlaceholders["admobAppId"] = testAdmobAppId
            buildConfigField("String", "REWARDED_AD_UNIT", "\"$testRewardedId\"")
        }
        release {
            manifestPlaceholders["admobAppId"] = admobAppId
            buildConfigField("String", "REWARDED_AD_UNIT", "\"$admobRewardedId\"")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (!ksProps.isEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Aligns kotlin-stdlib versions pulled in transitively by AndroidX (avoids duplicate classes).
    implementation(platform("org.jetbrains.kotlin:kotlin-bom:1.8.22"))
    implementation("androidx.activity:activity:1.9.3")
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.gms:play-services-ads:23.6.0")
    implementation("com.google.android.ump:user-messaging-platform:3.1.0")
}
