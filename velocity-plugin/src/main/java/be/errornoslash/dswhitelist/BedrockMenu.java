package be.errornoslash.dswhitelist;

import com.velocitypowered.api.proxy.Player;
import java.util.List;
import org.geysermc.cumulus.form.SimpleForm;
import org.geysermc.cumulus.util.FormImage;
import org.geysermc.floodgate.api.FloodgateApi;

/*
 * The world picker as a native Bedrock menu: a form Geyser draws on the player's screen, sent through
 * Floodgate. A button per world, its block for an icon, how many play there underneath; tapping one
 * takes you there.
 *
 * Only made when Floodgate is on the proxy (WorldPicker checks), so the plugin still loads without it:
 * this class is the only one that touches Floodgate's classes.
 */
final class BedrockMenu {

    /* A player who joined from Bedrock (through Geyser and Floodgate). */
    boolean isBedrock(Player player) {
        return FloodgateApi.getInstance().isFloodgatePlayer(player.getUniqueId());
    }

    void show(Player player, List<WorldPicker.World> worlds, String here, WorldPicker picker) {
        SimpleForm.Builder form = SimpleForm.builder()
                .title("§lDS NETWORK")
                .content("Pick a world to play in.\n§7Open this again any time with §f/worlds§7.");
        for (WorldPicker.World world : worlds) {
            // the name, and under it where you are, who plays there or that it's down (Bedrock's colour codes)
            String status = world.status(here);
            String colour = world.name().equals(here) ? "§2" : world.canJoin() ? "§8" : "§4";
            form.button("§l" + picker.label(world.name()) + "§r\n" + colour + status,
                    FormImage.Type.PATH, picker.icon(world.name()));
        }
        // the button's number is the world's place in the list; closing the menu does nothing
        form.validResultHandler(response -> picker.go(player, worlds.get(response.clickedButtonId()).name()));
        FloodgateApi.getInstance().sendForm(player.getUniqueId(), form);
    }
}
