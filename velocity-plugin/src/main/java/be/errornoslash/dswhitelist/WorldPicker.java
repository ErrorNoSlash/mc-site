package be.errornoslash.dswhitelist;

import com.velocitypowered.api.command.CommandManager;
import com.velocitypowered.api.command.CommandSource;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.RegisteredServer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.slf4j.Logger;

/*
 * The world picker, so nobody has to type /server: /worlds (or /menu) lists every world with how many
 * play there and whether it's up, and takes you to the one you pick. /lobby (or /hub) goes back to the
 * lobby, the first world in velocity.toml's "try" list.
 *
 * Bedrock players get a native Bedrock menu, a button per world with a block for an icon (a Geyser
 * form, through Floodgate: see BedrockMenu), and it opens by itself when they land in the lobby and
 * stay there, so a phone player picks a world with one tap. Java players get the list in chat, each
 * world clickable. Archived worlds are off the proxy's server list (DsWhitelistPlugin), so they never
 * show here.
 */
final class WorldPicker {

    // the site's accent colour, as in the server list entry (DS_MOTD)
    static final TextColor ACCENT = TextColor.color(0x09add3);

    // the block on each world's button in the Bedrock menu (textures from the game itself, so nothing to
    // download); a world that isn't listed gets grass
    private static final Map<String, String> ICONS = Map.of(
            "survival", "textures/blocks/grass_side_carried",
            "survival-old", "textures/blocks/cobblestone_mossy",
            "anarchy", "textures/blocks/tnt_side");
    private static final String LOBBY_ICON = "textures/blocks/end_stone";
    private static final String OTHER_ICON = "textures/blocks/grass_side_carried";

    // a world that hasn't answered in this time is shown as offline
    private static final long PING_TIMEOUT_SECONDS = 2;
    // how long a Bedrock player stays in the lobby before the menu opens by itself: SmartRejoin sends
    // returning players on to their last world within a moment, and they shouldn't get the menu
    private static final long LOBBY_WAIT_SECONDS = 4;

    /* One world as the picker shows it: its server, whether it answered, how many play there. */
    record World(RegisteredServer server, String name, boolean up, int players) {

        /* What's under the name: where you are, who plays there, or that it's down. */
        String status(String here) {
            if (name.equals(here)) {
                return "you're here";
            }
            if (!up) {
                return "offline";
            }
            return players == 0 ? "nobody playing" : players + (players == 1 ? " player" : " players");
        }
    }

    private final ProxyServer proxy;
    private final Object plugin;
    private final Logger logger;
    // only with Floodgate on the proxy (checked once every plugin is loaded); without it, the chat list
    private BedrockMenu bedrock;

