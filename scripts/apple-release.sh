#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
case "$1" in
  ios)
    xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
      -derivedDataPath DD-iOS -archivePath "$PWD/Forage.xcarchive" -clonedSourcePackagesDirPath "$PWD/Packages" \
      -onlyUsePackageVersionsFromResolvedFile -jobs 2 CODE_SIGNING_ALLOWED=NO DEVELOPMENT_TEAM=PK5UXVPPL3 \
      ONLY_ACTIVE_ARCH=NO archive >archive.log 2>&1 || { tail -35 archive.log; exit 1; }
    xcodebuild -exportArchive -archivePath "$PWD/Forage.xcarchive" -exportPath "$PWD/store" \
      -exportOptionsPlist ../ExportStore.plist -allowProvisioningUpdates >export.log 2>&1 || { tail -25 export.log; exit 1; }
    tail -6 export.log ;;
  mac)
    export PATH="$PWD/node-v24.11.1-darwin-x64/bin:$PATH" ELECTRON_ZIPS="$PWD"
    grep -E ' \*electron-v45.7.0-darwin-(arm64|x64)\.zip$' electron-sha.txt | shasum -a 256 -c -
    cd packaging
    mkdir -p stage Forage.iconset
    cp ../desktop/{main.cjs,package.json} stage/
    ditto ../ios/App/App/public stage/game
    for n in 16 32 128 256 512; do
      sips -z "$n" "$n" ../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png --out "Forage.iconset/icon_${n}x${n}.png" >/dev/null
      sips -z "$((n * 2))" "$((n * 2))" ../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png --out "Forage.iconset/icon_${n}x${n}@2x.png" >/dev/null
    done
    iconutil -c icns Forage.iconset
    node package-desktop.mjs
    cd 'packages/Forage Ahead-darwin-universal'
    codesign --verify --deep --strict --verbose=2 'Forage Ahead.app'
    codesign -dv --verbose=4 'Forage Ahead.app' 2>&1 | grep -E 'Authority|Timestamp|runtime'
    lipo -archs 'Forage Ahead.app/Contents/MacOS/Forage Ahead'
    ditto -c -k --sequesterRsrc . ../../../Forage-Ahead-mac-universal.zip ;;
esac
