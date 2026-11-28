#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/web/static/wasm"
mkdir -p "${OUT_DIR}"

ENABLE_CHEATS="${ENABLE_CHEATS:-0}"
ENABLE_LOCAL_MULTIPLAYER="${ENABLE_LOCAL_MULTIPLAYER:-0}"
ENABLE_LOAD_SAVE="${ENABLE_LOAD_SAVE:-0}"
ENABLE_INGAME_HIGHSCORES="${ENABLE_INGAME_HIGHSCORES:-0}"

if [ "${1:-}" = "--local" ]; then
    EMSDK_DIR="${EMSDK_DIR:-/home/antigravity/emsdk}"
    if [ -f "${EMSDK_DIR}/emsdk_env.sh" ]; then
        # shellcheck disable=SC1091
        source "${EMSDK_DIR}/emsdk_env.sh"
    fi
    if ! command -v emcmake >/dev/null 2>&1; then
        echo "Error: emcmake not found. Set EMSDK_DIR or run without --local to build in Docker." >&2
        exit 1
    fi
    BUILD_DIR="${ROOT_DIR}/build-wasm"
    ENABLE_CHEATS="${ENABLE_CHEATS}" \
    ENABLE_LOCAL_MULTIPLAYER="${ENABLE_LOCAL_MULTIPLAYER}" \
    ENABLE_LOAD_SAVE="${ENABLE_LOAD_SAVE}" \
    ENABLE_INGAME_HIGHSCORES="${ENABLE_INGAME_HIGHSCORES}" \
        emcmake cmake -S "${ROOT_DIR}" -B "${BUILD_DIR}" -DCMAKE_BUILD_TYPE=Release
    cmake --build "${BUILD_DIR}" --target CGeniusExe -j"$(nproc)"
else
    DOCKER_ARGS=(
        -f "${ROOT_DIR}/Dockerfile.wasm"
        --target wasm-artifacts
        --build-arg "ENABLE_CHEATS=${ENABLE_CHEATS}"
        --build-arg "ENABLE_LOCAL_MULTIPLAYER=${ENABLE_LOCAL_MULTIPLAYER}"
        --build-arg "ENABLE_LOAD_SAVE=${ENABLE_LOAD_SAVE}"
        --build-arg "ENABLE_INGAME_HIGHSCORES=${ENABLE_INGAME_HIGHSCORES}"
        --output "type=local,dest=${OUT_DIR}"
    )
    if [ -n "${SSL_CERT_FILE:-}" ] && [ -f "${SSL_CERT_FILE}" ]; then
        DOCKER_ARGS+=(--secret "id=extra_ca,src=${SSL_CERT_FILE}")
    elif [ -f /etc/ssl/certs/ca-certificates.crt ]; then
        DOCKER_ARGS+=(--secret "id=extra_ca,src=/etc/ssl/certs/ca-certificates.crt")
    fi

    docker build "${DOCKER_ARGS[@]}" "${ROOT_DIR}"
fi

echo "WASM build complete (ENABLE_CHEATS=${ENABLE_CHEATS}, ENABLE_LOCAL_MULTIPLAYER=${ENABLE_LOCAL_MULTIPLAYER}, ENABLE_LOAD_SAVE=${ENABLE_LOAD_SAVE}, ENABLE_INGAME_HIGHSCORES=${ENABLE_INGAME_HIGHSCORES}):"
ls -lh "${OUT_DIR}/cgenius.js" "${OUT_DIR}/cgenius.wasm"
