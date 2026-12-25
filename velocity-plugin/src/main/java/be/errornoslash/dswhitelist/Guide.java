package be.errornoslash.dswhitelist;

import com.velocitypowered.api.command.CommandManager;
import com.velocitypowered.api.command.SimpleCommand;
import com.velocitypowered.api.proxy.ProxyServer;
import java.util.List;
import java.util.Locale;
import net.kyori.adventure.text.minimessage.MiniMessage;

/*
 * /guide (or /cheatsheet): the server's cheatsheet in chat, on every world and in the lobby.
 *
 * /guide lists the topics (Java players can click one), /guide TOPIC shows it. The staff topics only
 * exist for who may use what they describe (the same permissions server/ranks.fish hands out).
 */
final class Guide {

    private static final MiniMessage MINI_MESSAGE = MiniMessage.miniMessage();

    /* One topic: its name, its line in the list, who sees it (null: everyone) and what it says.
       in the lines, "command | what it does" is drawn as a command row, the rest as plain text */
    private record Topic(String name, String about, String permission, List<String> lines) {
    }

    private static final List<Topic> TOPICS = List.of(
            new Topic("travel", "worlds, teleports and friends", null, List.of(
                    "/worlds | pick a world",
                    "/map | open the web map of survival",
                    "/lobby | back to the lobby",
                    "/spawn | go to spawn",
                    "/rtp | random spot, once a minute",
                    "/back | where you were, also after dying",
                    "/tpa NAME | ask to go to someone",
                    "/tpahere NAME | ask someone to come",
                    "/tpaccept or /tpdeny | answer a request",
                    "/msg NAME text | private message")),
            new Topic("homes", "save spots and go back", null, List.of(
                    "/home set base | save this spot as base",
                    "/home tp base | go there",
                    "/home delete base | remove it",
                    "Members get 2 homes, Regulars (20 hours played) get 3.")),
            new Topic("claims", "protect your builds", null, List.of(
                    "/oclaims claim | claim this chunk",
                    "/oclaims unclaim | give it up",
                    "/oparties create | start a party",
                    "/opm text | message your party",
                    "/opac | your protection settings")),
            new Topic("mods", "trees, veins and graves", null, List.of(
                    "Trees: hold an axe, crouch and break one log.",
                    "Veins: mine an ore with a pickaxe, the connected ores follow.",
                    "Graves: your items wait in a grave when you die. Don't leave them long.",
                    "/graves | where your graves are")),
            new Topic("shops", "sell and buy items", null, List.of(
                    "Craft a Trade Shop: 4 planks, 1 wool, 1 iron ingot.",
                    "Place it on or beside a chest, then pick the item and price.",
                    "Put your stock in the chest.",
                    "To buy, click a shop and take the item.")),
            new Topic("voice", "voice chat and music (Java)", null, List.of(
                    "Install the Simple Voice Chat mod to talk, V opens its menu.",
                    "/audioplayer filebin | upload an mp3 or wav (the link is public)",
                    "/audioplayer apply ID | put it on the disc or horn you hold")),
            new Topic("mod", "staff: mod tools", "vanish.command.vanish", List.of(
                    "/vanish | hide or reappear, on every world",
                    "/invsee NAME | see an inventory",
                    "/endersee NAME | see an ender chest",
                    "/top | highest block above you",
                    "/enderchest | your ender chest anywhere",
                    "/workbench | crafting table anywhere",
                    "/nickname set NAME | chat nickname",
                    "/server NAME | jump to a world",
                    "Mods get 5 homes and can visit other players' homes.")),
            new Topic("admin", "staff: admin tools", "vanish.command.vanish.other", List.of(
                    "/vanish on NAME or off NAME | hide or show someone",
                    "/vanish reload | reload Vanish",
                    "/velocitab reload | reload the tab list",
                    "/warp set NAME | make a warp here",
                    "/warp delete NAME | remove a warp",
                    "/spawn set | move spawn here",
                    "Admins get 10 homes and can take items with /invsee.")),
            // only "everything" (the owner's *) has this one
            new Topic("owner", "staff: ranks and whitelist", "dswhitelist.guide.owner", List.of(
                    "/lp user NAME info | someone's rank",
                    "/lp user NAME parent set mod | default, regular, mod, admin or owner",
                    "Join requests arrive on your phone: approve or deny.",
                    "The admin page (home or Tailscale) blocks players and switches the whitelist.")));

    private final ProxyServer proxy;
    private final Object plugin;

    Guide(ProxyServer proxy, Object plugin) {
        this.proxy = proxy;
        this.plugin = plugin;
    }

    void register() {
        CommandManager commands = proxy.getCommandManager();
        commands.register(commands.metaBuilder("guide").aliases("cheatsheet").plugin(plugin).build(), new SimpleCommand() {
            @Override
            public void execute(Invocation invocation) {
                String asked = invocation.arguments().length == 0 ? "" : invocation.arguments()[0].toLowerCase(Locale.ROOT);
                Topic topic = visible(invocation).stream().filter(one -> one.name().equals(asked)).findFirst().orElse(null);
                invocation.source().sendMessage(MINI_MESSAGE.deserialize(topic == null ? list(visible(invocation)) : page(topic)));
            }

            @Override
            public List<String> suggest(Invocation invocation) {
                String typed = invocation.arguments().length == 0 ? "" : invocation.arguments()[0].toLowerCase(Locale.ROOT);
                return visible(invocation).stream().map(Topic::name).filter(name -> name.startsWith(typed)).toList();
            }
        });
    }

    private static List<Topic> visible(SimpleCommand.Invocation invocation) {
        return TOPICS.stream()
                .filter(topic -> topic.permission() == null || invocation.source().hasPermission(topic.permission()))
                .toList();
    }

    private static String list(List<Topic> topics) {
        StringBuilder text = new StringBuilder("<newline>   <bold><gradient:#09add3:#9beaff>DS NETWORK</gradient></bold>"
                + " <dark_gray>·</dark_gray> <gray>guide</gray><newline>");
        for (Topic topic : topics) {
            text.append("<newline><click:run_command:'/guide ").append(topic.name()).append("'>   <#09add3>➜</#09add3> <white>")
                    .append(topic.name()).append("</white>  <gray>").append(topic.about()).append("</gray></click>");
        }
        return text.append("<newline><newline>   <dark_gray>click one, or type</dark_gray> <gray>/guide homes</gray><newline>").toString();
    }

    private static String page(Topic topic) {
        StringBuilder text = new StringBuilder("<newline>   <bold><#09add3>" + topic.name().toUpperCase(Locale.ROOT)
                + "</#09add3></bold>  <gray>" + topic.about() + "</gray><newline>");
        for (String line : topic.lines()) {
            int split = line.indexOf(" | ");
            text.append("<newline>   ");
            if (split < 0) {
                text.append("<gray>").append(line).append("</gray>");
            } else {
                text.append("<white>").append(line, 0, split).append("</white>  <gray>").append(line.substring(split + 3)).append("</gray>");
            }
        }
        return text.append("<newline><newline><click:run_command:'/guide'>   <dark_gray>back to the list: /guide</dark_gray></click><newline>").toString();
    }
}
