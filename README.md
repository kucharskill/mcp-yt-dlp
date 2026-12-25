# mcp-yt-dlp

Inspect video URLs, download videos and available subtitles, and optionally extract screenshots for visual review. Supports the services handled by yt-dlp, including YouTube and Facebook.

```sh
npx -y --prefer-online mcp-yt-dlp@latest --help
```

The command prints usage and lists the `inspect`, `download` and `mcp` commands without downloading a video.

## Inspect and download from the CLI

```sh
npx -y --prefer-online mcp-yt-dlp@latest inspect "VIDEO_URL"
npx -y --prefer-online mcp-yt-dlp@latest download --download-id 0 --extract-frames --frame-max-count 24
```

Replace `VIDEO_URL` with a supported video URL. Inspection prints JSON with the title, duration, available resolutions and a `downloadId`. Use the returned ID in the download command. Downloading prints JSON with the saved file paths, optional frames and subtitle warnings.

Use `--no-download-subtitles` to skip subtitles or `--subtitle-languages pl,en` to choose languages. Run `download --help` for extraction options.

## Requirements

Use Node.js 22.18 or newer and npm. On Windows x64, the adapter prefers `uv.exe` on your trusted `PATH`. If `uvx.exe` is missing, it uses `uv tool run`. If neither is available, it manages the latest stable uv release and checks for updates at most once every 24 hours. Other platforms require native `uvx` (install uv). Existing `UV_*` settings are preserved. FFmpeg and FFprobe are supplied by `mcp-ffmpeg-runtime`, which caches its downloaded binaries. First use requires internet access.

## Download options

Call `inspect_video` with a video URL. It returns a `downloadId`, title, duration and available resolutions. Then call `download_video` with that ID and the desired options, or supply a URL directly.

```json
{
  "downloadId": 0,
  "maxHeight": 720,
  "extractFrames": true,
  "frameMode": "changes",
  "frameMaxCount": 24,
  "frameMaxHeight": 360
}
```

| Option | Default | Meaning |
| --- | --- | --- |
| `url` or `downloadId` | Required | Supply exactly one |
| `maxHeight` | Best available | Maximum video height, such as 720 |
| `downloadSubtitles` | `true` | Download optional subtitles after saving the video; set `false` to skip |
| `subtitleLanguages` | `["all", "-live_chat"]` | yt-dlp language selectors; use `["pl", "en"]` to reduce requests |
| `extractFrames` | `false` | Enable optional screenshot extraction |
| `frameMode` | `changes` | Adaptive visual selection, or `interval` for distributed samples |
| `frameIntervalSeconds` | `0` | Candidate spacing, with 0 selecting automatically |
| `frameMaxCount` | `24` | Maximum screenshots across the entire video |
| `frameMaxHeight` | `360` | Maximum PNG height without upscaling |
| `frameChangeThreshold` | `4.5` | Grayscale similarity threshold. Higher suppresses more similar images |

Only enable screenshots when the task requires visual scene analysis. Long recordings take additional processing time. Sampling can miss brief changes. The legacy `storyboard`, `one_per_second`, `keyframes` and `frameFps` inputs remain accepted. `storyboard` maps to `changes`; `one_per_second` maps to `interval`. The codec-keyframe compatibility mode produces JPEGs and does not use the adaptive PNG limit.

## Output

Downloads are stored in the operating system temporary directory under `ytdlp/<MD5-of-URL>/`. The persistent URL list in `ytdlp/downloads.json` assigns zero-based IDs. Keep this file to reuse IDs across restarts.

Videos and available subtitles share the video folder. Screenshot exports use separate subfolders containing time-labelled PNGs, a JSON manifest with original source times, and JPEG contact sheets with up to 12 images per sheet. Shared extraction is provided by `mcp-extract-video-frames`.

The result reports paths to the video, subtitles, screenshot manifest and contact sheets. Missing subtitles produce an empty list. Subtitle failures, including HTTP 429, appear in `warnings`; the saved video and optional frames remain available. Subtitle requests are not retried automatically. Video failures still return an error. Frame extraction errors report the saved video path. Existing matching video filenames are reused. Changes to a remote title or quality setting may produce a different filename.

## Start the MCP server

```sh
npx -y --prefer-online mcp-yt-dlp@latest mcp
```

Generic MCP configuration:

```json
{
  "mcpServers": {
    "yt-dlp": {
      "command": "npx",
      "args": ["-y", "--prefer-online", "mcp-yt-dlp@latest", "mcp"]
    }
  }
}
```

Use `npx.cmd` on Windows if your client requires an executable command. New server processes pick up the latest npm package. yt-dlp itself runs through `uvx --from "yt-dlp[default]@latest" yt-dlp`, checking the configured Python package index for a compatible stable release.


## Runtime options

FFmpeg runtime configuration follows `mcp-ffmpeg-runtime`: `FFMPEG_CACHE_DIR`, `FFMPEG_CHANNEL`, `FFMPEG_OFFLINE` and `FFMPEG_PREFERRED_RUNTIME`. The downloader omits the runtime preference by default, using `latest` with cached update checks every 24 hours. An explicit preference can select `cached`, `local`, an npm semver range or a build ID. `cached` and `local` fall back to `latest` when unavailable. Version ranges stay within the requested constraint. Offline mode requires a complete existing runtime cache.

## License

MIT.
