# Only for -Pcairn.testRelease: keep the names of what the UI tests call into. Everything else,
# the app's own data classes included, is shrunk exactly as in a store build.
-keep class org.cairnbrowser.android.Cairn { *; }
-keep class org.cairnbrowser.android.CairnApp { *; }
-keep class org.cairnbrowser.android.TabSession { *; }
-keep class org.cairnbrowser.android.History { *; }
-keep class org.cairnbrowser.core.Space { *; }
