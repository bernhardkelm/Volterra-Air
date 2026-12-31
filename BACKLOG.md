# Backlog

## Open work

- **Wi-Fi after a router restart.** When a login fails while the router starts, NetworkManager can stay offline. The device needs its own retry.
- **Tests with the real board.** Bounce of the knobs, long press, the random setup code on the matrices and the fit of the case.
- **Updates without internet.** Settings only installs updates it downloads from GitHub. Uploading an update file in the web UI would replace the [installation over SSH](image/README.md#install-an-update-by-hand).
- **All Raspberry Pi 4B models.** The 1 GB model is much cheaper and fits the same case. With audio running the system uses about 200 MB. To test: `total_mem=1024` on a larger model, also during an update, then a real 1 GB board. After that, lower the 4 GB in the README.
- **Check again after an update was found.** Settings then only offers to install it, an even newer version shows up after the next nightly check or restart.

## Ideas

Nothing here is promised.

- **Music Assistant instead of OwnTone.** Check whether [Music Assistant](https://www.music-assistant.io), or only its AirPlay sender [airplay-cli](https://github.com/music-assistant/airplay-cli), improves AirPlay and adds Google Cast, Sonos and others. Its [Sendspin Source](https://www.music-assistant.io/plugins/sendspin-source/) plugin already takes a turntable as a live input. To find out: speakers of different systems in sync, delay, volume per speaker, load on a Pi 4 and size of the image.
- **Record recognition.** Identify the record from short clips of the audio input. ShazamKit does not run on Linux, Chromaprint/AcoustID with MusicBrainz works on the Pi for albums.
- **Now playing on speakers and phones.** Pass title, artist, album and artwork on to the speakers. OwnTone reads them from a second FIFO next to the audio pipe, `turntable.pipe.metadata`, as XML items in the Shairport Sync format: `minm` title, `asar` artist, `asal` album, `PICT` artwork as JPEG or PNG (`src/inputs/pipe.c` in OwnTone 29.4). Not tried with a speaker yet.
- **Covers and track lists.** Show them in the web UI. The Apple Music API has both but needs a paid Apple developer account.
- **Listening history.** A page with the recognized records, optionally sent to Last.fm. The Last.fm support in OwnTone skips everything without a track length, so the server has to send them itself.
- **Apple Home or Matter.** Offer the main switch and the zones as accessories, for Siri and automations. HAP-NodeJS could run inside the server.
- **iOS app.** Widgets, shortcuts, a Live Activity and recognition with ShazamKit on the phone. Needs a paid Apple developer account.
- **NFC tags.** Open the controls or start a zone by holding a phone to the case or a record sleeve.
- **Automatic on and off.** Switch on when the needle touches the record and off after some minutes of silence, both based on the level of the audio input.
- **Reminder at the end of a side.** A notification when the input goes silent.
- **Audio input on the main board.** Maybe, for a cheaper device: only the input of the HiFiBerry is used, so a redesigned board with its own ADC chip, such as the PCM1808, could replace it.
