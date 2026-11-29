plugins {
    java
}

group = "be.errornoslash"
version = "1.2.0"

repositories {
    mavenCentral()
    maven("https://repo.papermc.io/repository/maven-public/")
    // ViaVersion's API, for the version range in the MOTD (the proxy has ViaVersion itself)
    maven("https://repo.viaversion.com")
}

dependencies {
    // Velocity 4 (built for Java 25); the annotation processor writes velocity-plugin.json
    compileOnly("com.velocitypowered:velocity-api:4.3.2-SNAPSHOT")
    annotationProcessor("com.velocitypowered:velocity-api:4.3.2-SNAPSHOT")
    // pinned to a release; the plugin only calls methods that have been in it since 5.0
    compileOnly("com.viaversion:viaversion-api:5.12.3")
    // LuckPerms' API (Maven Central), for the rank badges in the server list hover
    compileOnly("net.luckperms:api:5.4")
}

java {
    toolchain.languageVersion = JavaLanguageVersion.of(25)
}

tasks.withType<JavaCompile>().configureEach {
    options.release = 25
    options.encoding = "UTF-8"
}

tasks.jar {
    archiveFileName = "ds-whitelist-${project.version}.jar"
}
