"""Typed failures. Codes are stable: callers may branch on them."""


class WorkerError(Exception):
    def __init__(self, code: str, message: str, page: int | None = None):
        super().__init__(message)
        self.code, self.message, self.page = code, message, page

    def to_dict(self) -> dict:
        d = {"code": self.code, "message": self.message}
        if self.page is not None:
            d["page"] = self.page
        return d


class JobPaused(Exception):
    """Return a claimed job to the queue without consuming an attempt."""
