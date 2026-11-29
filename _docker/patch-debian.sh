#!/bin/sh
set -eu

# Use only signed Debian indexes from the same snapshot on every build,
# including when an upstream image also ships a third-party apt source.
snapshot=20261129T180000Z
# BuildKit stores downloaded packages in an architecture-specific cache.
rm -f /etc/apt/apt.conf.d/docker-clean
cat > /etc/apt/apt.conf.d/90gg-snapshot <<'EOF'
Dir::Etc::SourceList "/etc/apt/sources.list.d/debian.sources";
Dir::Etc::SourceParts "-";
Acquire::Check-Valid-Until "false";
Acquire::Retries "3";
EOF
sed -i \
    -e "s|http://deb.debian.org/debian-security|https://snapshot.debian.org/archive/debian-security/$snapshot|g" \
    -e "s|http://deb.debian.org/debian|https://snapshot.debian.org/archive/debian/$snapshot|g" \
    /etc/apt/sources.list.d/debian.sources
if [ ! -s /etc/ssl/certs/ca-certificates.crt ]; then
    # node:trixie-slim carries Mozilla roots in Node itself.
    node -p 'require("node:tls").rootCertificates.join("\n")' > /tmp/gg-apt-ca.pem
    chmod 644 /tmp/gg-apt-ca.pem
    echo 'Acquire::https::CaInfo "/tmp/gg-apt-ca.pem";' > /etc/apt/apt.conf.d/91gg-bootstrap-ca
fi
apt-get -o APT::Update::Error-Mode=any update
DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends --with-new-pkgs upgrade
if [ -f /etc/apt/apt.conf.d/91gg-bootstrap-ca ]; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ca-certificates
    rm /etc/apt/apt.conf.d/91gg-bootstrap-ca /tmp/gg-apt-ca.pem
fi
