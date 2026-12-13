package be.errornoslash.dswhitelist;

import com.velocitypowered.api.event.Subscribe;
import com.velocitypowered.api.event.command.CommandExecuteEvent;
import com.velocitypowered.api.event.command.CommandExecuteEvent.CommandResult;
import com.velocitypowered.api.event.connection.DisconnectEvent;
import com.velocitypowered.api.event.connection.PostLoginEvent;
import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import java.util.Collection;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.slf4j.Logger;

/*
 * Vanish across the whole network. The Vanish mod (DrexHD's, on every world) hides a player inside the
 * world they're in; this hides them everywhere the proxy shows players: the tab list (Velocitab lists every
 * world, see VelocitabVanish), the tab header's "N online", the server list's count and hover (OnlineList)
 * and the world picker's counts.
 *
 * /vanish, /vanish on and /vanish off are caught here before they reach the world. The proxy flips its own
 * state, saves it in LuckPerms as the meta "vanish_on_join" (the Vanish mod reads it whenever someone joins
 * a world: true joins them hidden, without a join message, false joins them visible), and passes the
 * command on as an explicit "vanish on" or "vanish off", so the world they're in agrees. In the lobby, which
 * has no Vanish mod, the proxy answers by itself. The state lives in LuckPerms' database, so it outlasts a
 * relog or a restart, and every world and the proxy read the same one.
 *
 * "/vanish on NAME" and "/vanish off NAME" (vanish.command.vanish.other) work the same for a player in your
 * world or in the lobby. Everything else ("/vanish reload", selectors) goes to the world untouched.
 *
 * Who still sees a vanished player: themselves, and anyone with vanish.feature.view, the permission the mod
 * itself uses for that.
 */
final class Vanish {

    // the Vanish mod's permissions, checked here too so the proxy and the worlds agree on who may
    static final String VIEW = "vanish.feature.view";
    private static final String USE = "vanish.command.vanish";
    private static final String OTHERS = "vanish.command.vanish.other";

    private static final MiniMessage MINI_MESSAGE = MiniMessage.miniMessage();

    private final ProxyServer proxy;
    private final Object plugin;
    private final Logger logger;
    private final Set<UUID> vanished = ConcurrentHashMap.newKeySet();
    // the tab list hook, only with Velocitab on the proxy
    private VelocitabVanish tab;

