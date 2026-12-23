; Built by build.ps1. Installs for the current user, so no administrator rights are needed.
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
[Setup]
SourceDir=..
AppId={{7C0B5B0E-3E0B-4C1C-9B0D-5C1F6E2B7A41}
AppName=Tempo Chess
AppVersion={#AppVersion}
AppPublisher=Tempo Chess contributors
DefaultDirName={autopf}\Tempo Chess
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
LicenseFile=LICENSE
OutputDir=build
OutputBaseFilename=Tempo-Setup-{#AppVersion}
SetupIconFile=assets\chess.ico
UninstallDisplayIcon={app}\assets\chess.ico
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no

[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\packages"
Type: filesandordirs; Name: "{app}\python"
Type: filesandordirs; Name: "{app}\dist"
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\extension"
; Versions before 1.2 kept the code in the main folder.
Type: files; Name: "{app}\*.py"
Type: filesandordirs; Name: "{app}\__pycache__"

[Files]
Source: "build\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
; AppUserModelID must match APP_ID in window.py.
Name: "{autoprograms}\Tempo Chess"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\server\server.py"" --app"; WorkingDir: "{app}"; IconFilename: "{app}\assets\chess.ico"; AppUserModelID: "MSEdge.127.0.0.1_/.browser.Default"
Name: "{autodesktop}\Tempo Chess"; Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\server\server.py"" --app"; WorkingDir: "{app}"; IconFilename: "{app}\assets\chess.ico"; AppUserModelID: "MSEdge.127.0.0.1_/.browser.Default"; Tasks: desktopicon

[Run]
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\server\server.py"" --app"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,Tempo Chess}"; Flags: nowait postinstall skipifsilent
; Updates started from inside Tempo open it again.
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\server\server.py"" --app"; WorkingDir: "{app}"; Flags: nowait; Check: IsUpdate

[UninstallRun]
Filename: "{app}\python\pythonw.exe"; Parameters: """{app}\server\stop.py"""; RunOnceId: "StopServer"; Flags: waituntilterminated

[UninstallDelete]
Type: filesandordirs; Name: "{app}\server"
Type: filesandordirs; Name: "{app}\extension"
Type: filesandordirs; Name: "{app}\packages"
Type: filesandordirs; Name: "{app}\python"

[Code]
function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:UPDATE|0}') = '1';
end;

procedure StopServer(Script: String);
var
  Code: Integer;
begin
  if FileExists(Script) then
    Exec(ExpandConstant('{app}\python\pythonw.exe'), '"' + Script + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  { An upgrade cannot replace files while the old server is running. }
  StopServer(ExpandConstant('{app}\server\stop.py'));
  StopServer(ExpandConstant('{app}\stop.py'));
  Result := '';
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if (Step = usPostUninstall) and DirExists(ExpandConstant('{localappdata}\TempoChess')) then
    if SuppressibleMsgBox('Also delete your downloaded games, training history, AI coach and Chess.com sign-in?', mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
      DelTree(ExpandConstant('{localappdata}\TempoChess'), True, True, True);
end;
