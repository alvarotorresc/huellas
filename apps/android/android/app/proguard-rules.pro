# Credential Manager finds its provider by reflection.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

# Stack traces stay readable with the mapping file of the build.
-keepattributes SourceFile,LineNumberTable
