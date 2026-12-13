; Script Oficial do Instalador Inno Setup para 2T Draw
; 2T Studio Corporation

#define MyAppName "2T Draw"
#define MyAppVersion "2.0"
#define MyAppPublisher "2T Studio"
#define MyAppExeName "2TDraw.exe"
#define MyManualName "Manual_do_Usuario_2TDraw.pdf"

[Setup]
AppId={{8F9B6D3A-1B7A-4E90-A864-2T0000DRAW07}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\2T Draw
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
OutputDir=C:\Users\Tattoo\Desktop\2TDraw (Portatil)
OutputBaseFilename=Instalador_2TDraw_Setup
SetupIconFile=C:\Users\Tattoo\Desktop\2TDraw\logo.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "C:\Users\Tattoo\Desktop\2TDraw\dist\2TDraw\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "C:\Users\Tattoo\Desktop\2TDraw\dist\2TDraw\_internal\*"; DestDir: "{app}\_internal"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "C:\Users\Tattoo\Desktop\2TDraw\{#MyManualName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "C:\Users\Tattoo\Desktop\2TDraw\logo.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "C:\Users\Tattoo\Desktop\2TDraw\logo.png"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\logo.ico"
Name: "{group}\Manual do Usuário 2T Draw"; Filename: "{app}\{#MyManualName}"
Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\logo.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\{#MyManualName}"; Description: "Abrir o Manual do Usuário em PDF"; Flags: shellexec postinstall unchecked skipifsilent
