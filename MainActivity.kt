package com.stegovault.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.stegovault.android.ui.StegoScreen
import com.stegovault.android.ui.theme.StegoVaultTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            StegoVaultTheme {
                StegoScreen()
            }
        }
    }
}
