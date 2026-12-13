package be.errornoslash.dswhitelist;

import com.velocitypowered.api.command.CommandManager;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import net.kyori.adventure.text.minimessage.MiniMessage;

/*
 * /invsee NAME and /endersee NAME for staff: open someone's inventory or ender chest, also while they're
 * offline. The worlds' InvView mod does the work (/view inv NAME, /view echest NAME); these are the
 * familiar names for it, passed on to the world you're in as if you'd typed that.
 *
 * Only players with InvView's own permissions (invview.command.inv, invview.command.echest) get the
 * commands, so nobody else even sees them. Whether you may take items out is InvView's too
 * (invview.can_modify), and invview.protected keeps a player's inventory closed to everyone.
 */
final class InvSee {

    private static final MiniMessage MINI_MESSAGE = MiniMessage.miniMessage();
    // a Java name, or a Bedrock one (Floodgate's ".Gamertag"): nothing else can reach the world's command line
    private static final Pattern NAME = Pattern.compile("\\.?\\w{1,16}");

    private final ProxyServer proxy;
    private final Object plugin;
    private final Vanish vanish;

    InvSee(ProxyServer proxy, Object plugin, Vanish vanish) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.vanish = vanish;
    }

    void register() {
        command("invsee", "inv", "invview.command.inv", "inventory");
        command("endersee", "echest", "invview.command.echest", "ender chest");
    }

    /* One command: /NAME PLAYER runs /view WHAT PLAYER in your world. */
    private void command(String name, String what, String permission, String label) {
        CommandManager commands = proxy.getCommandManager();
        commands.register(commands.metaBuilder(name).plugin(plugin).build(), new SimpleCommand() {
            @Override
            public void execute(Invocation invocation) {
                if (!(invocation.source() instanceof Player player)) {
                    invocation.source().sendMessage(MINI_MESSAGE.deserialize("Only players can open an " + label + "."));
                    return;
                }
                String[] arguments = invocation.arguments();
                if (arguments.length != 1 || !NAME.matcher(arguments[0]).matches()) {
                    player.sendMessage(MINI_MESSAGE.deserialize("<gray>Use</gray> <white>/" + name + " NAME</white> <gray>to open a player's "
                            + label + " (works while they're offline too).</gray>"));
                    return;
                }
                String world = WorldPicker.here(player);
                if (world.isEmpty() || world.equals(WorldPicker.lobbyOf(proxy))) {
                    // the lobby keeps no inventories
                    player.sendMessage(MINI_MESSAGE.deserialize("<red>Inventories live in the worlds.</red> <gray>Go to one with /worlds first.</gray>"));
                    return;
                }
                player.spoofChatInput("/view " + what + " " + arguments[0]);
            }

            @Override
            public boolean hasPermission(Invocation invocation) {
                return invocation.source().hasPermission(permission);
            }

            /* the players in your world you can see (anyone else, offline too, can be typed out) */
            @Override
            public List<String> suggest(Invocation invocation) {
                List<String> names = new ArrayList<>();
                if (!(invocation.source() instanceof Player player) || invocation.arguments().length > 1) {
                    return names;
                }
                String typed = invocation.arguments().length == 0 ? "" : invocation.arguments()[0].toLowerCase(Locale.ROOT);
                player.getCurrentServer().ifPresent(here -> {
                    for (Player other : here.getServer().getPlayersConnected()) {
                        if (vanish.canSee(player, other) && other.getUsername().toLowerCase(Locale.ROOT).startsWith(typed)) {
                            names.add(other.getUsername());
                        }
                    }
                });
                return names;
            }
        });
    }
}
