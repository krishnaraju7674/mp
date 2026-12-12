package org.sepsiscdss.portal;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "ReportFiles")
public class ReportFiles extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType(call.getString("type", "application/octet-stream"));
        picker.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "report"));
        startActivityForResult(call, picker, "writeReport");
    }

    @ActivityCallback
    private void writeReport(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
            if (out == null) throw new IOException("No destination");
            out.write(Base64.decode(call.getString("content", ""), Base64.DEFAULT));
        } catch (IOException | RuntimeException error) {
            call.reject("Could not save the report.");
            return;
        }
        call.resolve();
    }
}
