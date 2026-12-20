package com.stegovault.android

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.stegovault.android.ui.StegoScreen
import com.stegovault.android.ui.StegoViewModel
import com.stegovault.android.ui.theme.StegoVaultTheme

class MainActivity : ComponentActivity() {
    private val viewModel: StegoViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            StegoVaultTheme {
                StegoScreen(viewModel)
            }
        }
        if (savedInstanceState == null) {
            openIncoming(intent)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        openIncoming(intent)
    }

    /** A stego PNG opened from another app (VIEW) or shared to StegoVault (SEND) goes to Decode. */
    private fun openIncoming(intent: Intent?) {
        val uri: Uri? = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> if (Build.VERSION.SDK_INT >= 33) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            else -> null
        }
        if (uri != null) {
            viewModel.openIncomingStegoFile(applicationContext, uri)
        }
    }
}
