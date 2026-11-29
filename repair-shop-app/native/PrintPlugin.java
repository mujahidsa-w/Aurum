package com.siyanapro.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Prints an HTML document through Android's print service, so receipts reach
 * thermal printers (via their print-service apps), Wi-Fi printers or "Save as PDF".
 */
@CapacitorPlugin(name = "Printer")
public class PrintPlugin extends Plugin {

    // Kept as a field so the WebView is not garbage-collected before printing finishes.
    private WebView printView;

    @PluginMethod
    public void print(final PluginCall call) {
        final String html = call.getString("html", "");
        final String name = call.getString("name", "receipt");
        getActivity().runOnUiThread(() -> {
            final WebView view = new WebView(getContext());
            final boolean[] started = { false };
            view.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView v, String url) {
                    if (started[0]) return;
                    started[0] = true;
                    PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    PrintDocumentAdapter adapter = v.createPrintDocumentAdapter(name);
                    pm.print(name, adapter, new PrintAttributes.Builder().build());
                    call.resolve();
                }
            });
            view.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
            printView = view;
        });
    }
}
