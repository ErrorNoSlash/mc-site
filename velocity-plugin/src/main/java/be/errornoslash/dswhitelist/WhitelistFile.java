package be.errornoslash.dswhitelist;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/*
 * whitelist.txt as the API writes it, and what counts when it can't be read.
 *
 * Every good read is also kept as whitelist-last.txt in the plugin's own folder. When the API's file is
 * gone or broken, the last good one keeps counting, after a restart too: losing a file must never open
 * the server. Only without either (the very first start) is nobody turned away.
 */
final class WhitelistFile {

    // bigger than this is not something the API wrote: it is not read
    static final long MAX_BYTES = 2L * 1024 * 1024;

    private final Path file;
    private final Path last;
    private Whitelist current = Whitelist.MISSING;
    private long loadedModified = Long.MIN_VALUE;
    private boolean started;
    private String problem;

    WhitelistFile(Path file, Path last) {
        this.file = file;
        this.last = last;
    }

    Whitelist current() {
        return current;
    }

    /* what is wrong with the file right now, null when it is fine */
    String problem() {
        return problem;
    }

    /* Reads the file again when it changed. Returns true when the list was replaced. */
    boolean reload() {
        try {
            long modified = Files.getLastModifiedTime(file).toMillis();
            if (modified == loadedModified) {
                return false;
            }
            String text = read(file);
            Whitelist loaded = Whitelist.parse(text.lines().toList());
            current = loaded;
            loadedModified = modified;
            started = true;
            problem = null;
            keep(text);
            return true;
        } catch (IOException | RuntimeException unreadable) {
            problem = unreadable.toString();
            // read it as soon as it is back, whatever its time says
            loadedModified = Long.MIN_VALUE;
            return !started && loadLast();
        }
    }

    private boolean loadLast() {
        started = true;
        try {
            current = Whitelist.parse(read(last).lines().toList());
            return true;
        } catch (IOException | RuntimeException none) {
            return false;
        }
    }

    private static String read(Path path) throws IOException {
        if (!Files.isRegularFile(path) || Files.size(path) > MAX_BYTES) {
            throw new IOException(path + " is missing, not a file or too big");
        }
        String text = Files.readString(path, StandardCharsets.UTF_8);
        // the API writes this line every time: without it the file is empty or half there
        if (text.lines().noneMatch(line -> line.startsWith("enabled\t"))) {
            throw new IOException(path + " is not a whitelist");
        }
        return text;
    }

    private void keep(String text) {
        try {
            Path temporary = last.resolveSibling(last.getFileName() + ".tmp");
            Files.writeString(temporary, text, StandardCharsets.UTF_8);
            Files.move(temporary, last, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException notKept) {
            problem = "could not keep a copy: " + notKept;
        }
    }
}
