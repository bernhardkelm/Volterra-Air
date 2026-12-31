# Volterra system image

Builds a flashable A/B system image for the Raspberry Pi 4B with [rpi-image-gen](https://github.com/raspberrypi/rpi-image-gen). Needs Docker on an arm64 machine, for example Docker Desktop on an Apple Silicon Mac. The build runs in a privileged container.

## Update certificate

Updates are signed with your own key, the image contains only the matching certificate. Create both once:

```bash
mkdir -p ~/volterra-keys && chmod 700 ~/volterra-keys
openssl req -x509 -newkey rsa:4096 -nodes -days 7300 -subj "/CN=Volterra Air Updates" \
  -keyout ~/volterra-keys/signing.key -out ~/volterra-keys/signing.crt
mkdir -p image/layer/volterra-update.d/customize.overlay/etc/rauc
cp ~/volterra-keys/signing.crt image/layer/volterra-update.d/customize.overlay/etc/rauc/keyring.crt
```

Keep `signing.key` private and back it up: devices with this certificate only accept updates signed with it. An image with your own certificate therefore refuses the published updates. The key has no passphrase because the build cannot ask for one. `keyring.crt` is ignored by git, the `volterra` build stops without it.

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

### Install an update by hand

Normally the device updates itself in [Settings](../README.md#updates). Over SSH it also works without internet and with your own files.

1. Copy the file to the device and log in:

   ```bash
   scp image/out/volterra-<version>.raucb <user>@volterra.local:
   ssh <user>@volterra.local
   ```

2. Install it into the other slot and start that slot once:

   ```bash
   rauc install volterra-<version>.raucb
   sudo reboot "0 tryboot"
   ```

3. Wait up to about 5 minutes for the [update check](#update-check), then log in again and read the result:

   ```bash
   cat /usr/share/volterra/version
   sudo journalctl -u volterra-update-check
   rm volterra-<version>.raucb
   ```

## Releases

GitHub builds and publishes images and updates with `.github/workflows/build.yml`. After each push it reads `image/VERSION`. If that version has no release yet and all checks pass, it becomes the release `v<version>`:

| Version | Published from | Offered to |
|---|---|---|
| Final, such as `0.3.0` | `main` | All devices |
| With a suffix, such as `0.3.0-rc.1` | Any branch, as a pre-release | Devices with **Offer Test Versions** switched on |

| File | For |
|---|---|
| `volterra-<version>.rpi-imager-manifest` | Flashing with Imager, which downloads the image itself |
| `volterra-<version>.img.zst` | The image |
| `volterra-<version>.raucb` | The signed update |
| `owntone-<version>.tar.xz` | Source of the included OwnTone, required by [its licence](owntone/README.md#licence) |

Published images use a random hotspot code, which is only shown on the matrices.

The workflow needs the key and the certificate from [above](#update-certificate), stored once in the repository:

```bash
gh secret set UPDATE_SIGNING_KEY < ~/volterra-keys/signing.key
gh variable set UPDATE_CERTIFICATE < ~/volterra-keys/signing.crt
```

A fork uses its own key and its own [release address](../docs/configuration.md#environment-variables).

## Layout

| Partition | Size | Contents |
|---|---|---|
| 1 | 32 MB | `autoboot.txt`, selects the slot |
| 2, 3 | 256 MB each | Boot files of slot a and b |
| 4, 5 | 2 GB each | Read-only system of slot a and b |
| 6 | 2 GB | Data shared by both slots, plus `/var` of each slot |

An update boots the new slot once with `tryboot`. Only a running slot can be made the default (`/usr/lib/volterra/rauc-tryboot`), so any reboot, crash or hang before that returns to the old slot. The firmware arms the hardware watchdog before the kernel starts (`kernel_watchdog_timeout`).

## Update check

When the running slot is not the default, `volterra-update-check.service` tests it every 10 seconds:

- The server answers and reports the version of the slot.
- The server has been running for 90 seconds without a restart.
- OwnTone is connected.
- The web UI is served.
- After an update from Settings: the matrices and the network work, if they did before the restart.

Three good results in a row make the slot the default. Without them, the device restarts into the old slot after about 5 minutes. This also applies to a slot started by hand with `sudo reboot "0 tryboot"`.

## Check the slots on the Pi

Connect Ethernet, then log in with the user set in Imager. In this section `slot` stands for `sudo /usr/lib/volterra/rauc-tryboot`.

1. **First boot:** `slot get-current` and `slot get-primary` both print `a`.
2. **Fallback without confirmation:** `sudo reboot "0 tryboot"`, then log in and run `sudo systemctl stop volterra-update-check` right away. `get-current` prints `b` and `get-primary` still prints `a`. If both print `b`, the check was faster: repeat this step, with a and b swapped from here on. After `sudo reboot`, `get-current` prints `a` again.
3. **Confirmation:** `sudo reboot "0 tryboot"` and wait until `sudo journalctl -u volterra-update-check` says that the version is the default. Both print `b`, also after `sudo reboot`.
4. **Broken slot:** with slot b running, destroy slot a, then try to boot it. The device has to come back on slot b by itself within a few minutes.

   ```bash
   sudo dd if=/dev/zero of=/dev/disk/by-slot/other/system bs=1M count=64 conv=fsync
   sudo reboot "0 tryboot"
   ```

Hardware: `arecord -l` lists `sndrpihifiberry`, `i2cdetect -y 1` shows the matrices at 70, 71 and 72.
