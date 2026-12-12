# The test APK, when it's shrunk with the release build (-Pcairn.testRelease): compile-time
# annotations the test libraries mention but never load.
-dontwarn javax.lang.model.**
-dontwarn com.google.errorprone.annotations.**