    Vanish(ProxyServer proxy, Object plugin, Logger logger) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.logger = logger;
    }

    /* Called once every plugin is loaded. Without LuckPerms there's nowhere to keep the state, so /vanish is
       left to the worlds (it then hides only inside the world). */
    void register() {
        if (!proxy.getPluginManager().isLoaded("luckperms")) {
            logger.warn("Vanish: LuckPerms isn't on the proxy, so /vanish only hides players inside their world");
            return;
        }
        proxy.getEventManager().register(plugin, this);
        if (proxy.getPluginManager().isLoaded("velocitab")) {
            tab = new VelocitabVanish(proxy, plugin, this, logger);
            if (!tab.hook(false)) {
                // Velocitab not set up yet: once more when the proxy has finished starting
                proxy.getScheduler().buildTask(plugin, () -> tab.hook(true)).delay(1, TimeUnit.SECONDS).schedule();
            }
        }
        logger.info("Vanish: /vanish hides staff on the whole network" + (tab == null ? " (no Velocitab, so not in the tab list)" : ""));
    }

    boolean isVanished(Player player) {
        return vanished.contains(player.getUniqueId());
    }

    /* Whether viewer sees target anywhere the proxy lists players; a null viewer (the server list, which
       is asked before anyone logs in) sees nobody who is vanished. */
    boolean canSee(Player viewer, Player target) {
        return !isVanished(target) || viewer != null && (viewer.equals(target) || viewer.hasPermission(VIEW));
    }

    /* How many of these players the viewer sees. */
    int visible(Collection<Player> players, Player viewer) {
        int count = 0;
        for (Player player : players) {
            if (canSee(viewer, player)) {
                count++;
            }
        }
        return count;
    }

    /* Joining the proxy: vanished if they left vanished (Velocitab asks right after, when it lists them). */
    @Subscribe
    public void onPostLogin(PostLoginEvent event) {
        Player player = event.getPlayer();
        try {
            if (VanishMeta.load(player.getUniqueId())) {
                vanished.add(player.getUniqueId());
                logger.info(player.getUsername() + " joined vanished");
            }
        } catch (RuntimeException | LinkageError problem) {
            logger.warn("Could not read " + player.getUsername() + "'s vanish state from LuckPerms", problem);
        }
    }

    @Subscribe
    public void onDisconnect(DisconnectEvent event) {
        vanished.remove(event.getPlayer().getUniqueId());
    }

    /* /vanish, typed by a player: see the top. Signed commands can't be changed on the way, so those (which
       /vanish never is: it has no chat text in it) go on as they are. */
    @Subscribe
    public void onCommand(CommandExecuteEvent event) {
        CommandExecuteEvent.InvocationInfo info = event.getInvocationInfo();
        if (!(event.getCommandSource() instanceof Player sender) || !event.getResult().isAllowed()
                || info == null || info.source() != CommandExecuteEvent.Source.PLAYER
                || info.signedState() == CommandExecuteEvent.SignedState.SIGNED_WITH_ARGS) {
            return;
        }
        String[] words = event.getCommand().strip().split("\\s+");
        if (!words[0].equalsIgnoreCase("vanish") || words.length > 3 || !sender.hasPermission(USE)) {
            return;
        }
        String mode = words.length > 1 ? words[1].toLowerCase(Locale.ROOT) : "";
        if (words.length > 1 && !mode.equals("on") && !mode.equals("off")) {
            // /vanish reload and the like: the world's business
            return;
        }

        // whose: your own, or one online player by name (a selector or an unknown name goes to the world)
        Player target = sender;
        if (words.length == 3) {
            Optional<Player> named = proxy.getPlayer(words[2]);
            if (named.isEmpty() || !sender.hasPermission(OTHERS)) {
                return;
            }
            target = named.get();
        }
        boolean on = words.length == 1 ? !isVanished(target) : mode.equals("on");
        String world = WorldPicker.here(target);
        boolean inLobby = world.equals(WorldPicker.lobbyOf(proxy));

        if (target != sender && !inLobby && !world.equals(WorldPicker.here(sender))) {
            // their world would never hear of it from here: hiding them only on the proxy would leave them
            // visible where they play
            event.setResult(CommandResult.denied());
            sender.sendMessage(MINI_MESSAGE.deserialize("<red>" + MINI_MESSAGE.escapeTags(target.getUsername())
                    + " is in another world.</red> <gray>Go there first, or they can run /vanish themselves.</gray>"));
            return;
        }

        set(target, on);
        if (inLobby) {
            // the lobby has no Vanish mod: the proxy answers
            event.setResult(CommandResult.denied());
            String whom = target == sender ? "You're" : MINI_MESSAGE.escapeTags(target.getUsername()) + " is";
            sender.sendMessage(MINI_MESSAGE.deserialize(on
                    ? "<#09add3>" + whom + " vanished</#09add3> <gray>on the whole network, in every world too.</gray>"
                    : "<#09add3>" + whom + " visible again</#09add3> <gray>on the whole network.</gray>"));
        } else {
            // the world does its part (its own message, the fake leave or join line), told plainly on or off
            event.setResult(CommandResult.forwardToServer("vanish " + (on ? "on" : "off")
                    + (target == sender ? "" : " " + target.getUsername())));
        }
    }

    /* Hides or shows a player on the proxy, and saves it for the worlds (always, which also repairs a
       state saved wrong). */
    private void set(Player target, boolean on) {
        boolean changed = on ? vanished.add(target.getUniqueId()) : vanished.remove(target.getUniqueId());
        if (changed && tab != null) {
            tab.update(target, on);
        }
        try {
            VanishMeta.save(target.getUniqueId(), on).exceptionally(problem -> {
                logger.warn("Could not save " + target.getUsername() + "'s vanish state in LuckPerms", problem);
                return null;
            });
        } catch (RuntimeException | LinkageError problem) {
            logger.warn("Could not save " + target.getUsername() + "'s vanish state in LuckPerms", problem);
        }
        logger.info(target.getUsername() + (on ? " vanished" : " is visible again"));
    }

    /* For the tab list hook: a player by name, when online. */
    Optional<Player> player(String name) {
        return proxy.getPlayer(name);
    }

    /* For the tab list hook's header: how many online players this viewer doesn't see. */
    int hiddenFrom(Player viewer) {
        return proxy.getPlayerCount() - visible(proxy.getAllPlayers(), viewer);
    }
}