    WorldPicker(ProxyServer proxy, Object plugin, Logger logger) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.logger = logger;
    }

    /* The commands; called when the proxy has started, so Floodgate is known to be there or not. */
    void register() {
        bedrock = proxy.getPluginManager().isLoaded("floodgate") ? new BedrockMenu() : null;
        CommandManager commands = proxy.getCommandManager();
        commands.register(commands.metaBuilder("worlds").aliases("menu").plugin(plugin).build(), new SimpleCommand() {
            @Override
            public void execute(Invocation invocation) {
                if (!(invocation.source() instanceof Player player)) {
                    invocation.source().sendMessage(Component.text("Only players can pick a world."));
                    return;
                }
                String[] arguments = invocation.arguments();
                if (arguments.length == 0) {
                    open(player);
                } else {
                    // /worlds survival: straight there (what the chat list's links run)
                    go(player, arguments[0].toLowerCase(Locale.ROOT));
                }
            }

            @Override
            public List<String> suggest(Invocation invocation) {
                String typed = invocation.arguments().length == 0 ? "" : invocation.arguments()[0].toLowerCase(Locale.ROOT);
                List<String> names = new ArrayList<>();
                for (RegisteredServer server : proxy.getAllServers()) {
                    // the names players know: the lobby as "lobby"
                    String name = label(server.getServerInfo().getName());
                    if (invocation.arguments().length <= 1 && name.startsWith(typed)) {
                        names.add(name);
                    }
                }
                return names;
            }
        });
        commands.register(commands.metaBuilder("lobby").aliases("hub").plugin(plugin).build(), (SimpleCommand) invocation -> {
            if (invocation.source() instanceof Player player) {
                go(player, lobby());
            }
        });
        logger.info("World picker: /worlds and /lobby" + (bedrock == null ? "" : ", a Bedrock menu for Floodgate players"));
    }

    /* A player switched worlds: a Bedrock player who landed in the lobby, and is still there after a
       moment, gets the menu by itself (when they join, or when their world went down under them). */
    void arrived(Player player) {
        if (bedrock == null || !lobby().equals(here(player)) || !bedrock.isBedrock(player)) {
            return;
        }
        proxy.getScheduler()
                .buildTask(plugin, () -> {
                    if (player.isActive() && lobby().equals(here(player))) {
                        open(player);
                    }
                })
                .delay(LOBBY_WAIT_SECONDS, TimeUnit.SECONDS)
                .schedule();
    }

    /* The picker itself: the Bedrock menu for Bedrock players, the chat list for everyone else. */
    void open(Player player) {
        worlds().thenAccept(worlds -> {
            if (!player.isActive()) {
                return;
            }
            String here = here(player);
            if (bedrock != null && bedrock.isBedrock(player)) {
                bedrock.show(player, worlds, here, this);
            } else {
                player.sendMessage(chatList(worlds, here));
            }
        });
    }

    /* Takes a player to a world by name ("lobby" works too); Velocity says it if the world is down. */
    void go(Player player, String world) {
        String name = world.equals("lobby") ? lobby() : world;
        if (name.equals(here(player))) {
            player.sendMessage(Component.text("You're already in " + label(name) + ".", NamedTextColor.GRAY));
            return;
        }
        proxy.getServer(name).ifPresentOrElse(
                server -> player.createConnectionRequest(server).connectWithIndication(),
                () -> player.sendMessage(Component.text("There's no world called " + world + ". ", NamedTextColor.RED)
                        .append(Component.text("See /worlds", NamedTextColor.GRAY))));
    }

    /* Every world, pinged at once: the lobby last, the rest a-z. */
    private CompletableFuture<List<World>> worlds() {
        String lobby = lobby();
        List<RegisteredServer> servers = new ArrayList<>(proxy.getAllServers());
        servers.sort(Comparator
                .comparing((RegisteredServer server) -> server.getServerInfo().getName().equals(lobby))
                .thenComparing(server -> server.getServerInfo().getName()));

        List<CompletableFuture<World>> pings = new ArrayList<>();
        for (RegisteredServer server : servers) {
            pings.add(server.ping()
                    .orTimeout(PING_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                    .handle((ping, error) -> new World(server, server.getServerInfo().getName(), error == null,
                            server.getPlayersConnected().size())));
        }
        return CompletableFuture.allOf(pings.toArray(CompletableFuture[]::new))
                .thenApply(done -> pings.stream().map(CompletableFuture::join).toList());
    }

    /* The list in chat: a world per line, the name a link that takes you there. */
    private Component chatList(List<World> worlds, String here) {
        Component list = Component.text("DS NETWORK", ACCENT, TextDecoration.BOLD)
                .append(Component.text("  pick a world", NamedTextColor.GRAY));
        for (World world : worlds) {
            boolean current = world.name().equals(here);
            Component name = Component.text(label(world.name()), current ? NamedTextColor.GREEN
                    : world.up() ? NamedTextColor.WHITE : NamedTextColor.DARK_GRAY);
            if (!current && world.up()) {
                name = name.clickEvent(ClickEvent.runCommand("/worlds " + world.name()))
                        .hoverEvent(HoverEvent.showText(Component.text("Go to " + label(world.name()), ACCENT)));
            }
            list = list.appendNewline()
                    .append(Component.text(" » ", NamedTextColor.DARK_GRAY))
                    .append(name)
                    .append(Component.text("  " + world.status(here), world.up() || current
                            ? NamedTextColor.GRAY : NamedTextColor.RED));
        }
        return list;
    }

    /* The lobby's server name: the first world in velocity.toml's "try" list. */
    String lobby() {
        List<String> order = proxy.getConfiguration().getAttemptConnectionOrder();
        return order.isEmpty() ? "limbo" : order.get(0);
    }

    /* The world a player is in right now ("" while they switch). */
    private static String here(Player player) {
        return player.getCurrentServer().map(connection -> connection.getServerInfo().getName()).orElse("");
    }

    /* What a world is called to players: the lobby is "lobby", whatever its server is named. */
    String label(String name) {
        return name.equals(lobby()) ? "lobby" : name;
    }

    /* The block on a world's button in the Bedrock menu. */
    String icon(String name) {
        return name.equals(lobby()) ? LOBBY_ICON : ICONS.getOrDefault(name, OTHER_ICON);
    }
}
