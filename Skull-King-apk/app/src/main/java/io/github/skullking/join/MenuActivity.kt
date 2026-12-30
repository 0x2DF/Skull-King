package io.github.skullking.join

import android.content.Intent
import android.media.AudioManager
import android.os.Bundle
import android.view.View
import android.widget.Button
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

/** The first screen: play alone against bots on this phone, or join a game hosted on the LAN. */
class MenuActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_menu)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        ViewCompat.setOnApplyWindowInsetsListener(findViewById<View>(R.id.root)) { v, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        findViewById<Button>(R.id.single_player).setOnClickListener {
            startActivity(GameActivity.soloIntent(this))
        }
        findViewById<Button>(R.id.lan).setOnClickListener {
            startActivity(Intent(this, MainActivity::class.java))
        }
        findViewById<Button>(R.id.how_to_play).setOnClickListener {
            startActivity(GameActivity.lessonIntent(this))
        }
        volumeControlStream = AudioManager.STREAM_MUSIC
    }

    override fun onStart() {
        super.onStart()
        MenuMusic.enter(this)
    }

    override fun onStop() {
        MenuMusic.leave()
        super.onStop()
    }
}
