<p align="center"><a href="https://playvio.nexorallc.co"><img src="site/og.jpg" width="100%" alt="PLAYVIO, the media player for everything you own"></a></p>

<p align="center"><b><a href="https://github.com/maxroorr/playvio/releases/latest/download/PLAYVIO-Setup.exe">Download For Windows</a></b> &nbsp;&nbsp; <b><a href="https://github.com/maxroorr/playvio/releases/latest/download/PLAYVIO-Android.apk">Download For Android</a></b> &nbsp;&nbsp; <b><a href="https://playvio.nexorallc.co">Try It In Your Browser</a></b></p>

PLAYVIO is a free media player for Windows 10 and 11 (64-bit) and Android 8.0 or newer. It plays films, shows, music and streams without codec packs. There are no ads and no account.

| Player With Equalizer | Picture Looks |
|---|---|
| ![Equalizer](site/m/shot-eq.webp) | ![Picture looks](site/m/shot-pic.webp) |

## Features

- **Playback:** MKV, MP4, AVI, MOV, WebM, TS, HEVC, AV1, VP9, MP3, FLAC, Opus and more, decoded on the graphics chip when possible
- **Picture:** seven looks, colour sliders, zoom, rotate, screen shape
- **Sound:** ten band equalizer, night mode, clear dialogue, extra bass, volume up to 200%
- **Subtitles:** SRT, ASS, VTT and built-in tracks, two at once, with timing and style controls
- **Shows:** episodes grouped into seasons, skip intro, next episode, resume
- **Tools:** clips as MP4, GIF or MP3, A-B loop, bookmarks, sleep timer, screenshots, frame steps
- **Windows:** phone remote over Wi-Fi, mini window, picture preview on the timeline
- **Android:** gestures, pop-up player, background music, lock screen controls

## Build

The interface in `ui/` is shared. The Windows app is Electron with a separate `mpv.exe`; the Android app is a small Java shell over libmpv.

**Android:** needs JDK 17, Gradle 8.14 and the Android SDK.

```
tools/android-libs.sh
cd android && gradle assembleRelease
```

**Windows:** run `npm install` in `desktop/`, put an [mpv](https://github.com/zhongfly/mpv-winbuild/releases) `mpv.exe` in `desktop/res/engine/`, then `npx electron .`. The installer script is `build/setup.nsi`.

## Licence

GNU GPL version 3, see [LICENSE](LICENSE). PLAYVIO is built on [mpv](https://mpv.io) and [FFmpeg](https://ffmpeg.org). Other works are listed in [NOTICE.txt](NOTICE.txt). The PLAYVIO name and logo belong to NEXORA LLC.

[Privacy Policy](https://playvio.nexorallc.co/privacy) &nbsp; support@nexorallc.co &nbsp; Made By [NEXORA LLC](https://www.nexorallc.co)
