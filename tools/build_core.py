"""Compile core/garden.c -> core/garden.dll (Windows) or garden.so (other).

Usage:  python tools/build_core.py
Finds gcc on PATH, or falls back to the MSYS2 UCRT64 toolchain.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "core" / "garden.c"
OUT = ROOT / "core" / ("garden.dll" if os.name == "nt" else "garden.so")

CANDIDATES = [
    os.environ.get("CC"),
    shutil.which("gcc"),
    r"C:\msys64\ucrt64\bin\gcc.exe",
    r"C:\msys64\mingw64\bin\gcc.exe",
]


def find_gcc():
    for c in CANDIDATES:
        if c and Path(c).exists():
            return c
    sys.exit("gcc not found (set CC or install MSYS2 UCRT64 gcc)")


def main():
    gcc = find_gcc()
    cmd = [gcc, "-O2", "-Wall", "-Wextra", "-shared", "-static-libgcc", "-o", str(OUT), str(SRC)]
    if os.name != "nt":
        cmd += ["-lm"]
    print(">", " ".join(cmd))
    r = subprocess.run(cmd)
    if r.returncode != 0:
        sys.exit(r.returncode)
    print(f"built {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
