package be.errornoslash.dswhitelist;

import com.velocitypowered.api.event.proxy.ProxyPingEvent;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.ServerPing;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;

/*
 * The list that shows when someone hovers the player count in their server list: who's online,
 * highest rank first, each with the same coloured badge as in the tab list and chat.
 *
 * The client only understands the old "§" colour codes here, so the badge colours are the closest
 * of those. Without LuckPerms on the proxy, the names are listed without badges.
 */
final class OnlineList {

    // a long list would cover the screen; the rest are counted on the last line
    private static final int MAX_SHOWN = 12;

    // the badges, as in tab_groups.yml and styled-chat.json: "§c§lOWNER§r §c" = red bold badge, red name
    private static final Map<String, String> BADGES = Map.of(
            "owner", "§c§lOWNER§r §c",
            "admin", "§6§lADMIN§r §6",
            "mod", "§a§lMOD§r §a",
            "default", "§7MEMBER§r §f");

    private final ProxyServer proxy;
    private final Logger logger;
    private boolean warned;

    OnlineList(ProxyServer proxy, Logger logger) {
        this.proxy = proxy;
        this.logger = logger;
    }

    void apply(ProxyPingEvent event) {
        List<Entry> entries = new ArrayList<>();
        boolean ranks = proxy.getPluginManager().isLoaded("luckperms");
        for (Player player : proxy.getAllPlayers()) {
            LuckPermsRanks.Rank rank = ranks ? rankOf(player.getUniqueId()) : null;
            entries.add(new Entry(player, rank));
        }
        if (entries.isEmpty()) {
            return;
        }
        // highest rank first, then a-z
        entries.sort(Comparator
                .comparingInt((Entry entry) -> entry.rank == null ? 0 : -entry.rank.weight())
                .thenComparing(entry -> entry.player.getUsername().toLowerCase(Locale.ROOT)));

        List<ServerPing.SamplePlayer> sample = new ArrayList<>();
        for (int i = 0; i < entries.size() && i < MAX_SHOWN; i++) {
            Entry entry = entries.get(i);
            sample.add(new ServerPing.SamplePlayer(label(entry), entry.player.getUniqueId()));
        }
        if (entries.size() > MAX_SHOWN) {
            sample.add(new ServerPing.SamplePlayer("§7... and " + (entries.size() - MAX_SHOWN) + " more", new UUID(0, 0)));
        }
        event.setPing(event.getPing().asBuilder().clearSamplePlayers().samplePlayers(sample).build());
    }

    private static String label(Entry entry) {
        String name = entry.player.getUsername();
        if (entry.rank == null) {
            return "§f" + name;
        }
        String badge = BADGES.get(entry.rank.group().toLowerCase(Locale.ROOT));
        return badge == null ? "§f" + name : badge + name;
    }

    private LuckPermsRanks.Rank rankOf(UUID uuid) {
        try {
            return LuckPermsRanks.of(uuid);
        } catch (RuntimeException | LinkageError problem) {
            // a LuckPerms that changed its API: keep listing the names, without badges
            warnOnce(problem);
            return null;
        }
    }

    private synchronized void warnOnce(Throwable cause) {
        if (!warned) {
            logger.warn("Could not read ranks from LuckPerms, the server list shows names without badges", cause);
            warned = true;
        }
    }

    private record Entry(Player player, LuckPermsRanks.Rank rank) {
    }
}
