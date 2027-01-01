# mc-maintenance: close the Minecraft network for a while, on the server itself.
#
#   mc-maintenance say Restart tonight     a message to everyone in the worlds
#   mc-maintenance in 30 Back at 22:00     warn players, then close in 30 minutes
#   mc-maintenance at 21:30 Back at 22:00  the same, at a time
#   mc-maintenance cancel                  drop what was scheduled
#   mc-maintenance on Back at 22:00        close it now (the message is optional)
#   mc-maintenance off                     open it again, and drop what was scheduled
#   mc-maintenance                         is it on, or scheduled?
#
# closing only writes maintenance.txt, which the proxy plugin checks every few seconds: the server list and
# anyone joining get the message, and only the owner gets in. the worlds keep running. a schedule is a
# background process that survives logging out, not a reboot.

set -l source_dir (set -q MC_DATA; and echo $MC_DATA; or echo /data/minecraft)
set -l file $source_dir/velocity/plugins/ds-whitelist/maintenance.txt
# the waiting countdown: its process id, and when it closes (epoch seconds)
set -g job (set -q XDG_RUNTIME_DIR; and echo $XDG_RUNTIME_DIR; or echo /tmp)/mc-maintenance.job

function say
    set_color brcyan; echo -n "mc-maintenance "; set_color normal; echo $argv
end

# to everyone in every running world (the lobby and the database have no chat)
function announce
    for name in (docker ps --format '{{.Names}}' | string match -r '^MC-(?!limbo|luckperms|autostopper).*')
        docker exec $name rcon-cli say $argv >/dev/null
    end
end

# succeeds, printing the closing time, while a countdown is really waiting
function scheduled
    test -f $job; or return 1
    set -l parts (cat $job)
    string match -q '*maintenance.fish*countdown*' -- (string split0 </proc/$parts[1]/cmdline 2>/dev/null | string join ' '); or return 1
    echo $parts[2]
end

function cancel
    scheduled >/dev/null; and kill (head -n 1 $job)
    set -l had $status
    rm -f $job
    return $had
end

switch "$argv[1]"
    case say
        test (count $argv) -gt 1; or begin; say "use: mc-maintenance say MESSAGE"; exit 1; end
        announce $argv[2..]
        say "sent"
    case in at
        set -l now (date +%s)
        set -l end
        if test $argv[1] = in; and string match -qr '^[1-9][0-9]{0,3}$' -- "$argv[2]"
            set end (math "$now + $argv[2] * 60")
        else if test $argv[1] = at; and string match -qr '^([01]?[0-9]|2[0-3]):[0-5][0-9]$' -- "$argv[2]"
            set end (date -d $argv[2] +%s)
            # a time that has passed today means tomorrow
            test $end -gt $now; or set end (date -d "tomorrow $argv[2]" +%s)
        else
            say "use: mc-maintenance in MINUTES [message], or at HH:MM [message]"
            exit 1
        end
        cancel
        setsid -f fish (status filename) countdown $end $argv[3..] >/dev/null 2>&1
        set -l clock (date -d @$end +%H:%M)
        announce "Maintenance at $clock. $argv[3..]"
        say "closing at $clock. drop it with: mc-maintenance cancel"
    case countdown
        # started by in/at, not by hand
        set -l end $argv[2]
        printf '%s\n' $fish_pid $end >$job
        for minutes in 60 30 15 10 5 1
            set -l wait (math "$end - $minutes * 60 - "(date +%s))
            test $wait -gt 0; or continue
            sleep $wait
            set -l unit minutes
            test $minutes = 1; and set unit minute
            announce "Maintenance in $minutes $unit. $argv[3..]"
        end
        set -l wait (math "$end - "(date +%s))
        test $wait -gt 0; and sleep $wait
        echo (string join " " -- $argv[3..]) >$file
        rm -f $job
    case cancel
        if cancel
            announce "The planned maintenance is cancelled."
            say "cancelled"
        else
            say "nothing was scheduled"
        end
    case on
        cancel
        # no message leaves an empty line, and the plugin shows its own
        echo (string join " " -- $argv[2..]) >$file
        or exit 1
        say "on: nobody but the owner can join. open again with: mc-maintenance off"
    case off
        cancel
        rm -f $file
        or exit 1
        say "off: the server is open"
    case ''
        set -l end (scheduled)
        if test -f $file
            say "on: "(cat $file)
        else if test -n "$end"
            say "off, closing at "(date -d @$end +%H:%M)
        else
            say "off"
        end
    case '*'
        say "use: say, in, at, cancel, on, off, or nothing to check"
        exit 1
end
