package org.sepsiscdss.portal;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        registerPlugin(ReportFiles.class);
        registerPlugin(AppUpdates.class);
        super.onCreate(state);
    }
}
