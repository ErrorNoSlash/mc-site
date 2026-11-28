# ranks: makes the network's ranks in LuckPerms (Owner, Admin, Mod, Member) and gives one to a player.
# run it on the server:
#
#   fish ~/Docker/stacks/minecraft/mc-site/server/ranks.fish                  # make / repair the ranks
#   fish ~/Docker/stacks/minecraft/mc-site/server/ranks.fish NAME RANK        # ...and give NAME a rank
#
# RANK is owner, admin, mod or member. the player must have joined once since LuckPerms was added.
# safe to run again: what already exists is left as it is (LuckPerms says "already ..." and moves on).
# the ranks live in the shared database, so this counts on every world and on the proxy at once.
#
# what each rank may do (each one also has everything of the rank below it):
#   member  /tpa /tpahere /tpaccept /tpdeny, /home (3 homes), /warp, /back, /spawn, /rtp, /afk, /bed, /rules
#   mod     5 homes, /top, /enderchest, /workbench, /nickname (with colours), other players' homes
#   admin   10 homes, every Essential Commands command, /velocitab reload
#   owner   everything (on the proxy too: /lpv, /server, ...). being op on a world still comes from /op
# how the ranks look (tab list, chat, above heads) is in docker-compose.yml, not here.

function say
    set_color brcyan; echo -n "ranks "; set_color normal; echo $argv
end

# any running world will do: they all share the ranks
set -l world
for name in MC-survival MC-anarchy MC-survival-old
    if docker ps --format '{{.Names}}' | string match -q -- $name
        set world $name
        break
    end
end
if test -z "$world"
    say "no world is running: start them with mc-up first"
    exit 1
end

set -l player $argv[1]
set -l rank (string lower -- "$argv[2]")
if test -n "$player"
    switch $rank
        case owner admin mod
        case member
            set rank default
        case '*'
            say "which rank? use: ranks.fish $player owner|admin|mod|member"
            exit 1
    end
end

function lp --inherit-variable world
    docker exec $world rcon-cli lp $argv
end

say "making the ranks (via $world)"

# the groups, from low to high. "default" is the one everybody starts in: that's Member
lp creategroup mod
lp creategroup admin
lp creategroup owner

# weight = order: the tab list sorts on it, and a player's rank is their highest one
lp group default setweight 10
lp group mod setweight 60
lp group admin setweight 80
lp group owner setweight 100

lp group default setdisplayname Member
lp group mod setdisplayname Mod
lp group admin setdisplayname Admin
lp group owner setdisplayname Owner

# each rank gets everything of the one below it
lp group mod parent add default
lp group admin parent add mod
lp group owner parent add admin

# member: the everyday commands (Essential Commands)
for node in tpa tpahere tpaccept tpdeny home.set home.tp home.delete warp.tp back spawn.tp randomteleport afk bed rules
    lp group default permission set essentialcommands.$node true
end

# mod: a few more homes and handy tools, and looking at other players' homes
for node in home.limit.5 top enderchest workbench nickname.self nickname.style.color nickname.reveal home_tp_others
    lp group mod permission set essentialcommands.$node true
end

# admin: all of Essential Commands, and reloading the tab list
lp group admin permission set essentialcommands.home.limit.10 true
lp group admin permission set 'essentialcommands.*' true
lp group admin permission set 'velocitab.command.*' true

# owner: everything
lp group owner permission set '*' true

# anarchy without homes and teleports? uncomment these (server= limits them to that world):
# lp group default permission set essentialcommands.home.tp false server=anarchy
# lp group default permission set essentialcommands.tpa false server=anarchy
# lp group default permission set essentialcommands.tpahere false server=anarchy

if test -n "$player"
    say "giving $player the rank $argv[2]"
    lp user $player parent set $rank
    lp user $player info
end

say "done. the tab list and chat pick it up within a few seconds (rejoin if a name looks stale)"
