# mc-update: brings the Minecraft stack's mods and plugins up to date, one version at a time, safely.
#
#   mc-update                       what's newer, whether it's safe to take; asks before changing anything
#   mc-update --check               only look, change nothing
#   mc-update --yes                 don't ask
#   mc-update --skip velocitab,geyser   leave these where they are (by name, as in the list)
#
# what it looks at, all pinned in the stack's docker-compose.yml:
#   the worlds' mods and the proxy's plugins (MODRINTH_PROJECTS), Geyser and Floodgate (PLUGINS),
#   Velocity itself (VELOCITY_VERSION, VELOCITY_BUILD_ID) and the Fabric loader (FABRIC_LOADER_VERSION).
# and the jars put in a world's mods folder by hand (VeinMiner, Fabric API): found by their checksum on
#   Modrinth, swapped for the newer jar (the old one waits in the world's mods.before-update folder), and the
#   world restarted. a jar that isn't on Modrinth is listed, but can't be checked.
#   the images themselves are Dependabot's (it opens a pull request for those).
#
# what counts as a conflict, so it isn't taken:
#   - a mod that doesn't list the worlds' Minecraft version (VERSION) on Modrinth
#   - a version that needs a mod or plugin that isn't installed, or that says it can't run next to one that is
#   - a ViaVersion without the same ViaBackwards version (they only work as a pair)
#   - a less stable version than the one pinned: a release only moves to a newer release, a beta to a beta
#     or a release
#   - a Velocity build that isn't stable, or a new major Velocity (its plugins need updates first)
#   - the same mod twice, or Fabric API in the list (every world has it already: a second copy stops it)
# and then the real test: after the change the stack starts, and every world and the proxy that changed
# has to come up without errors (the proxy with the whitelist loaded). if one doesn't, the old versions
# go back and the stack starts again as it was.
#
# before changing a world's mods, the worlds that run are backed up (mc-backup). the compose file's old
# version stays next to it as docker-compose.yml.before-update, an old jar in its world's mods.before-update. the mc-site repo's copy of the compose
# file isn't touched here: at the end it prints the one command that makes the same change there.

set -l stack (set -q MC_STACK; and echo $MC_STACK; or echo $HOME/Docker/stacks/minecraft)
set -g compose $stack/docker-compose.yml
set -g stack_dir $stack
set -g secrets (set -q MC_SECRETS; and echo $MC_SECRETS; or echo $HOME/nixos-config/secrets.yaml)
set -g here (status dirname)
# the download services ask who's asking (PaperMC requires it)
set -g agent "mc-update (github.com/ErrorNoSlash/mc-site)"

# jq and curl come from nixpkgs when the system doesn't have them
if not command -q jq; or not command -q curl
    exec nix shell nixpkgs#jq nixpkgs#curl -c fish (status filename) $argv
end

argparse c/check y/yes 's/skip=+' h/help -- $argv; or exit 1
if set -q _flag_help
    sed -n '1,/^$/p' (status filename) | string replace -r '^# ?' ''
    exit 0
end
set -g skip (string split , -- $_flag_skip)

function say
    set_color brcyan; echo -n "mc-update "; set_color normal; echo $argv
end

function fail
    set_color red; echo -n "mc-update "; set_color normal; echo $argv >&2
end

# one line of the list: name, what changes, and what that means
function row --argument-names state name change note
    switch $state
        case ok
            set_color green; echo -n "  ✓ "
        case conflict
            set_color red; echo -n "  ✗ "
        case hold
            set_color yellow; echo -n "  ! "
        case skipped
            set_color brblack; echo -n "  - "
        case '*'
            set_color brblack; echo -n "  = "
    end
    set_color normal
    printf '%-20s %s' $name $change
    test -n "$note"; and begin; set_color brblack; echo -n "  $note"; set_color normal; end
    echo
end

# a download service's answer (MC_UPDATE_FIXTURES: saved answers instead, for testing the script)
function fetch --argument-names url
    if set -q MC_UPDATE_FIXTURES
        cat $MC_UPDATE_FIXTURES/(string replace -ra '[^A-Za-z0-9]' _ -- $url) 2>/dev/null
        return
    end
    curl -fsSL --globoff --max-time 30 -A $agent $url
end

# the same, sending a JSON file (Modrinth's lookups by checksum)
function post --argument-names url body
    if set -q MC_UPDATE_FIXTURES
        cat $MC_UPDATE_FIXTURES/(string replace -ra '[^A-Za-z0-9]' _ -- $url) 2>/dev/null
        return
    end
    curl -fsSL --max-time 30 -A $agent -H 'Content-Type: application/json' --data @$body $url
