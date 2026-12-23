"""Bounded social history, independent of training grades and paid providers."""
import json
from time import time


def new_village():
    return {
        "stage": 0, "gardener": 1, "revision": 0,
        "affinity": [[0] * 6 for _ in range(6)],
        "memories": [[] for _ in range(6)],
        "events": [],
    }


class VillageRepository:
    def __init__(self, connect):
        self.connect = connect
        with connect() as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS villages (
                    owner_id TEXT NOT NULL, direction TEXT NOT NULL, snapshot TEXT NOT NULL,
                    PRIMARY KEY(owner_id, direction)
                )
            """)

    @staticmethod
    def _read(db, owner, direction):
        row = db.execute("SELECT snapshot FROM villages WHERE owner_id=? AND direction=?",
                         (owner, direction)).fetchone()
        return json.loads(row[0]) if row else new_village()

    def get(self, owner, direction):
        with self.connect() as db:
            return self._read(db, owner, direction)

    def update(self, owner, direction, revision, *, legacy=None, encounter=None):
        # Compare inside the write transaction. Replays and stale tabs never
        # duplicate a memory, roll back the tree, or overwrite a newer snapshot.
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            state = self._read(db, owner, direction)
            if revision != state["revision"]:
                return state
            if legacy:
                if state["stage"] >= legacy["stage"]:
                    return state
                state.update(legacy)
            else:
                actor, partner, kind = encounter
                if kind in ("plant", "water", "harvest"):
                    expected = ("plant", "water", "water", "harvest")[state["stage"]]
                    if kind != expected:
                        return state
                    state["stage"] = min(3, state["stage"] + 1)
                    state["gardener"] = partner
                moment = {"actor": actor, "partner": partner, "kind": kind, "time": int(time())}
                state["events"] = [moment, *state["events"][:11]]
                for i, j in ((actor, partner), (partner, actor)):
                    memories = state["memories"][i]
                    # Helping someone fulfil a wish earns a little more trust.
                    gain = 2 if i == actor else 1
                    if memories and memories[0]["kind"] == kind:
                        gain = 1
                    row = state["affinity"][i]
                    row[j] = min(100, row[j] + gain)
                    state["memories"][i] = [moment, *memories[:4]]
            state["revision"] += 1
            db.execute("""
                INSERT INTO villages(owner_id, direction, snapshot) VALUES (?,?,?)
                ON CONFLICT(owner_id, direction) DO UPDATE SET snapshot=excluded.snapshot
            """, (owner, direction, json.dumps(state)))
            return state

