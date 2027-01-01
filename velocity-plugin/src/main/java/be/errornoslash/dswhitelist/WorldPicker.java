package be.errornoslash.dswhitelist;

import com.velocitypowered.api.command.CommandManager;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.event.player.PlayerChooseInitialServerEvent;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import com.velocitypowered.api.proxy.server.RegisteredServer;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.slf4j.Logger;

/*
 * The world picker, so nobody has to type /server: /worlds (or /menu) lists every world with how many
 * play there and whether it's up, and takes you to the one you pick. /lobby (or /hub) goes back to the
 * lobby, the first world in velocity.toml's "try" list.
 *
 * Bedrock players get a native Bedrock menu, a button per world with a block for an icon (a Geyser
 * form, through Floodgate: see BedrockMenu); Java players get the list in chat, drawn like the tab list,
 * a click on a world taking them there. Either opens by itself when a player lands in the lobby and
 * stays there, so nobody has to know a command. Archived worlds are off the proxy's server list
 * (DsWhitelistPlugin), so they never show here.
 *
 * SmartRejoin sends returning players straight to their last world. When that one is asleep they wait in
 * the lobby while it wakes: without a world around them, the game gives up after 30 seconds.
 */
final class WorldPicker {

    private static final MiniMessage MINI_MESSAGE = MiniMessage.miniMessage();

    // the border of the chat list, the same as the tab list's (server/config/velocitab/tab_groups.yml)
    private static final String BORDER = "<#09add3>♦</#09add3><#0b7f99><st>                                          "
            + "</st></#0b7f99><#09add3>♦</#09add3>";

    // the block on a world's button in the Bedrock menu, grass for the rest
    private static final Map<String, String> ICONS = Map.of(
            "survival", "textures/blocks/grass_side_carried",
            "survival-old", "textures/blocks/cobblestone_mossy",
            "anarchy", "textures/blocks/tnt_side");
    private static final String LOBBY_ICON = "textures/blocks/end_stone";
    private static final String OTHER_ICON = "textures/blocks/grass_side_carried";

    // a world that hasn't answered in this time is shown as offline
    private static final long PING_TIMEOUT_SECONDS = 2;
    // everyone who asks within this time gets the same answers: /worlds over and over can't flood the worlds
    private static final long PING_CACHE_MILLIS = 3000;
    // SmartRejoin sends returning players on within a moment, they shouldn't get the picker
    private static final long LOBBY_WAIT_SECONDS = 4;

    /* One world as the picker shows it: its server, whether it answered, whether it only sleeps (AutoStopper
       wakes it for the first player), how many play there. */
    record World(RegisteredServer server, String name, boolean up, boolean asleep, int players) {

        boolean canJoin() {
            return up || asleep;
        }

        /* What's under the name: where you are, who plays there, or that it's down. */
        String status(String here) {
            if (name.equals(here)) {
                return "you're here";
            }
            if (!up) {
                return asleep ? "asleep, wakes up when you join" : "offline";
            }
            return players == 0 ? "nobody playing" : players + (players == 1 ? " player" : " players");
        }
    }

    /* whether a world answered, and when it was asked */
    private record Answer(CompletableFuture<Boolean> up, long askedAt) {
    }

    // the worlds that sleep while nobody plays there (DS_SLEEPING_WORLDS in the compose file)
    private final List<String> sleepers = List.of(System.getenv().getOrDefault("DS_SLEEPING_WORLDS", "").trim().split("\\s*,\\s*"));
    private final Map<String, Answer> answers = new ConcurrentHashMap<>();
    // who goes on to which world once they're in the lobby
    private final Map<UUID, String> waking = new ConcurrentHashMap<>();
    private final ProxyServer proxy;
    private final Object plugin;
    private final Logger logger;
    // vanished staff aren't counted for players who can't see them
    private final Vanish vanish;
    // the worlds turned off with mc-off, a name per line with the date and the reason behind it
    private final Path offFile;
    // only with Floodgate on the proxy (checked once every plugin is loaded); without it, the chat list
    private BedrockMenu bedrock;

    WorldPicker(ProxyServer proxy, Object plugin, Vanish vanish, Path offFile, Logger logger) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.vanish = vanish;
        this.offFile = offFile;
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
                    // the names you type: the lobby as "lobby"
                    String name = server.getServerInfo().getName();
                    name = name.equals(lobby()) ? "lobby" : name;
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

    /* The first world of someone who joins: the lobby instead, when the one they were sent to is asleep. */
    CompletableFuture<Void> joining(PlayerChooseInitialServerEvent event) {
        UUID id = event.getPlayer().getUniqueId();
        waking.remove(id);
        RegisteredServer first = event.getInitialServer().orElse(null);
        RegisteredServer lobby = proxy.getServer(lobby()).orElse(null);
        if (first == null || lobby == null || !sleepers.contains(first.getServerInfo().getName())) {
            return CompletableFuture.completedFuture(null);
        }
        return isUp(first).thenAccept(up -> {
            if (!up) {
                waking.put(id, first.getServerInfo().getName());
                event.setInitialServer(lobby);
            }
        });
    }

