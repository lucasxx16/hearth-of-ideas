[CmdletBinding()]
param([switch]$Offline,[string]$WebView2Loader)
$ErrorActionPreference='Stop'
if(-not [Environment]::Is64BitOperatingSystem){throw 'Windows x64 is required.'}
$root=$PSScriptRoot
$out=Join-Path $root 'build-output'
$app=Join-Path $root 'app'
$manifest=Join-Path $app 'src-tauri/Cargo.toml'
[void][IO.Directory]::CreateDirectory($out)
$rustArgs=@('build','--locked','--release','--target','x86_64-pc-windows-msvc','--manifest-path',$manifest,'--target-dir',(Join-Path $out 'target'))
if($Offline){$rustArgs+='--offline'}
Push-Location -LiteralPath $app
try {
 if(-not $Offline){npm.cmd ci; if($LASTEXITCODE -ne 0){throw 'npm ci failed'}}
 if(!(Test-Path -LiteralPath 'node_modules')){throw 'Install locked Node dependencies with npm ci before using -Offline.'}
 npm.cmd run build
 if($LASTEXITCODE -ne 0){throw 'Frontend build failed'}
 cargo.exe @rustArgs
 if($LASTEXITCODE -ne 0){throw 'Native build failed. Use the x64 Native Tools shell and an MSVC Rust toolchain.'}
 if(-not $WebView2Loader){
   $WebView2Loader=Join-Path $app 'WebView2Loader.dll'
   if(!(Test-Path -LiteralPath $WebView2Loader)){
     $version='1.0.3800.47'
     $WebView2Loader=Join-Path $out "webview2-$version/WebView2Loader.dll"
     if(!(Test-Path -LiteralPath $WebView2Loader)){
       if($Offline){throw 'Pass -WebView2Loader with the x64 loader from the Microsoft NuGet SDK.'}
       $package=Join-Path $out "webview2-$version.nupkg"
       $url="https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
       Invoke-WebRequest -Uri $url -OutFile $package
       Add-Type -AssemblyName System.IO.Compression.FileSystem
       $zip=[IO.Compression.ZipFile]::OpenRead($package)
       try {
         $entry=$zip.GetEntry('build/native/x64/WebView2Loader.dll')
         if(-not $entry){throw 'Microsoft SDK did not contain the x64 loader.'}
         [void][IO.Directory]::CreateDirectory((Split-Path -Parent $WebView2Loader))
         $sha=[Security.Cryptography.SHA256]::Create()
         $stream=$entry.Open()
         try {
           $observed=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','')
           if($observed -ne '86545B66CDB0603BC26B626FB9AD610CB6E71F28D468F5EA66DF23B03DDA96D5'){throw 'Pinned WebView2 Loader checksum mismatch.'}
         } finally {$stream.Dispose();$sha.Dispose()}
         [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$WebView2Loader,$false)
       } finally {$zip.Dispose()}
     }
   }
 }
 $WebView2Loader=(Resolve-Path -LiteralPath $WebView2Loader).Path
 $folder=Join-Path $out ('windows-x64-'+[Guid]::NewGuid().ToString('n').Substring(0,8))
 [void][IO.Directory]::CreateDirectory($folder)
 Copy-Item -LiteralPath (Join-Path $out 'target/x86_64-pc-windows-msvc/release/hearth-archive-desktop.exe') -Destination (Join-Path $folder 'Hearth22.exe')
 Copy-Item -LiteralPath $WebView2Loader -Destination (Join-Path $folder 'WebView2Loader.dll')
 $dest=Join-Path $folder 'tools'
 [void][IO.Directory]::CreateDirectory($dest)
 Get-ChildItem -LiteralPath (Join-Path $app 'tools') -File | Where-Object {$_.Name -notlike 'test_*'} | Copy-Item -Destination $dest
 Write-Output $folder
 Get-FileHash -LiteralPath (Join-Path $folder 'Hearth22.exe')
} finally {Pop-Location}
