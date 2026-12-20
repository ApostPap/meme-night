import java.util.Properties

plugins {
    id("com.android.application")
}

// The page the app opens: your deployment's TV screen. Set it once in tv-app/local.properties
// (not committed):
//   memeNightUrl=https://your-app.vercel.app/tv
// or pass it per build: gradlew assembleRelease -PmemeNightUrl=https://your-app.vercel.app/tv
val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
val memeNightUrl: String = providers.gradleProperty("memeNightUrl").orNull
    ?: localProperties.getProperty("memeNightUrl")
    ?: "https://your-app.vercel.app/tv".also {
        logger.warn("memeNightUrl is not set: the TV app will open a placeholder address. See tv-app/app/build.gradle.kts.")
    }

android {
    namespace = "app.memenight.tv"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.memenight.tv"
        minSdk = 23
        targetSdk = 36
        versionCode = 2
        versionName = "1.1"
        buildConfigField("String", "START_URL", "\"$memeNightUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Sideloaded onto your own TV, so it's signed with this computer's debug key: no keystore to manage.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
