package com.stegovault.android.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

// "Soft steps" design: soft violet, rounded white cards, coloured icon circles.

/** Accent colours for the step icon circles. */
object StepAccents {
    val Violet = Color(0xFF534AB7)
    val Coral = Color(0xFFD85A30)
    val Green = Color(0xFF0F6E56)
    val Teal = Color(0xFF1D7FA0)
}

private val LightColors = lightColorScheme(
    primary = Color(0xFF534AB7),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE4E1FB),
    onPrimaryContainer = Color(0xFF26215C),
    secondary = Color(0xFF7F77DD),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFEEEDFE),
    onSecondaryContainer = Color(0xFF3C3489),
    background = Color(0xFFF7F5FF),
    onBackground = Color(0xFF1C1A2E),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF1C1A2E),
    surfaceVariant = Color(0xFFECE9F7),
    onSurfaceVariant = Color(0xFF5B5778),
    outline = Color(0xFFC9C4E6),
    outlineVariant = Color(0xFFE2DEF3),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFDE7E7),
    onErrorContainer = Color(0xFF5C1111)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFC3BDF7),
    onPrimary = Color(0xFF26215C),
    primaryContainer = Color(0xFF3C3489),
    onPrimaryContainer = Color(0xFFEEEDFE),
    secondary = Color(0xFFAFA9EC),
    onSecondary = Color(0xFF26215C),
    secondaryContainer = Color(0xFF332E5E),
    onSecondaryContainer = Color(0xFFDAD6FA),
    background = Color(0xFF13111F),
    onBackground = Color(0xFFE7E4F5),
    surface = Color(0xFF1D1A2E),
    onSurface = Color(0xFFE7E4F5),
    surfaceVariant = Color(0xFF2A2742),
    onSurfaceVariant = Color(0xFFC6C2DE),
    outline = Color(0xFF4A4670),
    outlineVariant = Color(0xFF353152),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF5C1111),
    onErrorContainer = Color(0xFFFFDAD6)
)

private val SoftShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

@Composable
fun StegoVaultTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    // Wallpaper-based dynamic colour is off on purpose: the app keeps its own look.
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        shapes = SoftShapes,
        content = content
    )
}
