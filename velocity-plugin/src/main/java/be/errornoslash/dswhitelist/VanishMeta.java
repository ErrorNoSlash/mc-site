package be.errornoslash.dswhitelist;

import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.model.user.User;
import net.luckperms.api.node.NodeType;
import net.luckperms.api.node.types.MetaNode;

/*
 * Where a player's vanish state is kept: the LuckPerms meta "vanish_on_join", in the database the proxy
 * and every world share. The Vanish mod reads the same meta when someone joins a world ("true" joins them
 * hidden, "false" visible), so saving it here is what carries /vanish from world to world.
 *
 * Every LuckPerms class is used here and in LuckPermsRanks only, so they're only loaded when LuckPerms is.
 */
final class VanishMeta {

    private static final String KEY = "vanish_on_join";

    private VanishMeta() {
    }

    /* Whether the player is saved as vanished; they're loaded by LuckPerms by the time they've logged in. */
    static boolean load(UUID uuid) {
        User user = LuckPermsProvider.get().getUserManager().getUser(uuid);
        return user != null && Boolean.parseBoolean(user.getCachedData().getMetaData().getMetaValue(KEY));
    }

    /* Saves the state with no server or world attached, so it counts everywhere, replacing any old value,
       and tells the other servers at once (rather than when they next look). */
    static CompletableFuture<Void> save(UUID uuid, boolean vanished) {
        LuckPerms luckPerms = LuckPermsProvider.get();
        return luckPerms.getUserManager().modifyUser(uuid, user -> {
            user.data().clear(NodeType.META.predicate(node -> node.getMetaKey().equals(KEY)));
            user.data().add(MetaNode.builder(KEY, Boolean.toString(vanished)).build());
        }).thenRun(() -> {
            User user = luckPerms.getUserManager().getUser(uuid);
            if (user != null) {
                luckPerms.getMessagingService().ifPresent(messaging -> messaging.pushUserUpdate(user));
            }
        });
    }
}
