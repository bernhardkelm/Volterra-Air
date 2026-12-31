# Volterra system image

Builds a flashable A/B system image for the Raspberry Pi 4B with [rpi-image-gen](https://github.com/raspberrypi/rpi-image-gen). Needs Docker on an arm64 machine, for example Docker Desktop on an Apple Silicon Mac. The build runs in a privileged container.

## Update certificate

Updates are signed with your own key, the image contains only the matching certificate. Create both once:

```bash
mkdir -p ~/volterra-keys && chmod 700 ~/volterra-keys
openssl req -x509 -newkey rsa:4096 -days 7300 -subj "/CN=Volterra Air Updates" \
  -keyout ~/volterra-keys/signing.key -out ~/volterra-keys/signing.crt
mkdir -p image/layer/volterra-update.d/customize.overlay/etc/rauc
cp ~/volterra-keys/signing.crt image/layer/volterra-update.d/customize.overlay/etc/rauc/keyring.crt
```

Keep `signing.key` private and back it up: without it, devices with this certificate accept no further updates. `keyring.crt` is ignored by git, the `volterra` build stops without it.

## Build

```bash
image/build.sh volterra
```

`volterra` is the config in `image/config/`: Volterra server and web UI on port 80, OwnTone, RAUC and optional SSH.

The code of the setup hotspot is random and only shown on the LED matrices. For tests without them, build an image with a fixed code:

```bash
image/build.sh volterra -- IGconf_volterra_setup_code=00000000
```

Anyone nearby who knows the code can join the hotspot while setup is open, so do not use such an image permanently.

The app is built from the last commit, not from the working tree. The results are `image/out/volterra.img.zst` and `image/out/volterra.rpi-imager-manifest`.

## Flash

Needs Raspberry Pi Imager 2.0.11 or newer and an SD card of 16 GB or larger.

Open `image/out/volterra.rpi-imager-manifest` with Imager and choose "Volterra Air". Every customisation is optional:

- **Wi-Fi:** without it, use Ethernet or the [Wi-Fi setup](../README.md#wi-fi-setup) on the device.
- **User name and password with SSH:** without them, SSH stays off until it is enabled in the Wi-Fi setup. Names the system already uses, such as `volterra`, `owntone` or `audio`, do not work: the account is not created and SSH stays off. Flash the card again with another name.
- **SSH with public keys only:** passwords are refused. An account created later in the Wi-Fi setup can still log in with its password, all others keep needing a key.
- **Host name:** `volterra` by default, the web UI is at `http://volterra.local`.

## Signed update

```bash
image/bundle/build.sh volterra ~/volterra-keys
```

Packs the last built image as `image/out/volterra-<version>.raucb`. The version is the one the image was built with. It comes from `image/VERSION`, raise it before building an image that should update another one. A device refuses files with another signature and files older than its own version.

### Install an update

Updates are installed by hand over SSH. The device does not confirm an update by itself yet: until you do step 4, the next restart returns to the old version.

1. Copy the file to the device and log in:

   ```bash
   scp image/out/volterra-<version>.raucb <user>@volterra.local:
   ssh <user>@volterra.local
   ```

2. Install it into the other slot and start that slot once:

   ```bash
   sudo rauc install volterra-<version>.raucb
   sudo reboot "0 tryboot"
   ```

3. Log in again and check that the new version is running and works:

   ```bash
   cat /usr/share/volterra/version
   ```

4. Confirm it, so that it also starts after the next restart:

   ```bash
   sudo /usr/lib/volterra/rauc-tryboot set-state "$(sudo /usr/lib/volterra/rauc-tryboot get-current)" good
   rm volterra-<version>.raucb
   ```

## Layout

| Partition | Size | Contents |
|---|---|---|
| 1 | 32 MB | `autoboot.txt`, selects the slot |
| 2, 3 | 256 MB each | Boot files of slot a and b |
| 4, 5 | 2 GB each | Read-only system of slot a and b |
| 6 | 2 GB | Data shared by both slots, plus `/var` of each slot |

An update boots the new slot once with `tryboot`. Only a running slot can be made the default (`/usr/lib/volterra/rauc-tryboot`), so any reboot, crash or hang before that returns to the old slot. The firmware arms the hardware watchdog before the kernel starts (`kernel_watchdog_timeout`).

## Check the slots on the Pi

Connect Ethernet, then log in with the user set in Imager. In this section `slot` stands for `sudo /usr/lib/volterra/rauc-tryboot`.

1. **First boot:** `slot get-current` and `slot get-primary` both print `a`.
2. **Try the other slot:** `sudo reboot "0 tryboot"`. Afterwards `get-current` prints `b` and `get-primary` still prints `a`.
3. **Fallback without confirmation:** `sudo reboot`. Afterwards `get-current` prints `a`.
4. **Confirm:** repeat step 2, run `slot set-state b good`, then `sudo reboot`. Afterwards both print `b`.
5. **Broken slot:** with slot b running, destroy slot a, then try to boot it. The device has to come back on slot b by itself within a few minutes.

   ```bash
   sudo dd if=/dev/zero of=/dev/disk/by-slot/other/system bs=1M count=64 conv=fsync
   sudo reboot "0 tryboot"
   ```

Hardware: `arecord -l` lists `sndrpihifiberry`, `i2cdetect -y 1` shows the matrices at 70, 71 and 72.
