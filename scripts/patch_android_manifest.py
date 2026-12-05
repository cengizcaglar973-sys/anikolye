from pathlib import Path
import xml.etree.ElementTree as ET

path = Path("android/app/src/main/AndroidManifest.xml")
tree = ET.parse(path)
root = tree.getroot()
android = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", "http://schemas.android.com/apk/res/android")
permissions = [
    ("android.permission.INTERNET", None),
    ("android.permission.CAMERA", None),
    ("android.permission.RECORD_AUDIO", None),
    ("android.permission.BLUETOOTH", "30"),
    ("android.permission.BLUETOOTH_ADMIN", "30"),
    ("android.permission.BLUETOOTH_SCAN", None),
    ("android.permission.BLUETOOTH_CONNECT", None),
    ("android.permission.ACCESS_FINE_LOCATION", "30")
]
existing = {node.get(android + "name") for node in root.findall("uses-permission")}
for name, max_sdk in permissions:
    if name not in existing:
        node = ET.Element("uses-permission", {android + "name": name})
        if max_sdk: node.set(android + "maxSdkVersion", max_sdk)
        root.insert(0, node)
app = root.find("application")
if app is not None: app.set(android + "usesCleartextTraffic", "true")
tree.write(path, encoding="utf-8", xml_declaration=True)
