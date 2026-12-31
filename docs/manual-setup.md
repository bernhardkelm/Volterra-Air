# Manual setup

Runs Volterra Air on a normal Raspberry Pi OS, for developing on the Pi. If you only want to use the device, take the [ready-made image](../README.md#install), it contains all of this. The Wi-Fi setup with its hotspot and the updates only exist in the image.

## 1. Raspberry Pi OS

Flash Raspberry Pi OS Lite 64-bit (Trixie, Bookworm also works) with Raspberry Pi Imager. Set the user name to `volterra`, the service and the paths below expect it. Enable SSH there too, it is off by default.

```bash
sudo apt update && sudo apt full-upgrade -y
sudo apt install -y git i2c-tools build-essential gpiod jq
sudo usermod -aG i2c,gpio,audio volterra
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
```

Enable I2C with `sudo raspi-config` under **Interface Options → I2C**.

For the HiFiBerry, add this line to `/boot/firmware/config.txt`, comment out `dtparam=audio=on` if it is there, and restart:

```ini
dtoverlay=hifiberry-dacplusadc
```

`arecord -l` then lists `snd_rpi_hifiberry_dacplusadc`.

## 2. OwnTone

[OwnTone](https://owntone.github.io/owntone-server/) sends the audio to the speakers. It is not in the Debian repositories, so build it from source. Use 29.4 or newer.

```bash
sudo apt-get install -y build-essential git autotools-dev autoconf automake libtool \
  gettext gawk gperf bison flex libconfuse-dev libunistring-dev libsqlite3-dev \
  libavcodec-dev libavformat-dev libavfilter-dev libswscale-dev libavutil-dev \
  libasound2-dev libxml2-dev libgcrypt20-dev libavahi-client-dev zlib1g-dev \
  libevent-dev libplist-dev libsodium-dev libjson-c-dev libwebsockets-dev \
  libcurl4-openssl-dev libprotobuf-c-dev

wget https://github.com/owntone/owntone-server/releases/download/29.4/owntone-29.4.tar.xz
tar xJf owntone-29.4.tar.xz && cd owntone-29.4
autoreconf -i
./configure --prefix=/usr --sysconfdir=/etc --localstatedir=/var --enable-install-user
make
sudo make install
```

`--enable-install-user` creates the `owntone` user and installs the service. `--disable-webinterface` leaves out OwnTone's own web UI.

To upgrade, build the new release the same way, then run `sudo systemctl daemon-reload && sudo systemctl restart owntone`. An existing `/etc/owntone.conf` is kept.

## 3. Audio input

```
Turntable → phono preamp → HiFiBerry DAC+ ADC → named pipe → OwnTone → AirPlay
```

The server records with `arecord` and writes into the pipe. OwnTone plays the pipe as soon as something arrives. Create the directory for it and let OwnTone's user reach it, home directories are closed to others by default:

```bash
mkdir -p /home/volterra/music
chmod o+x /home/volterra
```

Then set these in `/etc/owntone.conf`:

| Section | Setting |
|---|---|
| `general` | `trusted_networks = { "localhost" }` |
| `library` | `directories = { "/home/volterra/music" }` |
| `library` | `pipe_autostart = true` |
| `mpd` | `port = 0` |

```bash
sudo systemctl enable --now owntone
sudo systemctl restart owntone
curl -s http://localhost:3689/api/player | jq .
```

To move the pipe, change `AUDIO_PIPE_PATH` in `.env.local` and `FIFO_DIR` in `scripts/install.sh`, then run `make install` again. The service may only write to that directory.

## 4. Volterra Air

```bash
cd ~ && git clone https://github.com/bernhardkelm/Volterra-Air.git
cd Volterra-Air && make install
```

This installs the dependencies, builds everything, installs the `volterra-core` service and starts it now and on every boot. Open `http://volterra.local:3000`.

`make install` must run as `volterra` from `/home/volterra/Volterra-Air`. It also installs:

- the Avahi advertisement, which takes its port from `SERVER_PORT`, so run `make install` again after changing it
- the OwnTone drop-in described in [Speakers are missing](#speakers-are-missing)
- a polkit rule that lets `volterra` restart OwnTone, reboot and power off without a password, for the buttons in the settings

The service sees a read-only file system except for `firmware/data/` and `/home/volterra/music`, and only the GPIO, I2C and ALSA devices. It restarts by itself after a crash. When it stops, it switches the speakers and the matrices off and saves its state.

## Daily commands

```bash
make logs              # follow the log
make stop              # stop the service
make start
make restart
make dev               # hot reload, starts the service again on exit
make resync-speakers   # search for speakers again
```

These use `sudo`. To run them without a password, add this with `sudo visudo -f /etc/sudoers.d/volterra`:

```
volterra ALL=(ALL) NOPASSWD: /bin/systemctl start volterra-core, /bin/systemctl stop volterra-core, /bin/systemctl restart volterra-core, /bin/systemctl restart avahi-daemon
```

## Security

- **OwnTone** listens in the whole network by default and accepts control without a password. The settings `trusted_networks` and `port = 0` from step 3 close that.
- **SSH:** use a strong password or only keys, the `volterra` user may use `sudo`.
- **System updates** are up to you.

## Problems

### Speakers are missing

After a boot, OwnTone can miss all speakers and list only "Computer": it starts its search before it can process the answers. Seen with 29.1.1, the release notes up to 29.4 mention no fix. `make install` therefore adds `avahi-resync.conf`, which restarts `avahi-daemon` 10 seconds after OwnTone has started.

If speakers are missing later, run `make resync-speakers`. HomePods and Apple TVs do not answer while they sleep, they come back when they wake up.

### Playback fails with 403

The zones look fine, but nothing plays and the OwnTone log says:

```
airplay: Response to GET /info from 'Kitchen' was negative, aborting (403 Forbidden)
 player: The AirPlay 2 device 'Kitchen' failed to activate
```

- **OwnTone 29.3 or older:** HomePod OS 27 refuses it, upgrade to 29.4. A `user_agent` line in the `general` section, which older versions needed, can go afterwards.
- **OwnTone 29.4 or newer:** open the Home app, **Home Settings → Speakers & TVs → Allow Speaker & TV Access**, and choose "Anyone on the Same Network".

### OwnTone does not play the input

If `/var/log/owntone.log` says `Skipping library directory /home/volterra/music, could not dereference: Permission denied`, the `chmod` from step 3 is missing. Restart OwnTone afterwards.
