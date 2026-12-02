Set WshShell = CreateObject("WScript.Shell")
Set Fso = CreateObject("Scripting.FileSystemObject")
BridgeDir = Fso.GetParentFolderName(WScript.ScriptFullName)
WshShell.CurrentDirectory = BridgeDir
WshShell.Run "node """ & BridgeDir & "\server.js""", 0, False
