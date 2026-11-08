#!/bin/bash
# Instala ACE-Step 1.5 (acestep.cpp, Metal) para ArtisanMusic.
# Los modelos quedan en Application Support, fuera del repositorio.
set -euo pipefail

HOME_DIR="${HOME}/Library/Application Support/Capzule Desktop/artisan"
MODELS="${HOME_DIR}/models"
SRC="${HOME_DIR}/acestep.cpp"
LOG="${HOME_DIR}/install.log"
REPO="https://huggingface.co/Serveurperso/ACE-Step-1.5-GGUF/resolve/main"

mkdir -p "$MODELS" "${HOME_DIR}/songs"
exec > >(tee -a "$LOG") 2>&1
echo "[artisan] $(date '+%Y-%m-%d %H:%M:%S') inicio"

if ! command -v cmake >/dev/null 2>&1; then
  echo "[artisan] instalando cmake"
  brew install cmake
fi

if [ ! -d "$SRC/.git" ]; then
  echo "[artisan] clonando acestep.cpp"
  git clone --recurse-submodules --depth 1 https://github.com/ServeurpersoCom/acestep.cpp.git "$SRC"
fi

if [ ! -x "$SRC/build/ace-lm" ] && [ ! -x "$SRC/build/bin/ace-lm" ]; then
  echo "[artisan] compilando con Metal"
  (cd "$SRC" && ./buildcpu.sh)
fi

download() {
  local file="$1"
  local dest="$MODELS/$file"
  if [ -s "$dest" ]; then
    echo "[OK] $file"
    return
  fi
  echo "[Download] $file"
  curl -L --fail --retry 5 --retry-all-errors --retry-delay 2 -o "$dest.part" "$REPO/$file"
  mv "$dest.part" "$dest"
}

download vae-BF16.gguf
download Qwen3-Embedding-0.6B-Q8_0.gguf
download acestep-5Hz-lm-0.6B-Q8_0.gguf
download acestep-v15-turbo-Q6_K.gguf

echo "ENGINE_READY"
