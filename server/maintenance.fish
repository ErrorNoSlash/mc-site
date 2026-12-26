# mc-maintenance: close the Minecraft network for a while, on the server itself.
#
#   mc-maintenance on Back at 22:00   close it, with this message
#   mc-maintenance on                 close it, with the default message
#   mc-maintenance off                open it again
#   mc-maintenance                    is it on?
#
# it only writes or removes maintenance.txt, which the proxy plugin checks every few seconds: the server
# list and anyone joining get the message, and only the owner gets in. the worlds keep running.

set -l source_dir (set -q MC_DATA; and echo $MC_DATA; or echo /data/minecraft)
set -l file $source_dir/velocity/plugins/ds-whitelist/maintenance.txt

function say
    set_color brcyan; echo -n "mc-maintenance "; set_color normal; echo $argv
end

switch "$argv[1]"
    case on
        # no message leaves an empty line, and the plugin shows its own
        echo (string join " " -- $argv[2..]) >$file
        or exit 1
        say "on: nobody but the owner can join. open again with: mc-maintenance off"
    case off
        rm -f $file
        or exit 1
        say "off: the server is open"
    case ''
        if test -f $file
            say "on: "(cat $file)
        else
            say "off"
        end
    case '*'
        say "use: mc-maintenance on [message], mc-maintenance off, or mc-maintenance to check"
        exit 1
end
