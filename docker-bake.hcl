variable "IMAGE_PREFIX" {
  default = "ghcr.io/ksv180384/gg-hub"
}
variable "REVISION" {
  default = "local"
}
variable "BUILD_ID" {
  default = "local"
}
variable "CONSTANT_PARTY_CHAT_ENABLED" {
  default = "0"
}

group "default" {
  targets = ["php", "frontend", "socket", "nginx"]
}

target "php-base" {
  dockerfile = "_docker/php/php.dockerfile"
}
target "frontend-base" {
  dockerfile = "_docker/frontend/node.dockerfile"
}
target "node-runtime" {
  inherits = ["frontend-base"]
  target = "node_runtime"
}
target "socket-base" {
  dockerfile = "_docker/socket_server/socket_server.dockerfile"
}
target "nginx-base" {
  dockerfile = "_docker/nginx/nginx.dockerfile"
}

target "release" {
  dockerfile = "_docker/release.dockerfile"
  labels = {
    "org.opencontainers.image.revision" = REVISION
    "ru.gg-hub.build" = BUILD_ID
    "org.opencontainers.image.source" = "https://github.com/${trimprefix(IMAGE_PREFIX, "ghcr.io/")}"
  }
  args = {
    CONSTANT_PARTY_CHAT_ENABLED = CONSTANT_PARTY_CHAT_ENABLED
  }
}
target "php" {
  inherits = ["release"]
  target = "php"
  contexts = { php_base = "target:php-base" }
  tags = ["${IMAGE_PREFIX}/php:sha-${REVISION}"]
}
target "frontend" {
  inherits = ["release"]
  target = "frontend"
  contexts = { frontend_base = "target:frontend-base", node_runtime = "target:node-runtime" }
  tags = ["${IMAGE_PREFIX}/frontend:sha-${REVISION}"]
}
target "socket" {
  inherits = ["release"]
  target = "socket"
  contexts = { socket_base = "target:socket-base" }
  tags = ["${IMAGE_PREFIX}/socket:sha-${REVISION}"]
}
target "nginx" {
  inherits = ["release"]
  target = "nginx"
  contexts = {
    php_base = "target:php-base"
    frontend_base = "target:frontend-base"
    nginx_base = "target:nginx-base"
  }
  tags = ["${IMAGE_PREFIX}/nginx:sha-${REVISION}"]
}