    /* A player landed in the lobby. Waiting for a world to wake: off to it, and AutoStopper keeps them here
       until it's up. Still here after a moment (they joined, or their world went down under them): the
       picker opens by itself, the menu on Bedrock, the list in chat on Java. */
    void arrived(Player player) {
        if (!lobby().equals(here(player))) {
            return;
        }
        String world = waking.remove(player.getUniqueId());
        if (world != null && !turnedOff().contains(world)) {
            go(player, world);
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
        worlds(player).thenAccept(worlds -> {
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

    private CompletableFuture<Boolean> isUp(RegisteredServer server) {
        long now = System.currentTimeMillis();
        return answers.compute(server.getServerInfo().getName(), (name, old) ->
                old != null && now - old.askedAt() < PING_CACHE_MILLIS ? old : new Answer(server.ping()
                        .orTimeout(PING_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                        .handle((ping, error) -> error == null), now)).up();
    }

    private List<String> turnedOff() {
        if (!Files.exists(offFile)) {
            return List.of();
        }
        try (var lines = Files.lines(offFile)) {
            return lines.map(line -> line.split("\t", 2)[0]).toList();
        } catch (IOException | java.io.UncheckedIOException exception) {
            logger.warn("Could not read " + offFile, exception);
            return List.of();
        }
    }

    /* Every world, pinged at once: the lobby last, the rest a-z. The counts are the players this viewer
       sees (vanished staff left out). */
    private CompletableFuture<List<World>> worlds(Player viewer) {
        String lobby = lobby();
        List<RegisteredServer> servers = new ArrayList<>(proxy.getAllServers());
        servers.sort(Comparator
                .comparing((RegisteredServer server) -> server.getServerInfo().getName().equals(lobby))
                .thenComparing(server -> server.getServerInfo().getName()));

        List<String> off = turnedOff();
        List<CompletableFuture<World>> pings = new ArrayList<>();
        for (RegisteredServer server : servers) {
            String name = server.getServerInfo().getName();
            boolean sleeps = sleepers.contains(name) && !off.contains(name);
            pings.add(isUp(server).thenApply(up -> new World(server, name, up, !up && sleeps,
                    vanish.visible(server.getPlayersConnected(), viewer))));
        }
        return CompletableFuture.allOf(pings.toArray(CompletableFuture[]::new))
                .thenApply(done -> pings.stream().map(CompletableFuture::join).toList());
    }

    /* The list in chat, drawn like the tab list: the border, the title, then a world per line. A click
       anywhere on a world's line takes you there (it runs /worlds NAME); where you are and worlds that are
       down can't be clicked. Names are escaped, and the click is added outside the markup, so a world's
       name can never change what the line does. */
    private Component chatList(List<World> worlds, String here) {
        Component list = MINI_MESSAGE.deserialize(BORDER
                + "<newline>   <bold><gradient:#09add3:#9beaff>DS NETWORK</gradient></bold>"
                + " <dark_gray>·</dark_gray> <gray>pick a world</gray><newline>");
        for (World world : worlds) {
            String name = MINI_MESSAGE.escapeTags(label(world.name()));
            String status = MINI_MESSAGE.escapeTags(world.status(here));
            Component line;
            if (world.name().equals(here)) {
                // where you are: green, nothing to click
                line = MINI_MESSAGE.deserialize("   <green>♦ " + name + "</green>  <gray>" + status + "</gray>");
            } else if (!world.canJoin()) {
                // down: dimmed, nothing to click
                line = MINI_MESSAGE.deserialize("   <dark_gray>♦ " + name + "</dark_gray>  <red>" + status + "</red>");
            } else {
                // the rest: the whole line is the link, with a hint on hover
                line = MINI_MESSAGE.deserialize("   <#09add3>➜</#09add3> <white><bold>" + name + "</bold></white>  <gray>"
                                + status + "</gray>")
                        .clickEvent(ClickEvent.runCommand("/worlds " + world.name()))
                        .hoverEvent(HoverEvent.showText(MINI_MESSAGE.deserialize("<#09add3>Click to play on " + name)));
            }
            list = list.appendNewline().append(line);
        }
        return list.appendNewline().appendNewline()
                .append(MINI_MESSAGE.deserialize("   <dark_gray>click a world, or type</dark_gray> <gray>/worlds</gray>"
                        + " <dark_gray>any time</dark_gray><newline>" + BORDER));
    }

    /* The lobby's server name: the first world in velocity.toml's "try" list. */
    String lobby() {
        return lobbyOf(proxy);
    }

    /* the same for the rest of the plugin (Vanish, InvSee), which have no picker at hand */
    static String lobbyOf(ProxyServer proxy) {
        List<String> order = proxy.getConfiguration().getAttemptConnectionOrder();
        return order.isEmpty() ? "limbo" : order.get(0);
    }

    /* The world a player is in right now ("" while they switch); Vanish and InvSee ask too. */
    static String here(Player player) {
        return player.getCurrentServer().map(connection -> connection.getServerInfo().getName()).orElse("");
    }

    /* What a world is called to players, as in the tab list: "Lobby" for the lobby, whatever its server
       is named, and the rest capitalised, anything after a dash in brackets ("survival-old" is
       "Survival (old)"). */
    String label(String name) {
        if (name.equals(lobby())) {
            return "Lobby";
        }
        String[] parts = name.split("-", 2);
        String first = parts[0].isEmpty() ? name : Character.toUpperCase(parts[0].charAt(0)) + parts[0].substring(1);
        return parts.length == 1 ? first : first + " (" + parts[1].replace('-', ' ') + ")";
    }

    /* The block on a world's button in the Bedrock menu. */
    String icon(String name) {
        return name.equals(lobby()) ? LOBBY_ICON : ICONS.getOrDefault(name, OTHER_ICON);
    }
}
