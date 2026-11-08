#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$DIR/dist"
APP_NAME="Capzule Desktop"
APP_BUNDLE="$DIST/$APP_NAME-darwin-arm64/$APP_NAME.app"
DMG_NAME="Capzule-Desktop-0.8.5-arm64.dmg"
TEMP_DMG="/tmp/Capzule_temp.dmg"
MOUNT_DIR="/Volumes/$APP_NAME"

echo "==> 1. Asegurando empaquetado de la aplicación..."
CAPZULE_OUTPUT="$DIST" node "$DIR/scripts/package.cjs"

echo "==> 2. Desmontando volúmenes previos..."
hdiutil detach "$MOUNT_DIR" 2>/dev/null || true
rm -f "$TEMP_DMG" "$DIST/$DMG_NAME"

echo "==> 3. Creando imagen temporal de lectura/escritura..."
hdiutil create -size 380m -fs HFS+ -volname "$APP_NAME" -ov "$TEMP_DMG"
hdiutil attach "$TEMP_DMG" -mountpoint "$MOUNT_DIR" -nobrowse

echo "==> 4. Copiando archivos y recursos..."
cp -R "$APP_BUNDLE" "$MOUNT_DIR/"
ln -s /Applications "$MOUNT_DIR/Applications"

# Fondo visual del instalador
mkdir -p "$MOUNT_DIR/.background"
cp "$DIR/assets/dmg_background.png" "$MOUNT_DIR/.background/background.png"

# Icono del volumen del instalador
cp "$DIR/assets/Capzule.icns" "$MOUNT_DIR/.VolumeIcon.icns"
SetFile -c icnC "$MOUNT_DIR/.VolumeIcon.icns" 2>/dev/null || true
SetFile -a C "$MOUNT_DIR" 2>/dev/null || true

echo "==> 5. Configurando diseño con Finder / AppleScript..."
osascript <<'EOF'
tell application "Finder"
  tell disk "Capzule Desktop"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    
    -- Ventana de 660 x 400
    set the bounds of container window to {300, 150, 960, 550}
    
    set viewOptions to the icon view options of container window
    set arrangement of viewOptions to not arranged
    set icon size of viewOptions to 110
    set background picture of viewOptions to file ".background:background.png"
    
    -- Posicionamiento exacto sobre los pedestales del fondo:
    -- Capzule a la izquierda (170, 195)
    -- Aplicaciones a la derecha (490, 195)
    set position of item "Capzule Desktop.app" of container window to {170, 195}
    set position of item "Applications" of container window to {490, 195}
    
    close
    open
    update without registering applications
    delay 1
  end tell
end tell
EOF

sync
sleep 2
hdiutil detach "$MOUNT_DIR" || hdiutil detach -force "$MOUNT_DIR"

echo "==> 6. Comprimiendo a DMG final..."
hdiutil convert "$TEMP_DMG" -format UDZO -imagekey zlib-level=9 -o "$DIST/$DMG_NAME"
rm -f "$TEMP_DMG"

echo "==> 7. Copiando instalador a ~/Documents..."
cp -v "$DIST/$DMG_NAME" ~/Documents/

echo "==> ¡Instalador DMG completado con éxito!"
ls -lh ~/Documents/"$DMG_NAME"
