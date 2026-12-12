package org.sepsiscdss.portal;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppUpdates")
public class AppUpdates extends Plugin {
    @PluginMethod
    public void version(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("code", getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).versionCode);
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException error) {
            call.reject("Version unavailable");
        }
    }

    @PluginMethod
    public void download(PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!"https".equals(uri.getScheme()) ||
            !"mvgvswtwpjavpqboboop.supabase.co".equals(uri.getHost()) ||
            !uri.getPath().matches("/storage/v1/object/public/cdss-android/SepsisCDSS-[0-9]+[.]apk")) {
            call.reject("Invalid release address");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("No browser available");
        }
    }
}
