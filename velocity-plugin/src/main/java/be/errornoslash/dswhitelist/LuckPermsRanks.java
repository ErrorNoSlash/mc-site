package be.errornoslash.dswhitelist;

import java.util.UUID;
import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.model.group.Group;
import net.luckperms.api.model.user.User;

/*
 * A player's rank from LuckPerms on the proxy: the primary group's name and weight.
 *
 * Every LuckPerms class is used here and nowhere else, so this class is only loaded when
 * LuckPerms is: without it, the server list hover just shows plain names.
 */
final class LuckPermsRanks {

    private LuckPermsRanks() {
    }

    record Rank(String group, int weight) {
    }

    /* the player's rank, or "default" with weight 0 when LuckPerms doesn't know them (yet) */
    static Rank of(UUID uuid) {
        LuckPerms luckPerms = LuckPermsProvider.get();
        User user = luckPerms.getUserManager().getUser(uuid);
        if (user == null) {
            return new Rank("default", 0);
        }
        String name = user.getPrimaryGroup();
        Group group = luckPerms.getGroupManager().getGroup(name);
        int weight = group == null ? 0 : group.getWeight().orElse(0);
        return new Rank(name, weight);
    }
}
