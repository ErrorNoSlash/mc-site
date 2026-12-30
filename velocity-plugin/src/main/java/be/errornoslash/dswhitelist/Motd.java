package be.errornoslash.dswhitelist;

import com.velocitypowered.api.event.proxy.ProxyPingEvent;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.ServerPing;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.minimessage.MiniMessage;
import net.kyori.adventure.text.minimessage.tag.resolver.Placeholder;
import net.kyori.adventure.text.minimessage.tag.resolver.TagResolver;
import net.kyori.adventure.text.minimessage.tag.standard.StandardTags;
import org.slf4j.Logger;

/*
 * The server list entry (the MOTD), from DS_MOTD in the compose file: MiniMessage, two lines split
 * by <newline>, where <versions> becomes the Java versions players can join with ("1.10 – 26.3").
 * That range is asked from ViaVersion, so updating ViaVersion or ViaBackwards updates it by itself.
 *
 * The same range is also the version name a client sees when its own version can't join (in red,
 * on the right of the server list entry).
 *
 * Without DS_MOTD, or without ViaVersion, the ping is left alone and velocity.toml's motd shows.
 */
final class Motd {

    // the MOTD may only colour and style text
    private static final MiniMessage MINI_MESSAGE = MiniMessage.builder()
            .tags(TagResolver.builder()
                    .resolver(StandardTags.color())
                    .resolver(StandardTags.decorations())
                    .resolver(StandardTags.gradient())
                    .resolver(StandardTags.reset())
                    .resolver(StandardTags.newline())
                    .build())
            .build();

    // pings come often (every open server list asks); the range only changes when ViaVersion does
    private static final long RANGE_CACHE_MILLIS = 60_000;

    private final ProxyServer proxy;
    private final Logger logger;
    private final String template;

    // the drawn entry, kept until the range changes: pings are the easiest thing to flood
    private record Drawn(String range, Component description) {
    }

    private volatile Drawn drawn;
    private volatile String cachedRange;
    private volatile long cachedAt;
    private boolean warned;

    Motd(ProxyServer proxy, Logger logger) {
        this.proxy = proxy;
        this.logger = logger;
        String value = System.getenv("DS_MOTD");
        this.template = value == null || value.isBlank() ? null : value;
    }

    void apply(ProxyPingEvent event) {
        if (template == null) {
            return;
        }
        String range = versionRange();
        if (range == null) {
            return;
        }
        Component description;
        try {
            Drawn last = drawn;
            if (last == null || !last.range().equals(range)) {
                last = new Drawn(range, MINI_MESSAGE.deserialize(template, Placeholder.unparsed("versions", range)));
                drawn = last;
            }
            description = last.description();
        } catch (RuntimeException badMarkup) {
            warnOnce("DS_MOTD isn't valid MiniMessage, showing velocity.toml's motd instead", badMarkup);
            return;
        }
        ServerPing ping = event.getPing();
        event.setPing(ping.asBuilder()
                .description(description)
                .version(new ServerPing.Version(ping.getVersion().getProtocol(), range))
                .build());
    }

    /* the same entry while the network is closed: MAINTENANCE where the versions were, and the message,
       roughly centred, as the second line. null when there is no DS_MOTD to build on */
    Component maintenance(String message) {
        int split = template == null ? -1 : template.indexOf("<newline>");
        if (split < 0) {
            return null;
        }
        String line = message.lines().findFirst().orElse("");
        // the list is about 270 pixels wide, a letter about 6 and a space 4
        String padding = " ".repeat(Math.max(0, (270 - 6 * line.length()) / 8));
        try {
            return MINI_MESSAGE.deserialize(template.substring(0, split).replace("<versions>", "MAINTENANCE")
                    + "<newline>" + padding + "<#ffd166>" + MINI_MESSAGE.escapeTags(line) + "</#ffd166>");
        } catch (RuntimeException badMarkup) {
            warnOnce("DS_MOTD isn't valid MiniMessage, showing the plain maintenance message", badMarkup);
            return null;
        }
    }

    private String versionRange() {
        long now = System.currentTimeMillis();
        if (cachedRange != null && now - cachedAt < RANGE_CACHE_MILLIS) {
            return cachedRange;
        }
        if (!proxy.getPluginManager().isLoaded("viaversion")) {
            return null;
        }
        try {
            String range = ViaVersionRange.current();
            if (range != null) {
                cachedRange = range;
                cachedAt = now;
            }
            return range;
        } catch (RuntimeException | LinkageError viaProblem) {
            // a ViaVersion that changed its API: keep the server list working with the plain motd
            warnOnce("Could not ask ViaVersion for the supported versions, showing velocity.toml's motd", viaProblem);
            return null;
        }
    }

    private synchronized void warnOnce(String message, Throwable cause) {
        if (!warned) {
            logger.warn(message, cause);
            warned = true;
        }
    }
}