end

# a file from a download service, saved
function download --argument-names url dest
    if set -q MC_UPDATE_FIXTURES
        cat $MC_UPDATE_FIXTURES/(string replace -ra '[^A-Za-z0-9]' _ -- $url) >$dest 2>/dev/null
        return
    end
    curl -fsSL --max-time 300 -A $agent -o $dest $url
end

# a Modrinth project's name, by its id (for the messages)
function project_name --argument-names id
    set -l name (fetch "https://api.modrinth.com/v2/project/$id" | jq -r '.slug // empty' 2>/dev/null)
    test -n "$name"; and echo $name; or echo $id
end

# the versions of a Modrinth project newer than the one in use, newest first: not less stable than it
# (release 3, beta 2, alpha 1) and, for the worlds, made for all of their Minecraft versions
function newer_versions --argument-names all pin need
    jq -c --slurpfile p $pin --argjson need $need '
        def rank: {"release":3,"beta":2,"alpha":1}[.] // 0;
        ($p[0]) as $pin
        | map(select(.date_published > $pin.date_published
                     and (.version_type | rank) >= ($pin.version_type | rank)
                     and (($need - .game_versions) | length == 0)))
        | sort_by(.date_published) | reverse' $all
end

# what's wrong with taking a version (its file, then what's installed): what it needs that isn't there,
# and what it says it can't run next to
function problems_of
    set -l file $argv[1]
    set -l installed $argv[2..-1]
    for dep in (jq -r '.dependencies[]? | select(.dependency_type == "required") | .project_id // empty' $file)
        contains -- $dep $installed; or echo "needs "(project_name $dep)", which isn't installed"
    end
    for dep in (jq -r '.dependencies[]? | select(.dependency_type == "incompatible") | .project_id // empty' $file)
        contains -- $dep $installed; and echo "can't run next to "(project_name $dep)
    end
end

# true when version a is newer than b (1.10 after 1.9, 4.3.2-SNAPSHOT after 4.3.1)
function newer --argument-names a b
    test "$a" != "$b"; and test (printf '%s\n' $a $b | sort -V | tail -n 1) = "$a"
end

test -f $compose; or begin; fail "no compose file at $compose (set MC_STACK if the stack lives elsewhere)"; exit 1; end
set -g lines (cat $compose)
set -g tmp (mktemp -d)

# ─── what the compose file pins ────────────────────────────────────────────────────────────────
# every update is a row (u_*), and the exact text it changes in the compose file (rep_*: the old text,
# the new text, and the row it belongs to). comments that name a version change along with it.
set -g u_name; set -g u_change; set -g u_state; set -g u_note; set -g u_scope
set -g rep_old; set -g rep_new; set -g rep_row

function add_row --argument-names name change state note scope
    contains -- (string split -f1 ' ' -- $name) $skip; and set state skipped; and set note "skipped (--skip)"
    set -a u_name $name; set -a u_change $change; set -a u_state $state; set -a u_note "$note"; set -a u_scope $scope
end

function add_rep --argument-names old new
    test "$old" = "$new"; and return
    set -a rep_old $old; set -a rep_new $new; set -a rep_row (count $u_name)
end

# the worlds' Minecraft version(s): every mod has to support all of them
set -g mc_versions (string match -rg '^\s+VERSION: "([^"]+)"' -- $lines | sort -u)

# sections: the x-... blocks and the services; one with TYPE "VELOCITY" is the proxy, the rest are worlds
# line numbers of the lines that match a pattern
function lines_matching --argument-names pattern
    for i in (seq (count $lines))
        string match -qr -- $pattern $lines[$i]; and echo $i
    end
end

set -l headers (lines_matching '^(x-[a-z0-9-]+|  [a-z0-9-]+):')
set -a headers (math (count $lines) + 1)

# the Modrinth lists: slug:pin per line under MODRINTH_PROJECTS
set -g mr_slug; set -g mr_pin; set -g mr_loader
for start in (lines_matching '^\s+MODRINTH_PROJECTS: \|\s*$')
    set -l loader fabric
    for h in (seq (math (count $headers) - 1))
        if test $headers[$h] -le $start; and test $headers[(math $h + 1)] -gt $start
            set -l section $lines[$headers[$h]..(math $headers[(math $h + 1)] - 1)]
            string match -q -r '^\s+TYPE: "VELOCITY"' -- $section; and set loader velocity
        end
    end
    # the entries: the lines under it, indented further than MODRINTH_PROJECTS itself
    set -l indent (string length -- (string match -r '^\s*' -- $lines[$start]))
    set -l i (math $start + 1)
    while test $i -le (count $lines)
        set -l entry (string match -rg '^\s{'(math $indent + 1)',}([a-z0-9._-]+)(?::(\S+))?\s*$' -- $lines[$i])
        test -n "$entry[1]"; or break
        set -a mr_slug $entry[1]; set -a mr_pin "$entry[2]"; set -a mr_loader $loader
        set i (math $i + 1)
    end
