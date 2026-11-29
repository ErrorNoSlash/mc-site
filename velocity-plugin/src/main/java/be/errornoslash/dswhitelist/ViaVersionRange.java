package be.errornoslash.dswhitelist;

import com.viaversion.viaversion.api.Via;
import com.viaversion.viaversion.api.ViaAPI;
import com.viaversion.viaversion.api.protocol.version.ProtocolVersion;
import com.viaversion.viaversion.api.protocol.version.VersionType;

/*
 * The Java versions players can join with, as ViaVersion (and ViaBackwards, when it's there) sees
 * them right now: "1.10 – 26.3". Only full releases count, no snapshots.
 *
 * Every ViaVersion class is used here and nowhere else, so this class is only loaded when
 * ViaVersion is: without it, the plugin runs as before and the MOTD keeps velocity.toml's.
 */
final class ViaVersionRange {

    private ViaVersionRange() {
    }

    /* "1.10 – 26.3", or null when ViaVersion reports nothing usable */
    static String current() {
        ProtocolVersion oldest = null;
        ProtocolVersion newest = null;
        // Via.getAPI() is a raw type; held as ViaAPI<?> the version set keeps its element type
        ViaAPI<?> api = Via.getAPI();
        // a sorted set: the first release is the oldest, the last one the newest
        for (ProtocolVersion version : api.getSupportedProtocolVersions()) {
            if (version.getVersionType() != VersionType.RELEASE || version.isSnapshot() || !version.isKnown()) {
                continue;
            }
            if (oldest == null) {
                oldest = version;
            }
            newest = version;
        }
        if (oldest == null) {
            return null;
        }
        String from = firstName(oldest);
        String to = lastName(newest);
        return from.equals(to) ? from : from + " – " + to;
    }

    /* a protocol can cover several versions ("1.10-1.10.2"): the oldest of them */
    private static String firstName(ProtocolVersion version) {
        String name = version.getName();
        int dash = name.indexOf('-');
        return dash < 0 ? name : name.substring(0, dash);
    }

    /* ... and the newest of them */
    private static String lastName(ProtocolVersion version) {
        String name = version.getName();
        int dash = name.lastIndexOf('-');
        return dash < 0 ? name : name.substring(dash + 1);
    }
}
