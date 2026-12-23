plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.hnetmedia.hnet_tv"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Définitif une fois l'application publiée.
        applicationId = "com.hnetmedia.tv"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // Clé de signature du propriétaire (jamais dans le dépôt) ; sans elle, clé « debug » d'essai.
    val keystore = System.getenv("HNET_KEYSTORE_PATH")
    if (keystore != null) {
        signingConfigs.create("release") {
            storeFile = file(keystore)
            storePassword = System.getenv("HNET_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("HNET_KEY_ALIAS") ?: "hnettv"
            keyPassword = System.getenv("HNET_KEYSTORE_PASSWORD")
        }
    }

    // Sans moteur Flutter x86_64, les bibliothèques x86_64 des extensions feraient planter l'application : on les retire.
    val cibles = project.findProperty("target-platform")?.toString()
    if (cibles != null && !cibles.contains("x64")) packaging { jniLibs { excludes += "lib/x86_64/**" } }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
        }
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
