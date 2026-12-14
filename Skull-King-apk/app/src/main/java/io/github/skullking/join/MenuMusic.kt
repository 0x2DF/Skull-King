package io.github.skullking.join

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer

/**
 * The intro, looping while one of the native menus is on screen. The game page plays its own music.
 * The file is the one bundled with that page; a build made without it is quiet.
 */
object MenuMusic {
    private const val TRACK = "solo/audio/intro.mp3"
    private const val PREFS = "sound"
    private const val VOLUME = 0.35f

    private var player: MediaPlayer? = null

    /** Menus on screen. The next one starts before the last one stops, so the music carries on. */
    private var shown = 0

    fun enter(context: Context) {
        shown++
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("on", true)) return
        if (player == null) player = create(context.applicationContext)
        player?.start()
    }

    fun leave() {
        if (--shown == 0) player?.pause()
    }

    /** Called from the game page, which is never on screen at the same time as a menu. */
    fun setSoundOn(context: Context, on: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).apply()
    }

    private fun create(context: Context): MediaPlayer? {
        val player = MediaPlayer()
        return runCatching {
            player.setAudioAttributes(
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build(),
            )
            context.assets.openFd(TRACK).use {
                player.setDataSource(it.fileDescriptor, it.startOffset, it.length)
            }
            player.isLooping = true
            player.setVolume(VOLUME, VOLUME)
            player.prepare()
            player
        }.onFailure { player.release() }.getOrNull()
    }
}
