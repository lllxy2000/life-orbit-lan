#!/bin/bash
set -euo pipefail

native="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$native/../.." && pwd)"
source_dir="$root/work/v7"
bin_dir="$root/work/bin"
release="$root/outputs/Life Orbit"
stage="$(mktemp -d "${TMPDIR:-/tmp}/life-orbit.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
export COPYFILE_DISABLE=1
app="$stage/Life Orbit.app"
binaries="$app/Contents/MacOS"
resources="$app/Contents/Resources"
mkdir -p "$binaries" "$resources/game" "$resources/licenses" "$stage/TidalBay.iconset" "$stage/cache"

compiler=(xcrun swiftc -O -target arm64-apple-macosx13.0 -module-cache-path "$stage/cache")
maps="$(dirname "$(xcrun --find swiftc)")/../include/swift"
if [[ -f "$maps/module.modulemap" && -f "$maps/bridging.modulemap" ]] &&
    grep -q '^module SwiftBridging ' "$maps/module.modulemap" &&
    grep -q '^module SwiftBridging ' "$maps/bridging.modulemap"; then
    : > "$stage/empty.modulemap"
    printf '{"version":0,"roots":[{"type":"file","name":"%s","external-contents":"%s"}]}\n' \
        "$(cd "$maps" && pwd -P)/module.modulemap" "$stage/empty.modulemap" > "$stage/overlay.json"
    compiler+=(-vfsoverlay "$stage/overlay.json")
fi
(
    cd "$native"
    "${compiler[@]}" main.swift -o "$binaries/TidalBay"
    "${compiler[@]}" icon.swift -o "$stage/icon"
    "${compiler[@]}" check.swift -o "$stage/check"
)

"$stage/icon" "$stage/TidalBay.iconset"
iconutil -c icns "$stage/TidalBay.iconset" -o "$resources/TidalBay.icns"
plutil -lint "$native/Info.plist"
metadata="$app/Contents/Info.plist"
cp -X "$native/Info.plist" "$metadata"
plutil -replace CFBundleVersion -string "84" "$metadata"
plutil -replace CFBundleShortVersionString -string "8.4" "$metadata"
plutil -insert NSLocalNetworkUsageDescription -string "选择同一 Wi-Fi 开房时，让同网好友扫码加入本局并同步棋盘。" "$metadata"
plutil -replace CFBundleIdentifier -string "local.tidalbay.link" "$metadata"
plutil -replace LSMinimumSystemVersion -string "13.5" "$metadata"
plutil -lint "$metadata"
copy_release_files() {
    local source="$1" destination="$2" file
    shift 2
    [[ -d "$source" && ! -L "$source" ]]
    mkdir -p "$destination"
    for file in "$@"; do
        [[ -f "$source/$file" && ! -L "$source/$file" ]] || {
            printf '缺少发布文件或文件是符号链接：%s\n' "$file" >&2
            return 1
        }
        cp -X "$source/$file" "$destination/"
    done
}
game="$resources/game"
copy_release_files "$source_dir" "$game" index.html \
    {age20,age30,age40,age50,cosmos,horizon}.svg \
    {board,camera,cast,chapters,coach,deck,dictation,english,journey,stage,style,table,tutorial}.css \
    {app,board,camera,cast,chapters,coach,deck,dictation,english,english-a,english-b,english-c,english-commands,english-ui,journey,language,speech-input,stage,table,tutorial,voice}.js \
    {access,asr-channel,asr,cards,coach,credentials,economy,game,lan,narration,presenter}.mjs \
    {profile-commands,realtime,server,session-log,voice-provider,web-page}.mjs
cards=({企业,伴侣,副业,慈善,房产,机会,梦想,生子,精力补给,结婚,结算日,职业,行情,觉察,起点,逆流,重启,金融}.json)
copy_release_files "$source_dir/cards" "$game/cards" "${cards[@]}" loader.mjs
copy_release_files "$source_dir/cards" "$stage/牌库" "${cards[@]}" 改牌说明.md Editing.en.md
copy_release_files "$source_dir/media" "$game/media" {plain,high,storm}.webp
copy_release_files "$source_dir/media/actors" "$game/media/actors" {0..11}{0,1,2}{a,b}.webp
copy_release_files "$source_dir/media/tiles" "$game/media/tiles" {stair,summit,back,port,chance,mind}.webp
copy_release_files "$source_dir/media/scenes" "$game/media/scenes" {marriage,birth,adoption,divorce}.mp4
[[ ! -L "$root/node_modules" ]]
ws="node_modules/ws"
copy_release_files "$root/$ws" "$game/$ws" LICENSE package.json index.js wrapper.mjs
copy_release_files "$root/$ws/lib" "$game/$ws/lib" \
    {buffer-util,constants,event-target,extension,limiter,permessage-deflate,receiver,sender,stream,subprotocol,validation,websocket-server,websocket}.js

helpers=(node)
licenses=(Node-LICENSE.txt)
copy_release_files "$root/work/licenses" "$resources/licenses" "${licenses[@]}"
for tool in "${helpers[@]}"; do
    executable="$bin_dir/$tool"
    if [[ "$tool" == node && ! -x "$executable" ]]; then
        executable="${npm_node_execpath:-$(node -p 'process.execPath')}"
    fi
    if [[ ! -x "$executable" ]]; then
        printf '缺少可执行文件 %s\n' "$tool" >&2
        exit 1
    fi
    cp -XL "$executable" "$binaries/$tool"
    chmod 755 "$binaries/$tool"
    lipo "$binaries/$tool" -verify_arch arm64
    if ! codesign --verify --strict "$binaries/$tool" 2>/dev/null; then
        codesign --force --timestamp=none --sign - "$binaries/$tool"
    fi
done
codesign --force --timestamp=none --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"
"$stage/check" "$binaries/TidalBay"
mkdir -p "$root/outputs"
if [[ -e "$release" || -L "$release" ]]; then
    release="$(mktemp -d "$release.XXXXXXXX")"
else
    mkdir "$release"
fi
destination="$release/Life Orbit.app"
mv "$stage/牌库" "$release/"
mv "$app" "$destination"
printf '已生成 %s\n' "$destination"