end

# the worlds: the services with TYPE "FABRIC" (each belongs to the nearest "  name:" line above it)
set -g fabric_services
for n in (lines_matching '^\s+TYPE: "FABRIC"')
    for m in (seq $n -1 1)
        set -l service (string match -rg '^  ([a-z0-9-]+):\s*$' -- $lines[$m])
        test -n "$service"; and begin; set -a fabric_services $service; break; end
    end
end

# ─── 1. mods and plugins on Modrinth ─────────────────────────────────────────────────────────
say "checking what's newer (worlds on "(string join ", " $mc_versions)")"

# per entry: the pinned version and the newest one it may move to (files in $tmp)
set -l mc_json (printf '%s\n' $mc_versions | jq -R . | jq -sc .)
for n in (seq (count $mr_slug))
    set -l slug $mr_slug[$n]; set -l pin $mr_pin[$n]; set -l loader $mr_loader[$n]
    set -l base $tmp/$loader-$slug
    fetch "https://api.modrinth.com/v2/project/$slug/version?loaders=%5B%22$loader%22%5D" >$base.all.json
    jq -e 'type == "array"' $base.all.json >/dev/null 2>&1; or begin
        echo '[]' >$base.all.json
    end
    jq -c --arg pin "$pin" 'map(select(.id == $pin or .version_number == $pin)) | first // empty' $base.all.json >$base.pin.json
    if test -n "$pin"; and not test -s $base.pin.json
        # pinned to a version that's no longer in the loader's list: ask for it by itself
        fetch "https://api.modrinth.com/v2/version/$pin" | jq -c 'select(.id?)' >$base.pin.json 2>/dev/null
    end
    test -s $base.pin.json; or continue
    # the worlds' versions count for mods; a proxy plugin's game versions don't say what Velocity it needs
    set -l need $mc_json
    test $loader = velocity; and set need '[]'
    newer_versions $base.all.json $base.pin.json $need >$base.newer.json
end

# ViaVersion and ViaBackwards only take a version both have
if contains viaversion $mr_slug; and contains viabackwards $mr_slug
    set -l vv (jq -r '.[].version_number' $tmp/velocity-viaversion.newer.json 2>/dev/null)
    set -l vb (jq -r '.[].version_number' $tmp/velocity-viabackwards.newer.json 2>/dev/null)
    set -l both
    for v in $vv
        contains -- $v $vb; and set -a both $v
    end
    set -l pick (printf '%s\n' $both | sort -V | tail -n 1)
    for p in viaversion viabackwards
        set -l f $tmp/velocity-$p.newer.json
        test -f $f; or continue
        if test -n "$pick"
            jq -c --arg v $pick 'map(select(.version_number == $v))' $f >$f.pair; and mv $f.pair $f
        else if test (jq 'length' $f) -gt 0
            # one of the two has something newer, the other doesn't yet: wait for it
            echo '"pair"' >$tmp/velocity-$p.pairwait
            echo '[]' >$f
        end
    end
end

# ─── the jars put in a world's mods folder by hand ─────────────────────────────────────────────
# found by their checksum on Modrinth. the ones the compose file lists are itzg's to manage: left alone
set -g data_dir (set -q MC_DATA; and echo $MC_DATA; or echo /data/minecraft)
set -l pinned_fabric_ids
for n in (seq (count $mr_slug))
    test $mr_loader[$n] = fabric; and test -s $tmp/fabric-$mr_slug[$n].pin.json
    and set -a pinned_fabric_ids (jq -r '.project_id' $tmp/fabric-$mr_slug[$n].pin.json)
