param(
    [string]$Sdk = "$env:USERPROFILE\AppData\Local\Android\Sdk",
    [string]$Jdk = 'C:\Program Files\Java\jdk-17'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$build = Join-Path $PSScriptRoot 'build'
$tools = Join-Path $Sdk 'build-tools\35.0.1'
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
$env:JAVA_HOME = $Jdk
$env:Path = "$Jdk\bin;$env:Path"
function Invoke-BuildTool([string]$command, [string[]]$arguments) {
    & $command @arguments
    if ($LASTEXITCODE -ne 0) { throw "Build failed: $command ($LASTEXITCODE)" }
}
New-Item -ItemType Directory -Force $build, "$build\classes", "$build\assets\web", "$build\dex", "$root\downloads" | Out-Null
foreach ($file in @('index.html','app.js','style.css','storage.js','timer.js','meal-plan.js','imports.js','shopping-list.js','shopping-categories.js','workout-design.js','workout-planning.js','manifest.webmanifest')) {
    Copy-Item (Join-Path $root $file) "$build\assets\web\$file" -Force
}
Copy-Item "$root\icons" "$build\assets\web" -Recurse -Force
Invoke-BuildTool "$tools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$build\resources.zip")
Invoke-BuildTool "$tools\aapt2.exe" @('link','-o',"$build\unsigned.apk",'-I',$platform,'--manifest',"$PSScriptRoot\AndroidManifest.xml","$build\resources.zip")
$sources = @(Get-ChildItem "$PSScriptRoot\src" -Recurse -Filter *.java | ForEach-Object FullName)
Invoke-BuildTool "$Jdk\bin\javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-classpath',$platform,'-d',"$build\classes") + $sources)
$classes = @(Get-ChildItem "$build\classes" -Recurse -Filter *.class | ForEach-Object FullName)
Invoke-BuildTool "$tools\d8.bat" (@('--lib',$platform,'--min-api','26','--output',"$build\dex") + $classes)
Invoke-BuildTool "$Jdk\bin\jar.exe" @('uf',"$build\unsigned.apk",'-C',"$build\dex",'classes.dex','-C',$build,'assets')
Invoke-BuildTool "$tools\zipalign.exe" @('-f','-p','4',"$build\unsigned.apk","$build\aligned.apk")
$key = Join-Path $PSScriptRoot 'fitlog-local.p12'
if (!(Test-Path $key)) {
    Invoke-BuildTool "$Jdk\bin\keytool.exe" @('-genkeypair','-keystore',$key,'-storetype','PKCS12','-storepass','fitlog-local','-keypass','fitlog-local','-alias','fitlog','-keyalg','RSA','-keysize','2048','-validity','10000','-dname','CN=FitLog Local')
}
Invoke-BuildTool "$tools\apksigner.bat" @('sign','--v4-signing-enabled','false','--ks',$key,'--ks-pass','pass:fitlog-local','--key-pass','pass:fitlog-local','--out',"$root\downloads\FitLog.apk","$build\aligned.apk")
Invoke-BuildTool "$tools\apksigner.bat" @('verify','--verbose',"$root\downloads\FitLog.apk")
