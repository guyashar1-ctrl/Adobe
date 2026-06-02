' Adobe for desktop - silent launcher
' Double-click this file to launch the application without a console window.

Set objShell = CreateObject("WScript.Shell")
Set objFSO = CreateObject("Scripting.FileSystemObject")

' Resolve the directory this script lives in
strScriptPath = objFSO.GetParentFolderName(WScript.ScriptFullName)

' Build the command: cd to project folder, install deps if missing, then start the app
strCmd = "cmd /c cd /d """ & strScriptPath & """ && " & _
         "(if not exist node_modules (npm install)) && " & _
         "npm start"

' 0 = hidden window, False = don't wait for it to finish
objShell.Run strCmd, 0, False
