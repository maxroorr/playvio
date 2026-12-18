# Builds the unpacked Windows app and the Microsoft Store package, then opens the packaged app and plays a file.
$ErrorActionPreference='Stop'; Set-Location (Join-Path $PSScriptRoot '..'); $root=(Get-Location).Path
$v=(Get-Content desktop/package.json -Raw|ConvertFrom-Json).version; $o="$root\out"; $app="$o\app"; New-Item -ItemType Directory -Force $o,"$root\shots"|Out-Null
Push-Location desktop; npm install --no-audit --no-fund; if($LASTEXITCODE){throw 'npm'}; Pop-Location
Copy-Item desktop/node_modules/electron/dist $app -Recurse; Rename-Item "$app\electron.exe" PLAYVIO.exe; Remove-Item "$app\resources\default_app.asar"; Get-ChildItem "$app\locales" -Exclude en-US.pak|Remove-Item
$a="$o\asar"; New-Item -ItemType Directory -Force "$a\ui","$a\node_modules\@koromix"|Out-Null
'main.js','order.js','preload.js','remote.html','icon.ico','icon.png','thumbar'|%{Copy-Item "desktop/$_" $a -Recurse}
'index.html','app.css','app.js','icons.js','logo.js','outfit.woff2','outfit-ext.woff2'|%{Copy-Item "ui/$_" "$a/ui"}
node -e "const p=require('./desktop/package.json');delete p.devDependencies;delete p.scripts;p.dependencies={qrcode:'*',koffi:'*'};require('fs').writeFileSync(process.argv[1],JSON.stringify(p))" "$a\package.json"
'qrcode','dijkstrajs','pngjs','koffi'|%{Copy-Item "desktop/node_modules/$_" "$a/node_modules" -Recurse}; Copy-Item desktop/node_modules/@koromix/koffi-win32-x64 "$a/node_modules/@koromix" -Recurse
Push-Location desktop; npx asar pack $a "$app\resources\app.asar" --unpack '*.node'; node ../build/stamp.js "$app\PLAYVIO.exe" $v; if($LASTEXITCODE){throw 'stamp'}; Pop-Location
New-Item -ItemType Directory -Force "$app\resources\engine","$app\resources\licences"|Out-Null
gh release download 2026-12-18-af46702b05 -R zhongfly/mpv-winbuild -p 'mpv-x86_64-2*.7z' -D $o; $z=(Get-ChildItem "$o\mpv-x86_64-2*.7z")[0]; 7z e $z.FullName mpv.exe "-o$app\resources\engine" -y|Out-Null
Copy-Item ui/shaders "$app\resources\shaders" -Recurse; Copy-Item NOTICE.txt "$app\resources\licences"; Copy-Item LICENSE "$app\resources\licences\GPL-3.txt"
Copy-Item desktop/msix/Assets $app -Recurse; (Get-Content desktop/msix/AppxManifest.xml -Raw).Replace('@VERSION@',$v)|Set-Content "$app\AppxManifest.xml" -Encoding utf8
$bin=(Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\makeappx.exe'|Sort-Object FullName)[-1].DirectoryName
Push-Location $app; & "$bin\makepri.exe" createconfig /cf "$o\pri.xml" /dq en-US /o|Out-Null; & "$bin\makepri.exe" new /pr $app /cf "$o\pri.xml" /of "$app\resources.pri" /o|Out-Null; Pop-Location
& "$bin\makeappx.exe" pack /d $app /p "$o\PLAYVIO-$v.msix" /o|Select-Object -Last 3; if($LASTEXITCODE){throw 'makeappx'}
# ---- open the app as a real package
reg add 'HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' /t REG_DWORD /f /v AllowDevelopmentWithoutDevLicense /d 1|Out-Null
Add-AppxPackage -Register "$app\AppxManifest.xml"; $f=(Get-AppxPackage NEXORALLC.PLAYVIOMediaPlayer).PackageFamilyName; "package $f"
$vid=[Environment]::GetFolderPath('MyVideos'); Copy-Item site/m/*.mp4 $vid
Add-Type @'
using System;using System.Runtime.InteropServices;
[ComImport,Guid("2e941141-7f97-4756-ba1d-9decde894a3d"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]interface IAAM{int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)]string id,[MarshalAs(UnmanagedType.LPWStr)]string args,int o,out uint pid);}
[ComImport,Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]class AAM{}
public static class Act{public static uint Go(string id,string a){uint p;Marshal.ThrowExceptionForHR(((IAAM)new AAM()).ActivateApplication(id,a,0,out p));return p;}}
'@
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
function Shot($n){$b=[Windows.Forms.SystemInformation]::VirtualScreen;$m=New-Object Drawing.Bitmap $b.Width,$b.Height;$g=[Drawing.Graphics]::FromImage($m);$g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size);$m.Save("$root\shots\$n.png");$g.Dispose()}
$p=[Act]::Go("$f!PLAYVIO",''); "pid $p"; Start-Sleep 20; Shot 'home'
[Act]::Go("$f!PLAYVIO",('"'+"$vid\neon.mp4"+'"'))|Out-Null; Start-Sleep 10; Shot 'play'; Get-Process PLAYVIO,mpv -ErrorAction SilentlyContinue|Format-Table Name,Id,WorkingSet64
if(-not(Get-Process PLAYVIO -ErrorAction SilentlyContinue)){throw 'app closed'}
Get-Process PLAYVIO,mpv -ErrorAction SilentlyContinue|Stop-Process -Force
(Get-FileHash "$o\PLAYVIO-$v.msix").Hash
