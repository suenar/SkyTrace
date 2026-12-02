#!/usr/bin/env python3
import argparse
from pathlib import Path

from scripts.local_service import run_command, start


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Start SkyTrace in the background.")
    parser.add_argument("--database", type=Path, help="Path to an existing or new SQLite file.")
    parser.add_argument("--port", type=int, help="Loopback port (default: PORT or 3000).")
    args = parser.parse_args()
    run_command(lambda: start(args.database, args.port))
