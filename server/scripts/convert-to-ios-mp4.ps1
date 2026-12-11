param(
  [Parameter(Mandatory = $true, HelpMessage = "Path to source video file (e.g. MKV/MP4)")]
  [Alias("InputMkv")]
  [string]$InputFile,

  [string]$OutputDir = (Join-Path $PSScriptRoot "..\media"),

  [string]$Slug = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $InputFile)) {
    throw "Input file not found: $InputFile`nUsage: .\convert-to-ios-mp4.ps1 -InputFile <path-to-video> [-OutputDir <dir>] [-Slug <movie-slug>]"
}

if ([string]::IsNullOrWhiteSpace($Slug)) {
    $baseName = [System.IO.Path]::GetFileNameWithoutExtension($InputFile)
    $sanitized = ($baseName.ToLowerInvariant() -replace '[^a-z0-9_-]+', '-').Trim('-')
    $Slug = if ([string]::IsNullOrWhiteSpace($sanitized)) { "movie" } else { $sanitized }
}

New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$mp4Out = Join-Path $OutputDir ("{0}.mp4" -f $Slug)
$m4aOut = Join-Path $OutputDir ("{0}.m4a" -f $Slug)

Write-Host "Probing source streams with ffprobe..."
$probe = (& ffprobe -v error -show_entries stream=codec_type,codec_name,pix_fmt,channels -of json $InputFile | Out-String | ConvertFrom-Json)
$video = @($probe.streams | Where-Object { $_.codec_type -eq 'video' })[0]
$audio = @($probe.streams | Where-Object { $_.codec_type -eq 'audio' })[0]
if (-not $video) { throw "No video stream found in the input file." }
$audioName = if ($audio) { "{0} ({1}ch)" -f $audio.codec_name, $audio.channels } else { 'none' }
Write-Host ("  video: {0} ({1}) | audio: {2}" -f $video.codec_name, $video.pix_fmt, $audioName)

# MP4 + expo-video are only reliable with 8-bit yuv420p H.264. Stream-copy when
# compatible, otherwise re-encode (H.264 10-bit, HEVC, VC-1, MPEG-2, AV1 ...).
$videoArgs = if ($video.codec_name -eq 'h264' -and $video.pix_fmt -eq 'yuv420p') {
    @('-c:v', 'copy')
} else {
    @('-c:v', 'libx264', '-crf', '22', '-preset', 'medium', '-pix_fmt', 'yuv420p')
}
# MKV audio is frequently AC-3 / E-AC-3 / DTS / TrueHD or 5.1 surround.
# Stereo AAC is the only format guaranteed to play consistently on both iOS and Android.
$audioArgs = if ($audio -and $audio.codec_name -eq 'aac' -and [int]$audio.channels -le 2) {
    @('-c:a', 'copy')
} else {
    @('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000')
}

Write-Host "Converting to H.264 + AAC MP4 (subtitle tracks are exported separately below)..."
& ffmpeg -y -i $InputFile -map 0:v:0 -map '0:a:0?' @videoArgs @audioArgs -sn -dn -movflags +faststart $mp4Out
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while producing $mp4Out" }

Write-Host "Extracting lightweight M4A audio for commuting mode..."
& ffmpeg -y -i $InputFile -vn -map '0:a:0?' -c:a aac -b:a 128k -ac 2 $m4aOut
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while producing $m4aOut" }

# MP4 cannot carry original ASS/SRT subtitle streams reliably, and expo-video
# does not render them anyway. Export them losslessly so nothing is lost on re-run.
$subStreams = @($probe.streams | Where-Object { $_.codec_type -eq 'subtitle' })
if ($subStreams.Count -gt 0) {
    $subDir = Join-Path $OutputDir 'subtitles'
    New-Item -ItemType Directory -Force -Path $subDir | Out-Null
    Write-Host ("Exporting {0} embedded subtitle track(s)..." -f $subStreams.Count)
    for ($i = 0; $i -lt $subStreams.Count; $i++) {
        $codec = $subStreams[$i].codec_name
        $ext = switch ($codec) {
            'subrip' { 'srt' }
            'ass'    { 'ass' }
            'ssa'    { 'ass' }
            default  { $codec }
        }
        $subOut = Join-Path $subDir ("{0}.sub{1}.{2}" -f $Slug, $i, $ext)
        $mapArg = '0:s:{0}' -f $i
        & ffmpeg -y -v error -i $InputFile -map $mapArg -c:s copy $subOut
        if ($LASTEXITCODE -ne 0) {
            Write-Warning ("Failed to export subtitle track {0}" -f $i)
        } else {
            Write-Host ("  -> {0}" -f $subOut)
        }
    }
}

Write-Host "Verifying output streams:"
& ffprobe -v error -show_entries stream=codec_type,codec_name,pix_fmt,channels -of default=noprint_wrappers=1 $mp4Out
Write-Host "Done!"
Write-Host "MP4: $mp4Out"
Write-Host "M4A: $m4aOut"
Write-Host "Import the MP4 as video and the M4A as audio in the app."