end
set -g jar_world; set -g jar_path; set -g jar_hash
for service in $fabric_services
    set -l world (string replace -r '^mc-' '' -- $service)
    for jar in $data_dir/$world/mods/*.jar
        set -l hash (sha1sum $jar 2>/dev/null | string split -f1 ' ')
        test -n "$hash"; or continue
        set -a jar_world $world; set -a jar_path $jar; set -a jar_hash $hash
    end
end
# one group per project and version in use (a mod can be on one version in one world, another in the next)
set -g g_pid; set -g g_vid; set -g jar_group; set -g manual_ids
if test (count $jar_hash) -gt 0
    printf '%s\n' $jar_hash | sort -u | jq -R . | jq -sc '{hashes: ., algorithm: "sha1"}' >$tmp/hashes.json
    post "https://api.modrinth.com/v2/version_files" $tmp/hashes.json >$tmp/jars.json
    jq -e 'type == "object"' $tmp/jars.json >/dev/null 2>&1; or echo '{}' >$tmp/jars.json
    for k in (seq (count $jar_hash))
        set -l pid (jq -r --arg h $jar_hash[$k] '.[$h].project_id // empty' $tmp/jars.json)
        set -l vid (jq -r --arg h $jar_hash[$k] '.[$h].id // empty' $tmp/jars.json)
        if test -z "$pid"
            set -a jar_group 0      # not on Modrinth
            continue
        end
        if contains -- $pid $pinned_fabric_ids
            set -a jar_group -1     # listed in the compose file
            continue
        end
        set -a manual_ids $pid
        set -l g 0
        for i in (seq (count $g_pid))
            test $g_pid[$i] = $pid; and test $g_vid[$i] = $vid; and set g $i
        end
        if test $g -eq 0
            set -a g_pid $pid; set -a g_vid $vid; set g (count $g_pid)
            jq -c --arg h $jar_hash[$k] '.[$h]' $tmp/jars.json >$tmp/jar-$g.pin.json
            fetch "https://api.modrinth.com/v2/project/$pid/version?loaders=%5B%22fabric%22%5D" >$tmp/jar-$g.all.json
            jq -e 'type == "array"' $tmp/jar-$g.all.json >/dev/null 2>&1; or echo '[]' >$tmp/jar-$g.all.json
            newer_versions $tmp/jar-$g.all.json $tmp/jar-$g.pin.json $mc_json >$tmp/jar-$g.newer.json
        end
        set -a jar_group $g
    end
end

# what each list has installed (Modrinth project ids), to check what a new version needs
for loader in fabric velocity
    set -l ids
    for n in (seq (count $mr_slug))
        test $mr_loader[$n] = $loader; or continue
        set -l f $tmp/$loader-$mr_slug[$n].pin.json
        test -s $f; and set -a ids (jq -r '.project_id' $f)
    end
    # Fabric API sits in every world's mods folder without being listed, like the other jars put there by hand
    test $loader = fabric; and set -a ids P7dR8mSH $manual_ids
    set -g installed_$loader $ids
end

for n in (seq (count $mr_slug))
    set -l slug $mr_slug[$n]; set -l pin $mr_pin[$n]; set -l loader $mr_loader[$n]
    set -l base $tmp/$loader-$slug
    set -l scope (test $loader = velocity; and echo proxy; or echo worlds)
    set -l label $slug
    # the same name in both lists (luckperms): say which
    if test (count (string match -- $slug $mr_slug)) -gt 1
        set label "$slug ("(test $loader = velocity; and echo proxy; or echo worlds)")"
    end

    if test -z "$pin"
        add_row $label "not pinned" current "takes the newest at every start" $scope
        continue
    end
    if test $loader = fabric; and test $slug = fabric-api
        add_row $label "listed" conflict "every world has Fabric API already: a second copy stops the world" $scope
        continue
    end
    set -l same 0
    for m in (seq (count $mr_slug))
        test $mr_slug[$m] = $slug; and test $mr_loader[$m] = $loader; and set same (math $same + 1)
    end
    if test $same -gt 1
        add_row $label "listed twice" conflict "two copies of one mod stop the world" $scope
        continue
    end
    if not test -s $base.pin.json
        add_row $label "$pin" error "couldn't find this version on Modrinth" $scope
        continue
    end
    set -l from (jq -r '.version_number' $base.pin.json)
    if test -f $base.pairwait
        add_row $label "$from" hold "ViaVersion and ViaBackwards don't have the same newer version yet" $scope
        continue
    end
    if not test -s $base.newer.json; or test (jq 'length' $base.newer.json) -eq 0
        add_row $label "$from" current "up to date" $scope
        continue
    end

    jq -c '.[0]' $base.newer.json >$base.new.json
    set -l to (jq -r '.version_number' $base.new.json)
    set -l new_id (jq -r '.id' $base.new.json)
    set -l installed $installed_fabric
    test $loader = velocity; and set installed $installed_velocity
    set -l problems (problems_of $base.new.json $installed)

    set -l type (jq -r '.version_type' $base.new.json)
    set -l note
    test $type != release; and set note "($type)"
    if test (count $problems) -gt 0
        add_row $label "$from → $to" conflict (string join "; " $problems) $scope
        continue
    end
    add_row $label "$from → $to" ok "$note" $scope
    # the pin keeps its style: a version id stays an id, a version number a number
    set -l old_pin $pin; set -l new_pin $to
    test (jq -r '.id' $base.pin.json) = "$pin"; and set new_pin $new_id
    add_rep "$slug:$old_pin" "$slug:$new_pin"
    # the comment that names it: "spark gonLOAU1 = 1.10.170" or "viaversion 5.13.0"
    add_rep "$slug $old_pin = $from" "$slug $new_pin = $to"
    add_rep "$slug $from " "$slug $to "
end

# the jars in the mods folders: one row per mod and version, the worlds it's in as a note
set -g jr_row; set -g jr_path; set -g jr_world; set -g jr_url; set -g jr_file; set -g jr_sha1
for g in (seq (count $g_pid))
    set -l worlds (for k in (seq (count $jar_hash)); test "$jar_group[$k]" = $g; and echo $jar_world[$k]; end | sort -u)
    set -l name (project_name $g_pid[$g])
    set -l where "in mods/ of "(string join ", " $worlds)
    set -l from (jq -r '.version_number' $tmp/jar-$g.pin.json)
    if not test -s $tmp/jar-$g.newer.json; or test (jq 'length' $tmp/jar-$g.newer.json) -eq 0
        add_row $name "$from" current "up to date, $where" mods
        continue
    end
    jq -c '.[0]' $tmp/jar-$g.newer.json >$tmp/jar-$g.new.json
    set -l to (jq -r '.version_number' $tmp/jar-$g.new.json)
    set -l problems (problems_of $tmp/jar-$g.new.json $installed_fabric)
    if test (count $problems) -gt 0
        add_row $name "$from → $to" conflict (string join "; " $problems)", $where" mods
        continue
    end
    # its main file (Modrinth marks one primary), and the checksum the download has to match
    set -l file (jq -r '(.files | map(select(.primary)) | first) // .files[0] | "\(.url) \(.filename) \(.hashes.sha1)"' $tmp/jar-$g.new.json | string split ' ')
    if test (count $file) -lt 3; or test "$file[3]" = null
        add_row $name "$from → $to" error "Modrinth gives no file for it, $where" mods
        continue
    end
    set -l type (jq -r '.version_type' $tmp/jar-$g.new.json)
    set -l note $where
    test $type != release; and set note "($type) $where"
    add_row $name "$from → $to" ok "$note" mods
    for k in (seq (count $jar_hash))
        test "$jar_group[$k]" = $g; or continue
        set -a jr_row (count $u_name); set -a jr_path $jar_path[$k]; set -a jr_world $jar_world[$k]
        set -a jr_url $file[1]; set -a jr_file $file[2]; set -a jr_sha1 $file[3]
    end
end
# a jar that isn't on Modrinth can't be checked: listed so it isn't forgotten
for k in (seq (count $jar_hash))
    test "$jar_group[$k]" = 0; or continue
    set -l jar (path basename $jar_path[$k])
    contains -- $jar $u_name; and continue
    add_row $jar "?" current "not on Modrinth: check it by hand (in $jar_world[$k])" mods
end

# ─── 2. Geyser and Floodgate ─────────────────────────────────────────────────────────────────
for project in geyser floodgate
    set -l found (string match -rg "download\.geysermc\.org/v2/projects/$project/versions/([^/]+)/builds/([0-9]+)/" -- $lines)
    test -n "$found[1]"; or continue
    set -l pinned $found[1]; set -l build $found[2]
    set -l latest (fetch "https://download.geysermc.org/v2/projects/$project/versions/latest/builds/latest" | jq -r '"\(.version) \(.build)"' 2>/dev/null | string split ' ')
    set -l name (string sub -l 1 -- $project | string upper)(string sub -s 2 -- $project)
    if test -z "$latest[2]"; or test "$latest[2]" = null
        add_row $project "$pinned b$build" error "couldn't ask GeyserMC what's newest" proxy
        continue
    end
    if test "$latest[1]" = "$pinned"; and test "$latest[2]" -le "$build"
        add_row $project "$pinned b$build" current "up to date" proxy
        continue
    end
    if test (string split -f1 . -- $latest[1]) != (string split -f1 . -- $pinned)
        add_row $project "$pinned b$build → $latest[1] b$latest[2]" hold "a new major version: check the release notes, then change it by hand" proxy
        continue
    end
    add_row $project "$pinned b$build → $latest[1] b$latest[2]" ok "" proxy
    add_rep "projects/$project/versions/$pinned/builds/$build/" "projects/$project/versions/$latest[1]/builds/$latest[2]/"
    add_rep "$name $pinned build $build" "$name $latest[1] build $latest[2]"
end

# ─── 3. Velocity ─────────────────────────────────────────────────────────────────────────────
set -l v_version (string match -rg '^\s+VELOCITY_VERSION: "([^"]+)"' -- $lines)[1]
set -l v_build (string match -rg '^\s+VELOCITY_BUILD_ID: "([^"]+)"' -- $lines)[1]
if test -n "$v_version"; and test -n "$v_build"
    set -l versions (fetch "https://fill.papermc.io/v3/projects/velocity" | jq -r '.versions | to_entries[] | .value[]' 2>/dev/null | sort -V -r)
    set -l major (string split -f1 . -- $v_version)
    # a newer major version (Velocity 5 after 4) changes the plugin API: it's only mentioned, never taken
    set -l next_major
    for v in $versions
        test (string split -f1 . -- $v) -gt $major 2>/dev/null; and begin; set next_major $v; break; end
    end
    set -l note
    test -n "$next_major"; and set note "Velocity $next_major is out: a new major version, its plugins need versions for it first"
    # this major version: the newest version (this one or later) with a stable build
    set -l best_version; set -l best_build
    for v in $versions
        test (string split -f1 . -- $v) = $major; or continue
        test "$v" = "$v_version"; or newer $v $v_version; or continue
        set -l b (fetch "https://fill.papermc.io/v3/projects/velocity/versions/$v/builds" | jq -r 'map(select(.channel == "STABLE" or .channel == "RECOMMENDED")) | max_by(.id) | .id // empty' 2>/dev/null)
        if test -n "$b"
            set best_version $v; set best_build $b
            break
        end
    end
    if test (count $versions) -eq 0
        add_row velocity "$v_version b$v_build" error "couldn't ask PaperMC what's newest" proxy
    else if test -z "$best_version"; or begin; test "$best_version" = "$v_version"; and test "$best_build" -le "$v_build"; end
        add_row velocity "$v_version b$v_build" (test -n "$note"; and echo hold; or echo current) (test -n "$note"; and echo $note; or echo "up to date") proxy
    else
        add_row velocity "$v_version b$v_build → $best_version b$best_build" ok "$note" proxy
        add_rep "VELOCITY_VERSION: \"$v_version\"" "VELOCITY_VERSION: \"$best_version\""
        add_rep "VELOCITY_BUILD_ID: \"$v_build\"" "VELOCITY_BUILD_ID: \"$best_build\""
        add_rep "Velocity $v_version build $v_build" "Velocity $best_version build $best_build"
    end
end

# ─── 4. the Fabric loader ────────────────────────────────────────────────────────────────────
set -l loader_version (string match -rg '^\s+FABRIC_LOADER_VERSION: "([^"]+)"' -- $lines)[1]
if test -n "$loader_version"
    set -l latest (fetch "https://meta.fabricmc.net/v2/versions/loader" | jq -r 'map(select(.stable)) | first | .version // empty' 2>/dev/null)
    if test -z "$latest"
        add_row fabric-loader "$loader_version" error "couldn't ask Fabric what's newest" worlds
    else if newer $latest $loader_version
        add_row fabric-loader "$loader_version → $latest" ok "" worlds
        add_rep "FABRIC_LOADER_VERSION: \"$loader_version\"" "FABRIC_LOADER_VERSION: \"$latest\""
        add_rep "fabric loader $loader_version" "fabric loader $latest"
    else
        add_row fabric-loader "$loader_version" current "up to date" worlds
    end
end

# ─── the list ────────────────────────────────────────────────────────────────────────────────
for n in (seq (count $u_name))
    row $u_state[$n] $u_name[$n] $u_change[$n] $u_note[$n]
end

set -l takes (for n in (seq (count $u_name)); test $u_state[$n] = ok; and echo $n; end)
if test (count $takes) -eq 0
    say "nothing to update"
    rm -rf $tmp
    exit 0
end
if set -q _flag_check
    say (count $takes)" update(s) ready; run mc-update without --check to take them"
    rm -rf $tmp
    exit 0
end
if not set -q _flag_yes
    read -l -P (set_color brcyan)"mc-update "(set_color normal)"take the "(count $takes)" update(s) marked ✓? [y/N] " answer
    string match -qi 'y*' -- $answer; or begin; say "nothing changed"; rm -rf $tmp; exit 0; end
end

# ─── apply ───────────────────────────────────────────────────────────────────────────────────
# which parts change: the worlds (mods and loader in the compose file: all of them are recreated; a jar in
# a mods folder: only that world, restarted), the proxy (its plugins, Geyser, Velocity)
set -l scopes (for n in $takes; echo $u_scope[$n]; end | sort -u)
set -g jar_worlds (for j in (seq (count $jr_row)); contains -- $jr_row[$j] $takes; and echo $jr_world[$j]; end | sort -u)
set -l watch_services
contains worlds $scopes; and set -a watch_services $fabric_services
for world in $jar_worlds
    contains -- mc-$world $watch_services; or set -a watch_services mc-$world
end
contains proxy $scopes; and set -a watch_services velocity

# the containers that run now (a world that's off or archived isn't started, so isn't watched either)
function container_of --argument-names service
    docker ps -a --filter label=com.docker.compose.project=minecraft --filter label=com.docker.compose.service=$service --format '{{.Names}}' | head -n 1
end

# the new jars first, each checked against its checksum: a failed download changes nothing
for j in (seq (count $jr_row))
    contains -- $jr_row[$j] $takes; or continue
    set -l dl $tmp/dl-$jr_sha1[$j].jar
    test -f $dl; and continue
    download $jr_url[$j] $dl
    if test "$(sha1sum $dl 2>/dev/null | string split -f1 ' ')" != $jr_sha1[$j]
        fail "the download of $jr_file[$j] didn't match its checksum, so nothing changed"
        rm -rf $tmp
        exit 1
    end
end

set -l worlds
for service in $watch_services
    test $service = velocity; and continue
    set -l c (container_of $service)
    test -n "$c"; and test (docker inspect -f '{{.State.Running}}' $c 2>/dev/null) = true; or continue
    set -a worlds (string replace -r '^mc-' '' -- $service)
end
if test (count $worlds) -gt 0
    say "backing up "(string join ", " $worlds)" first"
    fish $here/backup.fish $worlds; or begin; fail "the backup failed, so nothing changed"; rm -rf $tmp; exit 1; end
end

# a command in a folder of the worlds: as you when you may write there, otherwise with sudo
function in_dir --argument-names dir
    if test -w $dir
        $argv[2..-1]
    else
        sudo $argv[2..-1]
    end
end

# the jars: the old one into the world's mods.before-update (emptied first: it holds the last update's),
# the new one in its place with the same owner
set -g swapped_new; set -g swapped_old; set -g swapped_back
set -l emptied
for j in (seq (count $jr_row))
    contains -- $jr_row[$j] $takes; or continue
    set -l mods (path dirname $jr_path[$j])
    set -l keep (path dirname $mods)/mods.before-update
    if not contains -- $keep $emptied
        in_dir (path dirname $mods) rm -rf $keep
        in_dir (path dirname $mods) mkdir -p $keep
        set -a emptied $keep
    end
    set -l owner (stat -c '%u %g' $jr_path[$j] | string split ' ')
    in_dir $mods mv $jr_path[$j] $keep/
    if test -w $mods
        cp $tmp/dl-$jr_sha1[$j].jar $mods/$jr_file[$j]
    else
        sudo install -m 644 -o $owner[1] -g $owner[2] $tmp/dl-$jr_sha1[$j].jar $mods/$jr_file[$j]
    end
    set -a swapped_new $mods/$jr_file[$j]; set -a swapped_old $keep/(path basename $jr_path[$j]); set -a swapped_back $jr_path[$j]
end

# text for sed (in the command printed for the repo): what it would read as special, escaped
function sed_pattern --argument-names text
    string replace -ra '([][.*^$\\|/])' '\\\\$1' -- $text
end
function sed_text --argument-names text
    string replace -ra '([&\\|/])' '\\\\$1' -- $text
end

# the new compose file: every change of every row that's taken
cp $compose $compose.before-update
set -l text (cat $compose | string collect)
set -l sed_args
for r in (seq (count $rep_old))
    contains -- $rep_row[$r] $takes; or continue
    string match -q -- "*$rep_old[$r]*" $text; or continue
    set text (string replace -a -- $rep_old[$r] $rep_new[$r] $text | string collect)
    set -a sed_args -e "'s|"(sed_pattern $rep_old[$r])"|"(sed_text $rep_new[$r])"|g'"
end
# written into the file (not a new file over it), so a link to it stays a link; and ending the way it did
if test -n "$(tail -c 1 $compose.before-update)"
    printf '%s' $text >$compose
else
    printf '%s\n' $text >$compose
end

function stack_up
    env -C $stack_dir sops exec-env $secrets 'docker compose -f docker-compose.yml up -d' >/dev/null 2>&1; or return 1
    # a world whose mods folder changed, but not its settings, isn't recreated: it's restarted to load them
    contains worlds $scopes_taken; and return 0
    for world in $jar_worlds
        set -l c (container_of mc-$world)
        test -n "$c"; and test (docker inspect -f '{{.State.Running}}' $c 2>/dev/null) = true; or continue
        docker restart $c >/dev/null 2>&1; or return 1
    end
end

# waits for every container in $argv to start: true when all did, false (and why) when one didn't
function watch_start
    set -l since $argv[1]
    set -l services $argv[2..-1]
    set -l waiting
    # how often each has restarted by itself so far: one more while it starts means it crashed
    set -l restarts
    for service in $services
        set -l c (container_of $service)
        test -n "$c"; and test (docker inspect -f '{{.State.Running}}' $c 2>/dev/null) = true; or continue
        set -a waiting $service
        set -a restarts (docker inspect -f '{{.RestartCount}}' $c 2>/dev/null; or echo 0)
    end
    set -l services_started $waiting
    # only what stops a start: Fabric refusing the mods, a crash, a failed download, a plugin the proxy can't
    # load. not warnings: Fabric logs missing classes at every start (client-only screens, other mods'
    # optional parts), and those are harmless
    set -l broken '(Incompatible mods found|Mod resolution (encountered|failed)|Failed to start the minecraft server|Minecraft Crash Report|This crash report has been saved|Exception in thread "main"|/FATAL\]|Failed to download|Can.t create plugin|Couldn.t pass ProxyInitializeEvent|Unable to load plugin)'
    # a world takes a while: the download, then loading its map. the proxy is quicker
    set -l deadline (math (date +%s) + 600)
    while test (count $waiting) -gt 0
        set -l still
        for service in $waiting
            set -l c (container_of $service)
            set -l log (docker logs --since $since $c 2>&1 | string collect)
            set -l bad (string match -r -- $broken $log)[1]
            if test -n "$bad"
                fail "$service didn't start: $bad"
                # the line, and the few after it (they usually name the mod that's missing or broken)
                docker logs --since $since $c 2>&1 | grep -E -A 6 -m 1 -- $broken | string replace -r '^' '    '
                return 1
            end
            set -l state (docker inspect -f '{{.State.Status}} {{.RestartCount}}' $c 2>/dev/null | string split ' ')
            set -l before $restarts[(contains -i -- $service $services_started)]
            if test "$state[1]" = restarting; or test "$state[2]" -gt "$before" 2>/dev/null
                fail "$service crashed and is restarting"
                docker logs --since $since $c 2>&1 | tail -n 12 | string replace -r '^' '    '
                return 1
            end
            if test "$state[1]" = exited; or test "$state[1]" = dead
                fail "$service stopped while starting"
                docker logs --since $since $c 2>&1 | tail -n 8 | string replace -r '^' '    '
                return 1
            end
            if string match -qr 'Done \(' -- $log
                # the proxy without the whitelist would let anyone in: that counts as broken
                if test $service = velocity; and not string match -q '*Whitelist loaded*' -- $log
                    fail "the proxy started, but the whitelist didn't load"
                    return 1
                end
                say "$service started"
                continue
            end
            set -a still $service
        end
        set waiting $still
        test (count $waiting) -eq 0; and break
        if test (date +%s) -gt $deadline
            fail "still not started after 10 minutes: "(string join ", " $waiting)
            return 1
        end
        sleep 5
    end
    return 0
end

set -g scopes_taken $scopes
set -l since (date -u +%Y-%m-%dT%H:%M:%SZ)
say "starting with the new versions ("(string join ", " $watch_services)")"
if stack_up; and watch_start $since $watch_services
    say "done: "(count $takes)" update(s) in"
    for world in $jar_worlds
        say "the old jars of $world are in $data_dir/$world/mods.before-update"
    end
    if test (count $sed_args) -gt 0
        say "the old compose file is $compose.before-update. save the new one to ~/Docker: docker-save \"mc-update\""
        say "and the same change in the mc-site repo (on theseus, in ~/personal-projects/mc-site):"
        echo "    sed -i $sed_args server/docker-compose.yml"
    end
    rm -rf $tmp
    exit 0
end

# something didn't start: everything back as it was, the jars and the compose file
fail "putting the old versions back"
for j in (seq (count $swapped_new))
    set -l mods (path dirname $swapped_back[$j])
    in_dir $mods rm -f $swapped_new[$j]
    in_dir $mods mv $swapped_old[$j] $swapped_back[$j]
end
cp $compose.before-update $compose.failed-update
cat $compose.before-update >$compose
set since (date -u +%Y-%m-%dT%H:%M:%SZ)
if stack_up; and watch_start $since $watch_services
    say "back as it was: nothing changed"
    test (count $sed_args) -gt 0; and say "the compose file that didn't work is in $compose.failed-update"
else
    fail "the old versions didn't start cleanly either: check mc-logs"
end
rm -rf $tmp
exit 1
