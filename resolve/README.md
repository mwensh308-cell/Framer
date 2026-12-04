# resolve: build a Short project in DaVinci Resolve

`make_short.py` takes everything in `./input` and builds a 1080x1920, 30 fps Resolve project. It places the clips,
adds a marker at every voiceover pause, imports the captions and queues an H.264 render to `./output`.

## Studio vs free

External scripting, meaning a script run from a terminal that connects to Resolve, needs **DaVinci Resolve Studio**.
The free version only runs scripts from inside Resolve (Workspace > Console, or Workspace > Scripts). That route is
described below.

To check which version you have:
- In Resolve, open **DaVinci Resolve > About DaVinci Resolve**. The title says "DaVinci Resolve **Studio**" if you
  have it.
- Or run the script: it prints `connected : DaVinci Resolve Studio 19.x`. If it cannot connect, it lists the likely
  causes, including the free version.

Also set **Preferences > System > General > External scripting using = Local**, and keep Resolve open with a project
library loaded.

## Environment variables

`python3 resolve/make_short.py --env` prints the variables for the OS it runs on. These are Blackmagic's default
install paths.

macOS:
```bash
export RESOLVE_SCRIPT_API="/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting"
export RESOLVE_SCRIPT_LIB="/Applications/DaVinci Resolve/DaVinci Resolve.app/Contents/Libraries/Fusion/fusionscript.so"
export PYTHONPATH="$PYTHONPATH:$RESOLVE_SCRIPT_API/Modules/"
```
Windows (cmd):
```bat
set RESOLVE_SCRIPT_API=%PROGRAMDATA%\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting
set RESOLVE_SCRIPT_LIB=C:\Program Files\Blackmagic Design\DaVinci Resolve\fusionscript.dll
set PYTHONPATH=%PYTHONPATH%;%RESOLVE_SCRIPT_API%\Modules\
```
Linux:
```bash
export RESOLVE_SCRIPT_API="/opt/resolve/Developer/Scripting"
export RESOLVE_SCRIPT_LIB="/opt/resolve/libs/Fusion/fusionscript.so"
export PYTHONPATH="$PYTHONPATH:$RESOLVE_SCRIPT_API/Modules/"
```

Use a Python 3 that Resolve supports: 3.6 to 3.11 for Resolve 18 and 19, per Blackmagic's scripting README. You also
need ffmpeg and ffprobe on your PATH.

## Run

```bash
python3 resolve/make_short.py --dry-run          # no Resolve needed: file roles + pause markers it would add
python3 resolve/make_short.py                    # build the project + queue the render
python3 resolve/make_short.py --start-render     # ...and start rendering
```
Options:

| Option | Default | What it does |
|---|---|---|
| `--vo FILE` | found by name | the voiceover file |
| `--music FILE` | found by name | the music file |
| `--min-pause` | 0.5 | shortest pause, in seconds, that gets a marker |
| `--noise DB` | auto: noise floor + 6 dB | silence threshold |
| `--music-db` | -18 | music level |
| `--bake-music` | off | import a copy of the music already gained down with ffmpeg |
| `--preset` | `"H.264 Master"` | render preset to load |
| `--name` | `Short_<date_time>` | project name |
| `--srt` | `captions/captions.srt` | subtitle file |

**How files in `./input` are assigned:**
- **Voiceover:** the name contains `vo`, `voice`, `narration` or `تعليق`.
- **Music:** the name contains `music`, `bgm`, `song` or `موسيقى`.
- **B-roll:** every video or image file, in filename order. Prefix names with `01_`, `02_` … to set the order.
- If there is only one audio file, it is the voiceover.
- Anything else, such as `.txt`, is skipped and listed.

**Subtitles:** if `captions/captions.srt` does not exist, the script uses the newest `captions/out/*/captions.srt`.
The captions pipeline now writes one next to `captions.ass`.

## What the API can and cannot do

The script prints `OK`, `FAILED` or `MANUAL` for each step. It never reports a step as done unless Resolve confirmed it.

| Step | Through the API? | Manual alternative |
|---|---|---|
| 1. Project `Short_<date>`, 1080x1920 at 30 fps | Yes. `CreateProject` + `SetSetting` (timelineResolutionWidth/Height, timelineFrameRate), set before the first timeline exists. | n/a |
| 2. Import + V1 B-roll / A1 voiceover / A2 music | Yes. `ImportMedia` + `AppendToTimeline` with `trackIndex`/`recordFrame`/`mediaType`, which needs Resolve 18.1 or later. B-roll goes on as video only; stills last 5 s; music is trimmed to the edit length. | n/a |
| 2. Music at -18 dB | **No documented API for clip volume.** The script tries it and reports MANUAL if Resolve refuses. | Inspector > Audio > Volume -18, or the A2 fader. Or `--bake-music`: imports a copy already at -18 dB (verified with ffmpeg). |
| 3. Marker at each pause > 0.5 s | Yes. ffmpeg `silencedetect` on the voiceover, then `Timeline.AddMarker` (blue, `cut N`) at the middle of each pause. Leading and trailing silence is ignored. | n/a |
| 4. `captions.srt` as a subtitle track | **Partly.** `ImportMedia` puts the .srt in the Media Pool. Putting it on the timeline is not a documented API. The script tries, then checks whether the subtitle track has items. | Drag `captions.srt` from the Media Pool onto the timeline, or File > Import > Subtitle. |
| 5. Render job | Yes. Loads `H.264 Master`, else the closest H.264 preset, else mp4/H264. Then `SetRenderSettings` (1080x1920, 30 fps, TargetDir `./output`) and `AddRenderJob`. | n/a |

Arabic subtitles: Resolve's subtitle renderer has a history of RTL problems. Check the first lines in the viewer. For
burned-in captions, the libass route (`tools/burn_subs.sh` with `captions.ass`) is the reliable one.

## Free version: run inside Resolve

1. Copy `make_short.py` into Resolve's script folder:
   - macOS: `~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/`
   - Windows: `%APPDATA%\Blackmagic Design\DaVinci Resolve\Support\Fusion\Scripts\Utility\`
   - Linux: `~/.local/share/DaVinciResolve/Fusion/Scripts/Utility/`
2. Set `SHORT_ROOT` to this project folder before starting Resolve, so the script finds `./input`.
3. Run it from Workspace > Scripts > make_short.

The script uses Resolve's built-in `resolve`/`bmd` objects when they exist. This in-app route has not been tested
against a real Resolve.

## Testing status

Resolve is not installed in the environment where this was written. These parts were tested:
- `--dry-run`: file roles and silencedetect markers.
- `--env`.
- `--bake-music`: exactly -18.0 dB, measured with ffmpeg.
- The full Resolve code path, run against a mock of the API in `work/resolve/mock`. This only checks for code
  errors, not Resolve's behavior.

The first real run is on your machine. Read the printed OK/FAILED/MANUAL lines.
