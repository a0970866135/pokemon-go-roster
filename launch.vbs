' Start local server hidden (ASCII only; no non-ASCII path on the command line)
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
sh.CurrentDirectory = fso.GetParentFolderName(WScript.ScriptFullName)
node = "node"
For Each p In Array(sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe", sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\nodejs\node.exe")
  If fso.FileExists(p) Then node = """" & p & """"
Next
sh.Run node & " server.js", 0, False
