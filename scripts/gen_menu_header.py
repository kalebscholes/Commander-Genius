import pathlib
import sys

src = pathlib.Path(sys.argv[1])
dst = pathlib.Path(sys.argv[2])
data = src.read_bytes()
hexbytes = ", ".join(f"0x{b:02x}" for b in data)
dst.write_text(
    f"unsigned char gamelauncher_menu[] = {{{hexbytes}}};\n"
    f"unsigned int gamelauncher_menu_len = {len(data)};\n"
)
