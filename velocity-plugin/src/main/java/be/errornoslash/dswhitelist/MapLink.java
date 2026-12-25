package be.errornoslash.dswhitelist;

import com.velocitypowered.api.command.CommandManager;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.slf4j.Logger;

/*
 * /map: a player's own way into the web map, a link to click (Java) or a code to type (Bedrock).
 *
 * Both work once, for 10 minutes. Only their fingerprints are written to map-logins.tsv, which the
 * website's API reads: columns link, code, uuid, name, expires (epoch ms). Asking again replaces the old one.
 */
final class MapLink {

    private static final long VALID_MILLIS = 10 * 60 * 1000;
    private static final long COOLDOWN_MILLIS = 10 * 1000;
    // no 0/O or 1/I: the code is read off a screen and typed
    private static final String CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private record Login(String line, long expires) {
    }

    private final ProxyServer proxy;
    private final Object plugin;
    private final Path file;
    private final Logger logger;
    private final String url;
    private final SecureRandom random = new SecureRandom();
    private final Map<UUID, Login> logins = new ConcurrentHashMap<>();

    MapLink(ProxyServer proxy, Object plugin, Path dataDirectory, Logger logger) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.file = dataDirectory.resolve("map-logins.tsv");
        this.logger = logger;
        String set = System.getenv("DS_MAP_URL");
        this.url = set == null || set.isBlank() ? "https://mc-api.errornoslash.be/map" : set;
    }

    void register() {
        CommandManager commands = proxy.getCommandManager();
        commands.register(commands.metaBuilder("map").plugin(plugin).build(), (SimpleCommand) invocation -> {
            if (invocation.source() instanceof Player player) {
                send(player);
            }
        });
    }

    private synchronized void send(Player player) {
        long now = System.currentTimeMillis();
        Login old = logins.get(player.getUniqueId());
        if (old != null && now - (old.expires() - VALID_MILLIS) < COOLDOWN_MILLIS) {
            player.sendMessage(MiniMessage.miniMessage().deserialize("<gray>Wait a few seconds before asking again.</gray>"));
            return;
        }

        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String link = HexFormat.of().formatHex(bytes);
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < 8; i++) {
            code.append(CODE_LETTERS.charAt(random.nextInt(CODE_LETTERS.length())));
        }
        long expires = now + VALID_MILLIS;
        logins.put(player.getUniqueId(), new Login(hash(link) + "\t" + hash(code.toString()) + "\t"
                + player.getUniqueId() + "\t" + player.getUsername() + "\t" + expires, expires));
        try {
            write(now);
        } catch (IOException exception) {
            logger.warn("Could not write " + file, exception);
            player.sendMessage(MiniMessage.miniMessage().deserialize("<red>The map link can't be made right now.</red>"));
            return;
        }

        player.sendMessage(MiniMessage.miniMessage().deserialize(
                "<newline>   <bold><#09add3>MAP</#09add3></bold>  <gray>only for you, for 10 minutes</gray><newline>"
                        + "<newline>   <click:open_url:'" + url + "/login?t=" + link + "'><#09add3>➜</#09add3> <white><underlined>open the map</underlined></white></click>"
                        + "<newline>   <gray>or go to</gray> <white>" + url.replaceFirst("^https?://", "") + "</white>"
                        + "<newline>   <gray>and enter</gray> <#ffd166><bold>" + code.substring(0, 4) + " " + code.substring(4) + "</bold></#ffd166><newline>"));
    }

    private void write(long now) throws IOException {
        logins.values().removeIf(login -> login.expires() <= now);
        StringBuilder out = new StringBuilder();
        logins.values().forEach(login -> out.append(login.line()).append('\n'));
        Path temporary = file.resolveSibling(file.getFileName() + ".tmp");
        Files.writeString(temporary, out, StandardCharsets.UTF_8);
        Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
    }

    private static String hash(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
