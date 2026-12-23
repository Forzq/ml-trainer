"""Composition facade for the question index and training history repositories."""
import hashlib
import json

from app.core.config import Settings
from app.progress.catalog import ProgressCatalog
from app.questions.catalog import load_all_cards as load_cards
from app.search.embeddings import Embeddings
from app.search.index import QuestionIndex
from app.storage.history import HistoryRepository
from app.storage.village import VillageRepository


class Store:
    def __init__(self, settings: Settings):
        self.cards = load_cards()
        if len({card["id"] for card in self.cards}) != len(self.cards):
            raise ValueError("Question IDs must be unique across directions")
        self.progress_catalog = ProgressCatalog(self.cards)
        catalog_bytes = json.dumps(self.cards, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        self.catalog_version = hashlib.sha256(catalog_bytes).hexdigest()
        settings.data_dir.mkdir(parents=True, exist_ok=True)
        self.embeddings = Embeddings(settings)
        self.index = QuestionIndex(settings, self.cards, self.embeddings)
        self.by_id = self.index.by_id
        self.vectors = self.index.vectors
        self.collection = self.index.collection
        self.db_path = settings.data_dir / "history.sqlite3"
        try:
            self.history_repository = HistoryRepository(self.db_path, self.by_id)
            self.village = VillageRepository(self.connect)
            self.legacy_cards = self.history_repository.legacy_cards
            self.seed()
        except Exception:
            self.index.close()
            raise

    def connect(self):
        return self.history_repository.connect()

    def seed(self):
        return self.index.seed()

    def search(self, query="", topic="all", level="all", *, direction="ml"):
        return self.index.search(query, topic, level, direction=direction)

    def stats(self, owner="", direction="ml"):
        return self.history_repository.stats(owner, direction)

    def history(self, page=1, page_size=30, *, owner="", direction="ml"):
        return self.history_repository.history(page, page_size, owner=owner, direction=direction)

    def question_grades(self, owner="", direction="ml"):
        return self.history_repository.question_grades(owner, direction)

    def close(self):
        self.index.close()
