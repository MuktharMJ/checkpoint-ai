"""Checkpoint AI backend package."""

import uvicorn

from backend.main import app, create_app


def main() -> None:
    """Run the development server via uvicorn."""
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)


__all__ = ["app", "create_app", "main"]
