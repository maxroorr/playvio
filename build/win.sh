#!/bin/bash
set -e
R=/home/claude/playvio; D=$R/desktop; O=$R/build/win; V=$(node -p "require('$D/package.json').version")
rm -rf $O && mkdir -p $O/app && cd $O/app && unzip -qo /root/dl/el-win.zip
find locales -name '*.pak' ! -name 'en-US.pak' -delete; rm -f resources/default_app.asar
mv electron.exe PLAYVIO.exe
A=$R/build/asar; rm -rf $A; mkdir -p $A/node_modules $A/ui
cp $D/{main.js,order.js,preload.js,remote.html,package.json,icon.ico,icon.png} $A/; cp -r $D/thumbar $A/
cp $R/ui/{index.html,app.css,app.js,icons.js,logo.js,outfit.woff2,outfit-ext.woff2} $A/ui/
cd $A && node -e "const p=require('./package.json');delete p.devDependencies;delete p.scripts;p.dependencies={qrcode:'*',koffi:'*'};require('fs').writeFileSync('package.json',JSON.stringify(p))"
for m in qrcode dijkstrajs pngjs; do cp -r $D/node_modules/$m node_modules/; done
mkdir -p node_modules/koffi node_modules/@koromix; cp $D/node_modules/koffi/{package.json,index.*,indirect.*,LICENSE.txt} node_modules/koffi/; (cd $D/node_modules/koffi && cp --parents $(find src -name '*.cjs' -o -name '*.js' -o -name '*.json') $A/node_modules/koffi/); cp -r $D/node_modules/@koromix/koffi-win32-x64 node_modules/@koromix/; rm -f node_modules/@koromix/koffi-win32-x64/win32_x64/koffi.lib
$D/node_modules/.bin/asar pack $A $O/app/resources/app.asar --unpack '*.node'
[ -n "$ASAR_ONLY" ] && exit 0
mkdir -p $O/app/resources/{engine,shaders,licences}; cp /root/dl/w/mpv.exe $O/app/resources/engine/; cp $R/ui/shaders/*.glsl $O/app/resources/shaders/
cp $R/build/NOTICE.txt $O/app/resources/licences/; cp /usr/share/common-licenses/GPL-3 $O/app/resources/licences/GPL-3.txt; cp /usr/share/common-licenses/GPL-2 $O/app/resources/licences/GPL-2.txt; cp $D/node_modules/@fontsource-variable/outfit/LICENSE $O/app/resources/licences/Outfit-OFL.txt; cp $D/node_modules/lucide-static/LICENSE $O/app/resources/licences/Lucide-ISC.txt
cd $D && node $R/build/stamp.js $O/app/PLAYVIO.exe $V
cd $R/build && makensis -V2 -DVER=$V setup.nsi
ls -la $R/out
