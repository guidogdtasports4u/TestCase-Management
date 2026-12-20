import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

os.environ.setdefault("TESTCASES_ROOT_PATH", "")
from main import app as api_app

FRONTEND_DIR = Path(
    os.getenv(
        "TESTCASES_FRONTEND_DIR",
        str(Path(__file__).resolve().parent.parent / "frontend"),
    )
)

app = FastAPI(title="Testcase Manager")
app.mount("/api", api_app)

if FRONTEND_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
