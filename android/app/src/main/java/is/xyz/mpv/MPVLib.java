package is.xyz.mpv;

import android.content.Context;
import android.graphics.Bitmap;
import android.view.Surface;

/** Binding for libplayer.so from mpv-android (MIT). Names and signatures are fixed by the native side. */
public final class MPVLib {
    static { System.loadLibrary("mpv"); System.loadLibrary("player"); }
    public interface Sink { void prop(String name, Object value); void event(int id); }
    public static volatile Sink sink;

    public static native void create(Context ctx);
    public static native void init();
    public static native void destroy();
    public static native void attachSurface(Surface s);
    public static native void detachSurface();
    public static native void command(String[] cmd);
    public static native int setOptionString(String name, String value);
    public static native Bitmap grabThumbnail(int dimension);
    public static native String getPropertyString(String name);
    public static native void setPropertyString(String name, String value);
    public static native Double getPropertyDouble(String name);
    public static native void observeProperty(String name, int format);

    private static void p(String n, Object v) { Sink s = sink; if (s != null) try { s.prop(n, v); } catch (Throwable ignored) { } }
    public static void eventProperty(String n) { p(n, null); }
    public static void eventProperty(String n, long v) { p(n, v); }
    public static void eventProperty(String n, boolean v) { p(n, v); }
    public static void eventProperty(String n, double v) { p(n, v); }
    public static void eventProperty(String n, String v) { p(n, v); }
    public static void event(int id) { Sink s = sink; if (s != null) try { s.event(id); } catch (Throwable ignored) { } }
    public static void logMessage(String prefix, int level, String text) { }
}
