# Case 05 — Android NDK Configuration

Verifikasi: 9 Desember 2026, Asia/Jakarta. Scope: instalasi NDK dan kompilasi APK debug
untuk Project Initialization. NDK dipasang manual oleh developer melalui Android Studio.

**Hasil:** instalasi/config NDK valid. Build standar gagal pada cache incremental Kotlin
lintas drive. Build diagnostik dengan incremental Kotlin nonaktif khusus proses tersebut
berhasil menghasilkan APK; ini tidak mengubah hasil FAIL build standar.

## Matriks pemeriksaan

| ID        | Pemeriksaan                                | Status | Bukti teknis                                                                                                                                                                                                                |
| --------- | ------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NDK-05-01 | Keberadaan/versi source.properties         | PASS   | `Sdk/ndk/28.2.13676358/source.properties`: Pkg.Revision dan Pkg.BaseRevision `28.2.13676358`, release `r28c`                                                                                                                |
| NDK-05-02 | Compiler Clang                             | PASS   | `toolchains/llvm/prebuilt/windows-x86_64/bin/clang.exe` ada dan --version berjalan: Android Clang `19.0.1`, host target x86_64-w64-windows-gnu                                                                              |
| NDK-05-03 | ndkVersion project                         | PASS   | android/app/build.gradle.kts memakai `ndkVersion = flutter.ndkVersion`; FlutterExtension.kt SDK terpasang menetapkan `28.2.13676358`                                                                                        |
| NDK-05-04 | Flutter/Gradle/AGP/JDK compatibility       | PASS   | Flutter stable `3.50.2`, Dart `3.14.2`, wrapper `9.3.1`, AGP `9.1.1`, JDK Android Studio `21.0.9`. Memenuhi minimum SDK; build diagnostik berhasil tanpa bypass validasi                                                    |
| NDK-05-05 | Eksekusi flutter doctor -v                 | PASS   | Exit 0, SDK Android ditemukan pada path yang diberikan; laporan menyebut issues in 3 categories                                                                                                                             |
| NDK-05-06 | Kesehatan environment doctor tanpa issue   | FAIL   | PATH flutter/dart masih D:/Flutter/flutter; sebagian Android licenses belum diterima; Visual Studio Windows desktop belum dipasang. Tidak semua temuan ini memblokir target APK                                             |
| NDK-05-07 | flutter pub get                            | PASS   | Exit 0, Got dependencies. Ada 4 newer versions available, tidak di-upgrade; pubspec.yaml/pubspec.lock identik dengan baseline                                                                                               |
| NDK-05-08 | flutter build apk --debug --no-pub standar | FAIL   | Exit 1, assembleDebug 428.0 detik, task `:firebase_core:compileDebugKotlin`; incremental cache error, source C: vs project D:                                                                                               |
| NDK-05-09 | Build diagnostik nonincremental            | PASS   | Perintah Flutter sama, sementara GRADLE_OPTS memuat `-Dorg.gradle.project.kotlin.incremental=false`; exit 0, assembleDebug 104.6 detik, APK terbentuk                                                                       |
| NDK-05-10 | Keberadaan/integritas APK diagnostik       | PASS   | APK baru 145259189 bytes / 138.53 MiB; ZIP 246 entries, AndroidManifest.xml/classes.dex/libflutter.so ditemukan; aapt dump badging berhasil                                                                                 |
| NDK-05-11 | Dependency/config project dipertahankan    | PASS   | Hash SHA-256 7 file sebelum/sesudah sama: pubspec.yaml/lock, settings/app/root build.gradle.kts, gradle.properties dan wrapper properties. Tidak ada upgrade/downgrade, clean/delete cache, atau perubahan keamanan Windows |

Tidak ada check yang dilewati karena NDK belum tersedia. Status **BLOCKED** akan
dipakai jika pemeriksaan tidak dapat dijalankan; pada kasus ini build standar benar-benar
dijalankan dan gagal, sedangkan APK bisa diverifikasi dari build diagnostik.

## Toolchain dan doctor

SDK Android: `C:\Users\LENOVO\AppData\Local\Android\Sdk`. local.properties memakai
path dengan penulisan `sdk` huruf kecil; path tersebut valid pada Windows dan tidak diubah.
SDK Flutter yang digunakan secara eksplisit: `C:\Users\LENOVO\flutter\bin\flutter.bat`.

`gradlew.bat --version --no-daemon` mengonfirmasi wrapper Gradle 9.3.1 dan JVM 21.0.9.
DependencyVersionChecker.kt pada Flutter terpasang menetapkan minimum Gradle 9.3.1
dan minimum AGP 9.1.1. Build memberi warning dukungan versi tersebut akan ditinggalkan
di masa depan; ini tidak menjadi alasan mengubah versi saat verifikasi ini.
Warning Kotlin menyebut versi terdeteksi 2.4.10; deklarasi plugin project tetap 2.3.20
dan hash settings.gradle.kts tidak berubah.

