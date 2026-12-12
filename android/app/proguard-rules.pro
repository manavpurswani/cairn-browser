# GeckoView ships its own consumer rules. Keep the serializable models' generated serializers.
-keepclassmembers class org.cairnbrowser.** { *** Companion; }
-keepclasseswithmembers class org.cairnbrowser.** { kotlinx.serialization.KSerializer serializer(...); }
