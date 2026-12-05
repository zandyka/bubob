Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "d:\coding\widget desktop\desktop"
WshShell.Run """D:\coding\widget desktop\desktop\node_modules\electron\dist\electron.exe"" ""d:\coding\widget desktop\desktop""", 0, False
