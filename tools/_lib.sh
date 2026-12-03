# Shared settings for the Shorts toolkit. Sourced by every script.
set -euo pipefail
TOOLS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$TOOLS_DIR/.." && pwd)"
W=1080; H=1920; FPS=30
VENC=(-c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r "$FPS" -profile:v high -movflags +faststart)
AENC=(-c:a aac -b:a 192k -ar 48000 -ac 2)
FF=(ffmpeg -hide_banner -loglevel error -y)
die(){ echo "error: $*" >&2; exit 1; }
need_file(){ [[ -f "$1" ]] || die "file not found: $1"; }
no_clobber(){ [[ "$(realpath -m "$1")" != "$(realpath -m "$2")" ]] || die "output must not overwrite the input"; }
duration(){ ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }
has_audio(){ [[ -n "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$1")" ]]; }
# seconds from "SS", "SS.mmm", "MM:SS" or "HH:MM:SS.mmm"
to_sec(){ awk -F: '{s=0; for(i=1;i<=NF;i++) s=s*60+$i; printf "%.3f", s}' <<<"$1"; }
mkout(){ mkdir -p "$(dirname "$1")"; }
