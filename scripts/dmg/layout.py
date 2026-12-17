# Loaded by dmgbuild. Keep these coordinates in sync with background.swift.
import os

app = os.path.abspath("AirTrackpad.app")
files = [app]
symlinks = {"Applications": "/Applications"}
icon = os.path.join(app, "Contents", "Resources", "AppIcon.icns")
background = os.path.abspath("install.png")
format = "UDZO"
filesystem = "HFS+"
icon_size = 112
text_size = 14
window_rect = ((160, 150), (660, 400))
icon_locations = {"AirTrackpad.app": (163, 208), "Applications": (497, 208)}
