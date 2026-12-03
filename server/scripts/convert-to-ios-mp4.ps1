param(
  [string]$InputMkv = "d:\度盘极空间高速目录\诺丁山\诺丁山 Notting Hill (1999).mkv",
  [string]$OutputDir = "$PSScriptRoot\..\media"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $InputMkv)) {
    throw "Input file not found: $InputMkv"
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$mp4Out = Join-Path $OutputDir "notting-hill.mp4"
$m4aOut = Join-Path $OutputDir "notting-hill.m4a"

Write-Host "Probing source streams with ffprobe..."
$probe = (& ffprobe -v error -show_entries stream=codec_type,codec_name,channels -of json $InputMkv | Out-String | ConvertFrom-Json)
$video = @($probe.streams | Where-Object { $_.codec_type -eq 'video' })[0]
$audio = @($probe.streams | Where-Object { $_.codec_type -eq 'audio' })[0]
if (-not $video) { throw "No video stream found in the input file." }
$audioName = if ($audio) { $audio.codec_name } else { 'none' }
Write-Host ("  video: {0} | audio: {1}" -f $video.codec_name, $audioName)

# MP4 + expo-video are only reliable with H.264. Stream-copy when possible,
# otherwise re-encode (HEVC 10-bit, VC-1, MPEG-2, AV1 ...).
$videoArgs = if ($video.codec_name -eq 'h264') {
    @('-c:v', 'copy')
} else {
    @('-c:v', 'libx264', '-crf', '22', '-preset', 'medium', '-pix_fmt', 'yuv420p')
}
# MKV audio is frequently AC-3 / E-AC-3 / DTS / TrueHD. Android devices usually
# have no decoder for those, so expo-video silently drops the track -> no sound.
# AAC is the only format guaranteed to play on both Android and iOS here.
$audioArgs = if ($audio -and $audio.codec_name -eq 'aac') {
    @('-c:a', 'copy')
} else {
    @('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000')
}

Write-Host "Converting to H.264 + AAC MP4 (subtitle tracks are exported separately below)..."
& ffmpeg -y -i $InputMkv -map 0:v:0 -map '0:a:0?' @videoArgs @audioArgs -sn -dn -movflags +faststart $mp4Out
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while producing $mp4Out" }

Write-Host "Extracting lightweight M4A audio for commuting mode..."
& ffmpeg -y -i $InputMkv -vn -map '0:a:0?' -c:a aac -b:a 128k -ac 2 $m4aOut
if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed while producing $m4aOut" }

# MP4 cannot carry the original ASS/SRT subtitle streams reliably, and expo-video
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
        $subOut = Join-Path $subDir ("notting-hill.sub{0}.{1}" -f $i, $ext)
        $mapArg = '0:s:{0}' -f $i
        & ffmpeg -y -v error -i $InputMkv -map $mapArg -c:s copy $subOut
        if ($LASTEXITCODE -ne 0) {
            Write-Warning ("Failed to export subtitle track {0}" -f $i)
        } else {
            Write-Host ("  -> {0}" -f $subOut)
        }
    }
}

Write-Host "Verifying output streams:"
& ffprobe -v error -show_entries stream=codec_type,codec_name -of default=noprint_wrappers=1 $mp4Out
Write-Host "Done!"
Write-Host "MP4: $mp4Out"
Write-Host "M4A: $m4aOut"
Write-Host "Import the MP4 as video and the M4A as audio in the app."
