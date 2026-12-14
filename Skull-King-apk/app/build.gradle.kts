import javax.inject.Inject

plugins {
    id("com.android.application")
}

/** Builds the single-player page from apps/web (needs Node and pnpm, after `pnpm install`). */
abstract class BuildSoloWeb : DefaultTask() {
    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @get:Internal
    abstract val repo: DirectoryProperty

    @get:Inject
    abstract val exec: ExecOperations

    @TaskAction
    fun build() {
        val windows = System.getProperty("os.name").startsWith("Windows")
        val pnpm = if (windows) listOf("cmd", "/c", "pnpm") else listOf("pnpm")
        val out = assets.get().dir("solo").asFile.absolutePath
        exec.exec {
            workingDir = repo.get().asFile
            commandLine(pnpm + listOf("--filter", "@skull-king/web", "build:solo", "--outDir", out))
        }
    }
}

androidComponents {
    onVariants { variant ->
        val task = tasks.register<BuildSoloWeb>("build${variant.name.replaceFirstChar(Char::uppercase)}SoloWeb") {
            repo.set(rootProject.layout.projectDirectory.dir(".."))
            // The web sources are spread over the whole repo; Vite is quick enough to always run.
            outputs.upToDateWhen { false }
        }
        variant.sources.assets?.addGeneratedSourceDirectory(task, BuildSoloWeb::assets)
    }
}

android {
    namespace = "io.github.skullking.join"
    compileSdk = 37

    defaultConfig {
        applicationId = "io.github.skullking.join"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        // The game protocol this app was built against; hosts announce theirs in the TXT record.
        buildConfigField("int", "PROTOCOL_VERSION", "1")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.activity:activity-ktx:1.13.0")
    // Serves the bundled single-player page to the WebView.
    implementation("androidx.webkit:webkit:1.14.0")
    // QR scanning with ZXing: works offline, no Google Play services.
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")

    testImplementation("junit:junit:4.13.2")
}
