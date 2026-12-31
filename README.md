![Volterra Air](designs/logo-collection/volterra-air-banner-dark-1920.png)

# Volterra Air

AirPlay for your turntable, with real knobs.

> [!WARNING]
> **Work in progress.** Volterra Air is still very much in testing and will be finished over the coming months. The software and the system image run on a Raspberry Pi, but the hardware is partially untested: the main board and the case have not been built yet. Do not order or print parts unless you are ready to fix things yourself. Anything can still change, including settings, API and image layout.

Volterra Air is a box that sits next to a turntable and streams it to AirPlay 2 speakers in up to three zones. Every zone has a knob for its volume and a small LED matrix. There is no app to install, no account and no cloud. A web UI on the device covers the setup and everything the knobs cannot do.

- **Physical controls:** one knob for everything, one per zone
- **Lossless:** 16-bit/44.1 kHz ALAC from the input to the speaker
- **Local:** runs entirely in your own network
- **Reproducible:** firmware, system image, board and case are in this repository

## What you need

| Part | Details |
|---|---|
| Raspberry Pi 4B | 4 GB RAM |
| HiFiBerry DAC+ ADC | Audio input |
| 4 rotary encoders | With push button, Alps EC11E15244B2 on the main board |
| 3 LED matrices | Adafruit 1080, 8×8 with HT16K33 backpack |
| SD card | 16 GB or larger |
| Main board and case | See [docs/hardware.md](docs/hardware.md), a breadboard works too |

The input takes **line level only**. A turntable without a built-in phono preamp needs an external one.

## Install

There are two ways to run Volterra Air:

| | Ready-made image | [Manual setup](docs/manual-setup.md) |
|---|---|---|
| For | Using the device | Developing on the Pi |
| System | Read-only, two slots for updates that can fall back | Raspberry Pi OS, managed by you |
| Includes | Volterra, OwnTone, HiFiBerry and I2C settings | Everything is installed step by step |
| Web UI | `http://volterra.local` | `http://volterra.local:3000` |