Doctor dijalankan sebelum build. PATH global masih menunjuk SDK Flutter lama;
semua perintah verifikasi memakai path SDK baru secara eksplisit. Tidak ada perubahan
PATH persisten atau Windows Developer Mode. Beberapa lisensi SDK masih dilaporkan
belum diterima, tetapi lisensi Platform 36 dan 34 yang dibutuhkan build sudah diterima
sebelumnya. Tidak ada penerimaan lisensi interaktif otomatis pada verifikasi ini.
Visual Studio berkaitan dengan target Windows desktop, yang tidak dibangun di Case 05.

Selama build standar, Gradle otomatis memasang SDK Platform 36 revision 2 dan
Platform 34 revision 3 sesuai konfigurasi/plugin yang sudah ada. Ini adalah perubahan
paket SDK lokal; tidak ada versi dependency atau compileSdk di source project diubah.

## Penyebab build standar gagal

Task yang gagal: `:firebase_core:compileDebugKotlin`. Error utama:

```text
Could not close incremental caches
this and base files have different roots:
C:\Users\LENOVO\AppData\Local\Pub\Cache\hosted\pub.dev\firebase_core-5.2.0\android\...
D:\laragon\www\booking_bus\apps\customer-mobile\android
```

Stack mengarah ke Kotlin RelocatableFileToPathConverter/relativeTo saat menyimpan
incremental cache. Instalasi NDK sudah melewati pemeriksaan. Satu percobaan diagnostik
dengan incremental Kotlin dimatikan berhasil tanpa mengganti versi/config file.
Hasil ini mendukung diagnosis cache path lintas drive, bukan acceptance build standar.

## Reproduksi diagnostik tanpa perubahan file

Contoh dari apps/customer-mobile; GRADLE_OPTS lama dipulihkan dalam finally:

```powershell
$previousGradleOpts = $env:GRADLE_OPTS
try {
    $env:GRADLE_OPTS = ($previousGradleOpts + ' -Dorg.gradle.project.kotlin.incremental=false').Trim()
    C:\Users\LENOVO\flutter\bin\flutter.bat build apk --debug --no-pub
} finally {
    if ($null -eq $previousGradleOpts) {
        Remove-Item Env:\GRADLE_OPTS -ErrorAction SilentlyContinue
    } else {
        $env:GRADLE_OPTS = $previousGradleOpts
    }
}
```

Penonaktifan incremental adalah opsi yang didokumentasikan
[Kotlin](https://kotlinlang.org/docs/gradle-compilation-and-caches.html);
prefix system property org.gradle.project mengikuti
[Gradle project properties](https://docs.gradle.org/current/userguide/project_properties.html).
Ini menonaktifkan optimasi cache kompilasi, tidak melewati validasi versi/dependency.
Tidak ada property permanen ditambahkan ke gradle.properties. Build standar berikutnya
belum diuji ulang; jangan menganggap masalah permanen sudah diperbaiki.

## APK dan bukti lokal

- Path: `apps/customer-mobile/build/app/outputs/flutter-apk/app-debug.apk`.
- Size: 145259189 bytes, 138.53 MiB.
- SHA-256: `00F656FA3A18D7288ED5A7F853DCCD1EA73FFA74C6F6910F072423A804123606`.
- Timestamp UTC: `2026-12-09T16:36:52.0778455Z`, setelah start build diagnostik.
- Package: `com.example.booking_bus_mobile`, versionCode 1, versionName 1.0.0.
- minSdk 24, targetSdk/compileSdk 36; ABI arm64-v8a, armeabi-v7a, x86_64.
- ZIP berisi manifest, DEX dan library native Flutter. APK belum dipasang/dijalankan.

Log dan metadata di `.tooling/case05-android-ndk/`: doctor.log, gradle-version.log,
pub-get.log, build-apk.log, build-apk-nonincremental.log, exit-code files,
config-before.json, config-after-pub-get.json, installed-toolchain.json,
apk-verification.json dan apk-badging.txt. Folder ini lokal dan di-ignore.

## Status lanjutan

Blocker instalasi NDK lama terselesaikan. Build standar masih perlu penanganan
incremental cache lintas drive secara terarah; workaround proses di atas sudah teruji.
Warning PATH/lisensi doctor tetap perlu ditinjau manual sesuai target SDK; tidak ada
pengaturan Windows atau lisensi yang diubah otomatis.

Case 05 tidak menguji runtime Firebase Auth Android. Temuan isolasi project emulator
Flutter Android dan audit dependency pada [audit Auth](firebase-auth-audit.md) tetap
terbuka. Full Project Initialization/PH-01 tidak dinyatakan PASS dari keberhasilan
build diagnostik ini.
