package be.errornoslash.dswhitelist;

import com.velocitypowered.api.proxy.Player;
import com.velocitypowered.api.proxy.ProxyServer;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.util.regex.Pattern;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.TextReplacementConfig;
import org.slf4j.Logger;

/*
 * Vanish in the tab list. Velocitab draws one tab list for the whole network, so a player the Vanish mod
 * hides in their world would still be listed there for everyone else. Velocitab asks a "vanish
 * integration" who may see whom; this answers with Vanish's state, and tells Velocitab when someone
 * vanishes or comes back, so their line goes or returns at once.
 *
 * The header's "N online" is Velocitab's count of everyone on the proxy, so for players who can't see
 * every vanished player it's lowered by the ones they can't see. That count is the first part of the
 * header that is only a number (server/config/velocitab/tab_groups.yml: <white>%players_online%</white>,
 * and nothing before it has digits), which is what gets swapped.
 *
 * Velocitab is reached by name, through reflection, rather than built against: the proxy runs a
 * development build of it, and this way the plugin needs no Velocitab of a matching version to compile,
 * and still loads (without this) when Velocitab is gone or changed.
 */
final class VelocitabVanish {

    private static final String API = "net.william278.velocitab.api.VelocitabAPI";
    private static final String INTEGRATION = "net.william278.velocitab.vanish.VanishIntegration";
    private static final String HEADER_EVENT = "net.william278.velocitab.api.TabHeaderFooterEvent";

    private final ProxyServer proxy;
    private final Object plugin;
    private final Vanish vanish;
    private final Logger logger;
    private Object api;
    private Method vanishPlayer;
    private Method unVanishPlayer;
    // the header event's methods, looked up on its first use
    private Method eventPlayer;
    private Method tabPlayerPlayer;
    private Method getHeader;
    private Method setHeader;
    private boolean warned;

    VelocitabVanish(ProxyServer proxy, Object plugin, Vanish vanish, Logger logger) {
        this.proxy = proxy;
        this.plugin = plugin;
        this.vanish = vanish;
        this.logger = logger;
    }

    /* Hands Velocitab the integration and listens to its header event. Velocitab sets up its API while the
       proxy starts, so a hook that comes too early fails: the last try says so in the log. */
    @SuppressWarnings({"unchecked", "rawtypes"})
    boolean hook(boolean lastTry) {
        try {
            Class<?> apiClass = Class.forName(API);
            Class<?> integration = Class.forName(INTEGRATION);
            api = apiClass.getMethod("getInstance").invoke(null);
            vanishPlayer = apiClass.getMethod("vanishPlayer", Player.class);
            unVanishPlayer = apiClass.getMethod("unVanishPlayer", Player.class);
            InvocationHandler answers = (self, method, arguments) -> switch (method.getName()) {
                case "canSee" -> canSee((String) arguments[0], (String) arguments[1]);
                case "isVanished" -> vanish.player((String) arguments[0]).map(vanish::isVanished).orElse(false);
                case "equals" -> self == arguments[0];
                case "hashCode" -> System.identityHashCode(self);
                case "toString" -> "DS Whitelist vanish";
                default -> method.isDefault() ? InvocationHandler.invokeDefault(self, method, arguments) : null;
            };
            Object bridge = java.lang.reflect.Proxy.newProxyInstance(integration.getClassLoader(), new Class<?>[]{integration}, answers);
            apiClass.getMethod("setVanishIntegration", integration).invoke(api, bridge);
            Class headerEvent = Class.forName(HEADER_EVENT);
            proxy.getEventManager().register(plugin, headerEvent, event -> header(event));
            return true;
        } catch (ReflectiveOperationException | RuntimeException | LinkageError problem) {
            api = null;
            if (lastTry) {
                logger.warn("Vanish: could not hook into Velocitab, vanished players stay in the tab list", problem);
            }
            return false;
        }
    }

    /* Velocitab's question, by name: a viewer or target who already left sees, and is seen, as usual. */
    private boolean canSee(String viewer, String target) {
        return vanish.player(target).map(player -> vanish.canSee(vanish.player(viewer).orElse(null), player)).orElse(true);
    }

    /* Someone vanished (on) or came back: Velocitab takes their line off, or puts it back. */
    void update(Player player, boolean on) {
        if (api == null) {
            return;
        }
        try {
            (on ? vanishPlayer : unVanishPlayer).invoke(api, player);
        } catch (ReflectiveOperationException | RuntimeException problem) {
            warnOnce(problem);
        }
    }

    /* The header for one viewer: the count lowered by the players they don't see. */
    private void header(Object event) {
        try {
            if (eventPlayer == null) {
                eventPlayer = event.getClass().getMethod("getPlayer");
                tabPlayerPlayer = eventPlayer.getReturnType().getMethod("getPlayer");
                getHeader = event.getClass().getMethod("getHeader");
                setHeader = event.getClass().getMethod("setHeader", Component.class);
            }
            Player viewer = (Player) tabPlayerPlayer.invoke(eventPlayer.invoke(event));
            int hidden = vanish.hiddenFrom(viewer);
            if (hidden <= 0) {
                return;
            }
            int total = proxy.getPlayerCount();
            Component header = (Component) getHeader.invoke(event);
            setHeader.invoke(event, header.replaceText(TextReplacementConfig.builder()
                    .match(Pattern.compile("^" + total + "$"))
                    .once()
                    .replacement(Integer.toString(Math.max(0, total - hidden)))
                    .build()));
        } catch (ReflectiveOperationException | RuntimeException problem) {
            warnOnce(problem);
        }
    }

    private synchronized void warnOnce(Throwable problem) {
        if (!warned) {
            logger.warn("Vanish: Velocitab didn't answer as expected, the tab list may still show vanished players", problem);
            warned = true;
        }
    }
}
