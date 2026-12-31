package android.webkit;

/**
 * A stand-in used only while compiling. The real class joined Android in version 8 (API 26); the app is built
 * against the API 23 library, which does not have it. This file gives the compiler the name so that
 * MainActivity can answer WebViewClient.onRenderProcessGone. It is never packed into the app: on the phone
 * the system's own class is used.
 */
public abstract class RenderProcessGoneDetail {
    public abstract boolean didCrash();

    public abstract int rendererPriorityAtExit();
}
