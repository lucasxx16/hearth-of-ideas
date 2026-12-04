from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import argparse
import json
import re
import shutil

ROOM_SHA = "02f4e2e659640445d40a78de0f494a9025e23cd82c8f4d876fd1a9daeb871b27"
CLIP = re.compile(r"(?:room|wardrobe)-[a-z0-9-]+\.webm\Z")

def install(archive: Path) -> None:
    app = Path(__file__).resolve().parent.parent
    public = app / "public" / "assets"
    assert sha256((public / "rooms" / "hearth-main.png").read_bytes()).hexdigest() == ROOM_SHA, "Wrong room art"
    dest = public / "hearth-h3"
    with ZipFile(archive) as z:
        filenames = z.namelist()
        if len(set(filenames)) != len(filenames) or 'sources.json' not in filenames:
            raise ValueError("Not a complete Hearth H3 bundle")
        with TemporaryDirectory(dir=public) as temp:
            tmp = Path(temp)
            raw = z.read("sources.json")
            manifest = json.loads(raw)
            if manifest.get("referenceRoomSHA256") != ROOM_SHA:
                raise ValueError("Reference room digest differs")
            allowed = {"sources.json"}
            for row in manifest["files"]:
                name = row["file"]
                if not CLIP.fullmatch(name) or name in allowed:
                    raise ValueError("Unexpected clip name")
                allowed.add(name)
                expected = row["size"]
                if not 0 < expected < 5_000_000 or z.getinfo(name).file_size != expected:
                    raise ValueError("Unexpected clip size: " + name)
                data = z.read(name)
                if sha256(data).hexdigest() != row["sha256"] or not data.startswith(bytes.fromhex("1a45dfa3")):
                    raise ValueError("Artifact digest/container check failed: " + name)
                (tmp / name).write_bytes(data)
            if set(filenames) != allowed:
                raise ValueError("Unlisted files in bundle")
            dest.mkdir(exist_ok=True)
            for name in sorted(allowed - {"sources.json"}):
                (tmp / name).replace(dest / name)
            (tmp / "sources.json").write_bytes(raw)
            (tmp / "sources.json").replace(dest / "sources.json")
    print(f"Installed {len(allowed) - 1} validated clips into {dest}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Install a reviewed Hearth H3 game-motion bundle.")
    parser.add_argument("bundle", type=Path)
    install(parser.parse_args().bundle)
