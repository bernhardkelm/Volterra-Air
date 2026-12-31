FROM debian:trixie-slim
ARG RIG_COMMIT
ARG BUILDER_UID=1000
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl git sudo
RUN git clone -q https://github.com/raspberrypi/rpi-image-gen.git /opt/rpi-image-gen \
  && git -C /opt/rpi-image-gen checkout -q "$RIG_COMMIT" \
  && /opt/rpi-image-gen/install_deps.sh
RUN useradd -m -u "$BUILDER_UID" -s /bin/bash builder \
  && usermod --add-subuids 100000-165535 --add-subgids 100000-165535 builder \
  && chown -R builder: /opt/rpi-image-gen \
  && install -d -o builder -g builder /work
USER builder
WORKDIR /opt/rpi-image-gen
