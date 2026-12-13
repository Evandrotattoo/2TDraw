import os
from win32com.client import Dispatch

desktop = os.path.join(os.path.expanduser('~'), 'Desktop')
path = os.path.join(desktop, '2T Draw.lnk')
target = r'C:\Users\Tattoo\Desktop\2TDraw (Portatil)\2TDraw.exe'
work_dir = r'C:\Users\Tattoo\Desktop\2TDraw (Portatil)'
icon = r'C:\Users\Tattoo\Desktop\2TDraw (Portatil)\logo.ico'

shell = Dispatch('WScript.Shell')
shortcut = shell.CreateShortCut(path)
shortcut.Targetpath = target
shortcut.WorkingDirectory = work_dir
shortcut.IconLocation = f"{icon},0"
shortcut.Description = "2T Draw - Editor Vetorial Profissional"
shortcut.save()
print("Shortcut created successfully!")
