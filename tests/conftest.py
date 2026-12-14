"""Point the server at a throwaway database before any test imports it."""
import os
import tempfile

os.environ["ADVENTURE_DB_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="adventure-tests-"), "test.db"
)
