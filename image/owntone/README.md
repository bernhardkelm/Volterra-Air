# OwnTone package

Builds [OwnTone](https://github.com/owntone/owntone-server) 29.4 as an arm64 `.deb` for Debian 13
Trixie and Raspberry Pi OS Trixie. The package is installed into the Volterra Air system image.

## Build

Needs Docker with arm64 containers.

```bash
image/owntone/build.sh
```

The path of the finished package in `image/owntone/out/` is the only output on stdout. A second run
with unchanged inputs reuses that package; delete `out/` to force a build. `JOBS` sets the number of
compile jobs (default 4).

## Source

| | |
|---|---|
| Archive | <https://github.com/owntone/owntone-server/releases/download/29.4/owntone-29.4.tar.xz> |
| SHA-256 | `124f22ede1ab6c5ee256feb4b3a75443e1c15e447829632befe309db2a3bed8c` |
| Changes | none, the source is built unpatched with the recipe in this directory |

The checksum was taken from a download of the release archive. It pins the file, it does not prove
who published it.

The build image is pinned by digest and the build dependencies come from a fixed
[snapshot.debian.org](https://snapshot.debian.org) date, so the same inputs give the same package.

To move to a new release, change the version in `debian/changelog`, the checksum in `build.sh` and
the version in this file, `debian/copyright` and `owntone.conf`. To pick up newer build
dependencies, change `BUILD_IMAGE` and `SNAPSHOT` in `build.sh` together.

## What differs from an upstream build

- No web interface, Spotify, PulseAudio, PipeWire or Chromecast. The JSON API, WebSocket
  notifications, AirPlay 1 and 2, ALSA and the pipe input are included.
- `owntone.conf` becomes `/etc/owntone.conf`. The API only answers requests from localhost,
  the WebSocket listens on the loopback interface only and MPD is off.
- The database is in `/var/lib/owntone`, the caches in `/var/cache/owntone`. Each system slot
  has its own, so a rollback never meets a database written by a newer version. Zones, volumes and
  speaker assignments live in the Volterra server's own state.
- Log output goes to the journal (`journalctl -u owntone`). OwnTone cannot turn its log file off, so
  a 1 MB tmpfs, visible only to the service, holds it.

## Music directory

`/run/volterra/music` must exist before OwnTone starts and must not be removed while it runs.
OwnTone watches the directory with inotify: a FIFO created in it later is picked up at once, a
missing or recreated directory only after `PUT /api/update` or a restart.

## Licence

OwnTone is licensed under GPL-2.0-or-later, some of its files under MIT and BSD licences. The package
installs the texts as `/usr/share/doc/owntone/copyright` and `COPYING.gz`. Whoever passes on the
package or an image containing it also has to provide the source: the archive above plus this
directory.
