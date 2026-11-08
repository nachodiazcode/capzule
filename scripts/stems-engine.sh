#!/bin/bash
# Motor de separación para Capzule: binario firmado de stems.cpp (Metal) y HTDemucs de 6 pistas.
# STEMS_HOME apunta a ~/Library/Application Support/Capzule Desktop/stems
set -euo pipefail

HOME_DIR="${STEMS_HOME:?Falta STEMS_HOME}"
ZIP_NAME="stems-v0.1.6-macos-universal.zip"
ZIP_SHA="4294aceff96b4bc62febcec29c4fcdecfb924b63a72a92ee5d31c94b24a35e56"
MODEL_NAME="htdemucs_6s-27M-v1.0-F32.gguf"
MODEL_BYTES=109708256
VOCAL_NAME="mel_band_roformer_kim-0.2B-v1.0-F16.gguf"
VOCAL_BYTES=456987072
VOCAL_SHA="096e097b66367654c9b909979a55cf873a7a4d784f4599d4754ff420492ee139"
RUNTIME="$HOME_DIR/runtime"
MODELS="$HOME_DIR/models"
ZIP_URL="https://github.com/betweentwomidnights/stems.cpp/releases/download/v0.1.6/$ZIP_NAME"
MODEL_URL="https://huggingface.co/thepatch/htdemucs-GGUF/resolve/main/$MODEL_NAME"
VOCAL_URL="https://huggingface.co/thepatch/mel-band-roformer-kim-GGUF/resolve/main/$VOCAL_NAME"

mkdir -p "$RUNTIME" "$MODELS"
say() { echo "[stems-install] $*"; }

fetch() {
  local url="$1" dest="$2" part="$2.part"
  if [ -s "$dest" ]; then return 0; fi
  say "Descargando $(basename "$dest")"
  if [ -f "$part" ]; then
    curl -fL --retry 5 --retry-delay 2 -A "Capzule/0.8" -C - -o "$part" "$url"
  else
    curl -fL --retry 5 --retry-delay 2 -A "Capzule/0.8" -o "$part" "$url"
  fi
  mv "$part" "$dest"
}

split=$(find "$RUNTIME" -name stems-split -type f -print -quit || true)
if [ -z "$split" ]; then
  zip="$HOME_DIR/$ZIP_NAME"
  fetch "$ZIP_URL" "$zip"
  actual=$(shasum -a 256 "$zip" | awk '{print $1}')
  if [ "$actual" != "$ZIP_SHA" ]; then
    rm -f "$zip"
    echo "El paquete de stems.cpp no coincide con la suma publicada" >&2
    exit 1
  fi
  say "Instalando el programa"
  unzip -qo "$zip" -d "$RUNTIME"
  rm -f "$zip"
  find "$RUNTIME" -name stems-split -type f -exec chmod +x {} +
  xattr -dr com.apple.quarantine "$RUNTIME" 2>/dev/null || true
fi

model="$MODELS/$MODEL_NAME"
if [ ! -s "$model" ] || [ "$(stat -f%z "$model")" -ne "$MODEL_BYTES" ]; then
  rm -f "$model"
  fetch "$MODEL_URL" "$model"
  if [ "$(stat -f%z "$model")" -ne "$MODEL_BYTES" ]; then
    echo "El modelo de seis pistas quedó incompleto" >&2
    exit 1
  fi
fi

vocal="$MODELS/$VOCAL_NAME"
if [ ! -s "$vocal" ] || [ "$(stat -f%z "$vocal")" -ne "$VOCAL_BYTES" ]; then
  rm -f "$vocal"
  fetch "$VOCAL_URL" "$vocal"
  if [ "$(stat -f%z "$vocal")" -ne "$VOCAL_BYTES" ]; then
    echo "El modelo de voz quedó incompleto" >&2
    exit 1
  fi
  actual=$(shasum -a 256 "$vocal" | awk '{print $1}')
  if [ "$actual" != "$VOCAL_SHA" ]; then
    rm -f "$vocal"
    echo "El modelo de voz no coincide con la suma publicada" >&2
    exit 1
  fi
fi

split=$(find "$RUNTIME" -name stems-split -type f -print -quit || true)
if [ -z "$split" ]; then
  echo "No quedó instalado stems-split" >&2
  exit 1
fi
echo "$split"
say "ENGINE_READY"
