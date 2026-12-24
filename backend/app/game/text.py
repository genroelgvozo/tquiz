import re
import string

_PUNCT = string.punctuation + "«»„“”‘’‚—–…№"
_TABLE = str.maketrans({ch: " " for ch in _PUNCT})

# **a piece** marked in the editor, see frontend/src/lib/markup.ts
_MARK = re.compile(r"\*\*(.+?)\*\*", re.DOTALL)


def normalize_answer(s: str) -> str:
    """Loose form for comparing answers: case, ё/е, punctuation, quotes, spacing and marks are ignored."""
    s = _MARK.sub(r"\1", s)
    s = s.casefold().replace("ё", "е").translate(_TABLE)
    return " ".join(s.split())
