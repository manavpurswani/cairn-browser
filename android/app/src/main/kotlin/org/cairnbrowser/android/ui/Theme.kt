package org.cairnbrowser.android.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.cairnbrowser.core.Contrast
import org.cairnbrowser.core.Radius
import org.cairnbrowser.core.SPACE_TINTS
import org.cairnbrowser.core.Setup
import org.cairnbrowser.core.ThemeFont
import org.cairnbrowser.core.ThemeMode
import org.cairnbrowser.core.Density as SetupDensity

/**
 * Cairn's palette, the same as the desktop's and the iPhone's: warm stone grounds, near-black
 * ink, the Setup's one accent, and each space's tint mixed into the chrome.
 */
@Immutable
data class Palette(
    val dark: Boolean,
    val stone: Color,
    val surface: Color,
    val ink: Color,
    val accent: Color,
    val highContrast: Boolean,
    val radiusScale: Float,
) {
    val secondaryInk: Color get() = lerp(ink, stone, if (highContrast) 0.14f else 0.38f)
    val line: Color get() = ink.copy(alpha = if (highContrast) 0.3f else if (dark) 0.12f else 0.1f)

    /** The chrome behind a space: its tint mixed into the stone (11% light, 8% dark, as on the desktop). */
    fun chrome(tint: Color): Color = lerp(stone, tint, if (dark) 0.08f else 0.11f)

    /** A tinted pair: pale ground and dark ink of the space's hue, for badges and selection. */
    fun ground(tint: Color): Color = lerp(surface, tint, 0.14f)
    fun tintInk(tint: Color): Color = lerp(ink, tint, 0.72f)

    fun corner(r: Int) = RoundedCornerShape((r * radiusScale).dp)

    companion object {
        /** Private tabs wear one colour of their own, whatever the space's tint. */
        val PRIVATE = Color(0xFF5B4E86)
    }
}

val LocalPalette = staticCompositionLocalOf { palette(Setup.CLASSIC, false) }

fun hex(s: String?): Color? {
    if (s == null || !Regex("^#[0-9a-fA-F]{6}$").matches(s)) return null
    return Color(0xFF000000 or s.substring(1).toLong(16))
}

fun tintOf(s: String): Color = hex(s) ?: hex(SPACE_TINTS[0])!!

fun palette(setup: Setup, systemDark: Boolean): Palette {
    val dark = when (setup.themeMode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> systemDark
    }
    return Palette(
        dark = dark,
        stone = Color(if (dark) 0xFF181716 else 0xFFEFEDEA),
        surface = Color(if (dark) 0xFF22201E else 0xFFFBFAF8),
        ink = Color(if (dark) 0xFFEDEBE8 else 0xFF1D1B19),
        accent = hex(setup.accent) ?: Color(0xFFD4573B),
        highContrast = setup.contrast == Contrast.HIGH,
        radiusScale = when (setup.radius) {
            Radius.SQUARE -> 0.4f
            Radius.SOFT -> 1f
            Radius.ROUND -> 1.45f
        },
    )
}

@Composable
fun CairnTheme(setup: Setup, content: @Composable () -> Unit) {
    val p = palette(setup, isSystemInDarkTheme())
    val scheme: ColorScheme = (if (p.dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.accent,
        onPrimary = Color.White,
        background = p.stone,
        onBackground = p.ink,
        surface = p.surface,
        onSurface = p.ink,
        surfaceVariant = p.chrome(p.accent),
        onSurfaceVariant = p.secondaryInk,
        surfaceContainer = p.surface,
        surfaceContainerHigh = p.surface,
        surfaceContainerHighest = p.surface,
        surfaceContainerLow = p.stone,
        outline = p.line,
        outlineVariant = p.line,
        secondaryContainer = p.ground(p.accent),
        onSecondaryContainer = p.tintInk(p.accent),
    )
    val family = when (setup.font) {
        ThemeFont.MONO -> FontFamily.Monospace
        ThemeFont.ROUNDED, ThemeFont.SYSTEM -> FontFamily.Default
    }
    val base = Typography()
    fun TextStyle.f() = copy(fontFamily = family)
    val type = Typography(
        displayLarge = base.displayLarge.f(), displayMedium = base.displayMedium.f(), displaySmall = base.displaySmall.f(),
        headlineLarge = base.headlineLarge.f(), headlineMedium = base.headlineMedium.f(), headlineSmall = base.headlineSmall.f(),
        titleLarge = base.titleLarge.f(), titleMedium = base.titleMedium.f(), titleSmall = base.titleSmall.f(),
        bodyLarge = base.bodyLarge.f(), bodyMedium = base.bodyMedium.f(), bodySmall = base.bodySmall.f(),
        labelLarge = base.labelLarge.f(), labelMedium = base.labelMedium.f(), labelSmall = base.labelSmall.f(),
    )
    val shapes = Shapes(
        extraSmall = p.corner(6), small = p.corner(9), medium = p.corner(12), large = p.corner(16), extraLarge = p.corner(24),
    )
    // The Setup's density: compact is a touch smaller, large a touch bigger, on top of Android's own text size.
    val d = LocalDensity.current
    val scale = when (setup.density) {
        SetupDensity.COMPACT -> 0.94f
        SetupDensity.COMFORTABLE -> 1f
        SetupDensity.LARGE -> 1.15f
    }
    CompositionLocalProvider(LocalPalette provides p, LocalDensity provides Density(d.density, d.fontScale * scale)) {
        MaterialTheme(colorScheme = scheme, typography = type, shapes = shapes, content = content)
    }
}