For the image you need [Raspberry Pi Imager](https://www.raspberrypi.com/software/) 2.0.11 or newer.

1. Download the file ending in `.rpi-imager-manifest` from the [releases page](https://github.com/bernhardkelm/Volterra-Air/releases).
2. Open it with Imager and choose "Volterra Air". Imager downloads the image itself.
3. Set Wi-Fi, host name and an SSH user if you want them, all of them are optional. The user name must not be `volterra`. [More about these settings](image/README.md#flash)
4. Flash the card, start the Pi and open `http://volterra.local`.

You can also [build the image yourself](image/README.md#build). It then only accepts updates signed with your own key.

### Wi-Fi setup

Without Ethernet and without a saved network, the device opens the Wi-Fi `Volterra Setup` after the start. An 8-digit code scrolls across the matrices. It is shown nowhere else, so without matrices use Ethernet or set the Wi-Fi in Imager.

1. Join `Volterra Setup` with a phone, the code is the password. The setup page opens by itself, otherwise open `http://10.42.0.1`.
2. Choose the network, then enter its password and check the country on the next screen. "SSH login" there is optional, it creates an account with administrator rights.
3. The hotspot closes and the matrices show the result. Check mark: connected, open `http://volterra.local` in your own Wi-Fi. Cross: join `Volterra Setup` again, the code is the same and the page shows the reason.

To change the Wi-Fi later, hold the main knob for 5 seconds. Holding it again cancels the setup, and so does plugging in a cable. If a network is saved, setup also ends after 15 minutes without a phone. A network that only disappears for a while, for example when the router restarts, never opens the hotspot.

### Zone setup

A new device has no zones, so the web UI starts with the zone setup:

1. Switch off the speakers that should never play, for example a laptop or a TV.
2. Choose one to three zones. Each one gets a knob and a display.
3. Change the names and icons if you like.
4. Assign the speakers. A speaker named like a zone is already in it.

On a phone, the last screen shows how to put Volterra on the home screen. **Settings → Zones → Change** opens the same steps again.

## Use

| Knob | Turn | Push |
|---|---|---|
| Main | Master volume | Everything on or off, push twice to search for speakers again, hold 5 seconds for the Wi-Fi setup |
| Zone 1 to 3 | Volume of the zone | Zone on or off |

Switching the main knob off silences every zone but keeps their own on/off setting. Switching it on again brings back exactly the zones that were playing.

A matrix shows an animation while its zone plays, a bar while the volume changes and the icon of the zone while it is off. The web UI has an editor for your own animations and icons.

**Settings** also has:

| Button | What it does |
|---|---|
| Restart, Shut Down | Restarts or powers off the Pi safely |
| Reset | Deletes zones, icons, hidden speakers, volumes, brightness and update settings, then opens the zone setup. Wi-Fi and your own animations stay |
| Advanced → Offer Test Versions | Also offers versions such as `0.3.0-rc.1` as updates, off by default |
| Advanced → Audio Server and Discovery | Restarts OwnTone and searches for speakers again, takes about 16 seconds |

## Updates

The ready-made image updates itself in **Settings → Software**. It asks GitHub for a new version once a day, at 4:00 or soon after the next start, and the web UI then shows a notice.

**Automatic Updates at 4:00** is on by default. The device then also installs the new version and restarts into it, but only while the main switch is off or all zones are muted. While music can play, it waits for the next night. With automatic updates turned off, it only looks for updates when you ask.

To update right away:

1. **Check for Updates** looks for a newer version.
2. **Install** downloads it and installs it next to the running system. Music keeps playing.
3. **Restart Now** starts the new version, the music stops for about a minute. Any other restart stays on the old version.

After the restart the device checks itself. If the new version does not work, it returns to the old one and Settings says so. Zones and your own animations stay in both cases.

An update replaces the whole system, including Debian and OwnTone. There is no fixed schedule: new images come with normal releases, plus an extra one for a serious security hole.

## Speakers

- **HomePod stereo pairs** appear as two speakers. Put both into the zone, they split the stereo signal themselves.
- **Apple TV** is not supported, it needs a pairing that Volterra Air does not implement.
- **Sleeping speakers** can be missing from the list, they come back when they wake up.
- **No sound, but the zones look fine:** see [Playback fails with 403](docs/manual-setup.md#playback-fails-with-403).

## Security

Volterra Air is made for a trusted home network. **The web UI and the API have no login**, so everyone in your network can control the device. Never make it reachable from the internet.

- **Other websites** cannot control it through your browser: requests with a foreign `Host` or `Origin` are rejected. [Details](docs/configuration.md#access-rules)
- **Wi-Fi and SSH** can only be changed in setup mode, holding the knob on the device replaces a login. While setup mode is active, every client that reaches the device can use the setup page.
- **SSH** is off until you enable it in Imager or in the Wi-Fi setup. Root cannot log in.
- **OwnTone** answers only requests from the device itself.
- **Updates** must be signed, and a device refuses versions older than its own. There is no login, so everyone in your network can start one.

The last four describe the ready-made image. For the manual setup see [Security of the manual setup](docs/manual-setup.md#security).

## Documentation

| | |
|---|---|
| [docs/hardware.md](docs/hardware.md) | Main board, case, wiring, hardware tests |
| [docs/manual-setup.md](docs/manual-setup.md) | Raspberry Pi OS, OwnTone, audio input and service, step by step |
| [docs/configuration.md](docs/configuration.md) | Environment variables, data files, API |
| [image/README.md](image/README.md) | Building the image, releases, updates by hand, partitions |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Development setup and rules |
| [BACKLOG.md](BACKLOG.md) | Ideas and open work |

## License

| Part | License |
|---|---|
| Code: `firmware/`, `image/`, `scripts/` and the scripts in `hardware/` | [MIT](LICENSE) |
| Board and case in `hardware/`, logos in `designs/` | [CC BY-NC 4.0](LICENSE-CC-BY-NC-4.0.txt), non-commercial use only |

The image also contains third-party software under its own licenses, such as [OwnTone](image/owntone/README.md#licence) under the GPL.
