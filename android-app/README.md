# ArogyaMesh Android App (Kotlin + Jetpack Compose)

## Prerequisites
- Android Studio Ladybug+ or Android SDK (API 35)
- JDK 17+

## Generate Gradle Wrapper & Build Debug/Signed APK
1. Open `/android-app` in Android Studio, OR from terminal with Gradle installed:
   ```bash
   cd android-app
   gradle wrapper --gradle-version 8.9
   ./gradlew assembleDebug
   ```
2. Output APK will be generated at:
   `android-app/app/build/outputs/apk/debug/app-debug.apk`
3. For a signed release APK:
   ```bash
   ./gradlew assembleRelease
   ```
