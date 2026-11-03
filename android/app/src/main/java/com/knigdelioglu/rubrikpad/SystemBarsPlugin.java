package com.knigdelioglu.rubrikpad;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemBarsTheme")
public class SystemBarsPlugin extends Plugin {
    @PluginMethod
    public void setDark(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            ((MainActivity) getActivity()).applySystemBarsTheme(dark);
            call.resolve();
        });
    }
}
