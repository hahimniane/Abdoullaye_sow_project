package com.laawoldigital.app

import android.content.pm.PackageManager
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
            } else if (call.method == "hasCallService") {
                // Call free runs through Android's own call system
                // (ConnectionService). Wi-Fi tablets without it hide the button.
                result.success(
                    packageManager.hasSystemFeature(PackageManager.FEATURE_CONNECTION_SERVICE),
                )
            } else {
                result.notImplemented()
            }
        }
    }
}
