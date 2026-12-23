package com.hnetmedia.hnet_tv

import android.app.UiModeManager
import android.content.res.Configuration
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // L'application démarre en plein écran quand elle tourne sur un téléviseur.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "hnet.tv/device").setMethodCallHandler { call, result ->
            if (call.method == "isTv") {
                val ui = getSystemService(UI_MODE_SERVICE) as UiModeManager
                result.success(ui.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION)
            } else {
                result.notImplemented()
            }
        }
    }
}
