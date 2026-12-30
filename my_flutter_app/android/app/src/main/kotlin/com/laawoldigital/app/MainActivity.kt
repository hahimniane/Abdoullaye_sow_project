package com.laawoldigital.app

import android.os.Build
import android.provider.Settings
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // lib/services/app_analytics.dart: Google's test robots (Firebase
        // Test Lab, Play's pre-launch report) set this system value; the app
        // then records no visits for them.
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "com.laawoldigital.app/device",
        ).setMethodCallHandler { call, result ->
            if (call.method == "isStoreTestDevice") {
                val lab = try {
                    Settings.System.getString(contentResolver, "firebase.test.lab")
                } catch (error: Exception) {
                    null
                }
                result.success(lab == "true")
            } else if (call.method == "sdkInt") {
                // lib/services/laawol_call_engine.dart: Call free needs 26+.
                result.success(Build.VERSION.SDK_INT)
            } else {
                result.notImplemented()
            }
        }
    }
}
