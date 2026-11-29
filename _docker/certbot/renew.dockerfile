FROM docker:29.10.1-cli@sha256:4e60c31615e83523afbb59773b25d055c0da9edcd5f80a4c6a6eebad49de1a25 AS docker_cli
FROM certbot/dns-cloudflare:v5.10.0@sha256:6d5e1e84f687ce81786c97cbeccb9dda94d86bbb29a81dbb85527bd68008d77d

COPY --from=docker_cli /usr/local/bin/docker /usr/local/bin/docker
COPY --chmod=755 _docker/certbot/init-cert-webroot.sh /scripts/init-cert-webroot.sh
ENV DEPLOY_HOOK="docker exec gg-nginx-container nginx -s reload"
