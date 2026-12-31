# Backlog

Feature ideas for Volterra Air, roughly ordered by how well they fit a headless line-in box.
Specifics marked *unverified* still need checking against the code or Apple's current terms
before building on them.

---

## Open work

- **Updates from the web UI.** Check for a new version, install it and show the progress. After the
  restart the device checks itself and confirms the update, or returns to the old version. Until
  then updates are [installed by hand](image/README.md#install-an-update).
- **Ready-made downloads** of image and updates, built on GitHub.
- **Wi-Fi after a router restart.** After a failed login at a bad moment, NetworkManager can stay
  offline and needs a retry.
- **Tests with the real board:** bounce of the knobs, long press, random setup code on the matrices,
  fit of the case.

---

## 1. Record recognition + "Now Playing" on iPhone and HomePods

The most fun one. Identify the record that is spinning and show it everywhere AirPlay shows metadata.

- **Recognition.** The turntable audio already reaches the Pi via `arecord`, so a short clip can be
  fingerprinted every so often.
  - ShazamKit (Apple's recognition SDK) runs on iOS/macOS/Android, **not Linux**. Options:
    - a small companion iOS app (see idea 3), or
    - on the Pi: Chromaprint/AcoustID + MusicBrainz. Works well for albums.
- **Metadata.** The Apple Music API is plain REST that the Pi can call directly (needs the developer
  account). It gives cover art, album, year and track list.
- **Display.** **Verified in the OwnTone 29.3 source** (`src/inputs/pipe.c`): for a pipe input,
  OwnTone also reads a companion FIFO named `<pipe>.metadata` (here:
  `turntable.pipe.metadata`) in the Shairport Sync metadata format: title, artist, album, progress,
  volume and artwork (picture). Writing to it should put the current record in Control Center, on
  the HomePod and on the lock screen. Exact field codes still need checking (`minm`/`asar`/`asal`/`PICT`).
- **Extras.**
  - Scrobble vinyl to Last.fm. The current OwnTone build already includes LastFM
    (`/api/config` → `buildoptions`).
  - A "listening history" page in the web UI.

## 2. Home app integration (HomeKit or Matter)

- Expose Volterra as an accessory: master on/off, a volume per zone, maybe "zone on" switches.
- Implementation: HAP-NodeJS (the library behind Homebridge) inside the Node server, or as a Matter
  device. Neither needs the developer account; Apple's MFi program only matters for selling
  certified hardware *(unverified: confirm current terms)*.
- What you get: Siri ("Hey Siri, turn on the turntable in the kitchen"), automations ("when I get
  home…"), and control from the Home app.
- Fits the "no app" philosophy, since the Home app is already on the phone.

## 3. Companion iOS app

This is where the developer account really pays off.

- **Live Activity / Dynamic Island:** "Now spinning: Side A, Track 3" plus active zones, pushed from
  the Pi via APNs.
- **Widgets and App Intents / Shortcuts:** e.g. "Start vinyl in Living Room".
- **NFC tag in the case:** tap the phone to open the controls (App Clip), or tap a record sleeve to
  start a zone preset.
- **ShazamKit on the phone:** solves the recognition-on-Linux problem from idea 1.

## 4. Smaller touches

- **Auto-start / auto-stop:** detect the needle drop (an audio level threshold on the capture) and
  switch master on automatically. Switch off after N minutes of silence (side finished).
- **Side-end reminder:** a push notification ("Side A is done") when silence is detected.
- **Album art:** show it in the web UI from the Apple Music API. A crude version could even become a
  colour-free "mood" animation on the 8×8 LEDs.
