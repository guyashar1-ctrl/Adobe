' Adobe for desktop - launcher
' Double-click to open the application.
'  * If the app has already been built, it opens immediately.
'  * On the very first run it builds itself once, in a visible window,
'    and creates a desktop shortcut.

Option Explicit

Dim objShell, objFSO, strScriptPath, strApp, strBat

Set objShell = CreateObject("WScript.Shell")
Set objFSO = CreateObject("Scripting.FileSystemObject")

strScriptPath = objFSO.GetParentFolderName(WScript.ScriptFullName)
objShell.CurrentDirectory = strScriptPath

strApp = objFSO.BuildPath(strScriptPath, "out\Adobe for desktop-win32-x64\Adobe for desktop.exe")
strBat = objFSO.BuildPath(strScriptPath, "Adobe for desktop.bat")

If objFSO.FileExists(strApp) Then
    ' Normal case: start the real application, no console window at all.
    objShell.Run """" & strApp & """", 1, False
Else
    ' First run: show the build so the user can see progress and any error.
    objShell.Run """" & strBat & """", 1, False
End If

Set objShell = Nothing
Set objFSO = Nothing
