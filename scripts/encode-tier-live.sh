#!/usr/bin/env bash
# ULT-187: živé bonusové pozadia tierov. Z vygenerovaných klipov (t<n>-<land|port>.mp4, prvý = posledný snímok)
# urobí bezšvovú slučku bez zvuku: koniec sa prelína do začiatku, výstup WebM (VP9) + MP4 (H.264).
# Spustenie: scripts/encode-tier-live.sh <priečinok so zdrojmi>
set -euo pipefail
SRC="$1"
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/tier-bg/live"
mkdir -p "$OUT"
X=0.75   # prelínanie švu (s)
for f in "$SRC"/t*-*.mp4; do
  b=$(basename "$f" .mp4); n=${b%%-*}; n=${n#t}; o=${b#*-}
  if [ "$o" = land ]; then S=960:540; else S=540:960; fi
  D=$(ffprobe -v error -select_streams v:0 -show_entries stream=duration -of csv=p=0 "$f")
  L=$(awk "BEGIN{print $D-$X}"); O=$(awk "BEGIN{print $D-2*$X}")
  TMP=$(mktemp --suffix=.mkv)
  ffmpeg -loglevel error -y -i "$f" -filter_complex \
    "[0:v:0]fps=24,scale=$S:flags=lanczos,format=yuv420p,split[a][b];[a]trim=start=$X,setpts=PTS-STARTPTS,fps=24[body];[b]trim=end=$X,setpts=PTS-STARTPTS,fps=24[head];[body][head]xfade=transition=fade:duration=$X:offset=$O[v]" \
    -map "[v]" -an -c:v libx264 -crf 12 -preset veryfast "$TMP"
  ffmpeg -loglevel error -y -i "$TMP" -an -c:v libx264 -profile:v main -preset slow -crf 27 -maxrate 900k -bufsize 1800k -pix_fmt yuv420p -g 96 -movflags +faststart "$OUT/tier-$n-$o.mp4"
  ffmpeg -loglevel error -y -i "$TMP" -an -c:v libvpx-vp9 -crf 38 -b:v 800k -deadline good -cpu-used 4 -row-mt 1 -g 96 "$OUT/tier-$n-$o.webm"
  rm -f "$TMP"
  echo "tier-$n-$o ($L s)"
done
