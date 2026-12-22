# mc-playtime: gives the Regular rank to everyone who has played long enough. a timer runs it every hour.
#
#   fish playtime.fish            promote whoever has the hours
#   fish playtime.fish --check    only show everyone's hours, change nothing
#
# the hours come from the worlds' own statistics, added up over every world. the rank is added next to
# the one a player has, so staff keep their badge. running it again changes nothing.

set -l hours (set -q MC_REGULAR_HOURS; and echo $MC_REGULAR_HOURS; or echo 20)
set -l data (set -q MC_DATA; and echo $MC_DATA; or echo /data/minecraft)

# one stats file per player per world
set -l files (find $data/{survival,survival-old,anarchy}/world -path '*/stats/*.json' 2>/dev/null)
test (count $files) -gt 0; or begin; echo "no player statistics under $data"; exit 0; end

# uuid and hours per player, most first (play_time is in ticks: 72000 to the hour)
set -l totals (jq -rn '[inputs
        | {id: (input_filename | split("/") | last | rtrimstr(".json")),
           ticks: (.stats["minecraft:custom"]["minecraft:play_time"] // 0)}]
    | group_by(.id) | map({id: .[0].id, hours: ((map(.ticks) | add) / 72000 | floor)})
    | sort_by(-.hours)[] | "\(.id) \(.hours)"' $files)

if test "$argv[1]" = --check
    set -l names $data/{survival,survival-old,anarchy}/usercache.json
    for line in $totals
        set -l part (string split ' ' -- $line)
        set -l name (test (count $names) -gt 0; and jq -r --arg id $part[1] '.[] | select(.uuid == $id) | .name' $names 2>/dev/null | head -n 1)
        printf '  %-20s %s hours\n' (test -n "$name"; and echo $name; or echo $part[1]) $part[2]
    end
    exit 0
end

# any running world will do: they all share the ranks
set -l world
for name in MC-survival MC-anarchy MC-survival-old
    if docker ps --format '{{.Names}}' | string match -q -- $name
        set world $name
        break
    end
end
test -n "$world"; or exit 0

for line in $totals
    set -l part (string split ' ' -- $line)
    test $part[2] -ge $hours; or continue
    docker exec $world rcon-cli lp user $part[1] parent add regular >/dev/null
end
