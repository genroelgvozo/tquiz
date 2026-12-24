"""SQLModel tables."""

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


DEFAULT_CELL_VALUES = [100, 200, 300, 400, 500]
DEFAULT_THEME = {"bg": "#FBF5EA", "text": "#2B2420", "accent": "#E2552F", "second": "#2F7FA8"}  # Сливки


class Quiz(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    title: str
    logo_filename: str | None = None
    theme: dict = Field(default_factory=lambda: dict(DEFAULT_THEME), sa_column=Column(JSON, nullable=False))
    background_filename: str | None = None
    lobby_music_filename: str | None = None


class Round(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    quiz_id: int = Field(index=True, foreign_key="quiz.id")
    position: int = 0
    title: str = ""
    kind: str  # "jeopardy" | "free"
    # jeopardy settings
    minus_on_wrong: bool = False
    buzzer_mode: str = "bar"  # "instant" | "bar"
    bar_seconds: int = 5
    cell_values: list[int] = Field(
        default_factory=lambda: list(DEFAULT_CELL_VALUES), sa_column=Column(JSON, nullable=False)
    )
    # free-input settings
    discuss_seconds: int = 60
    input_seconds: int = 15
    stakes: bool = False
    answer_each: bool = False  # the answer is shown on the screen after each question, no review
    auto_timer: bool = False  # the timer starts as soon as a question opens for the first time
    # appearance
    background_filename: str | None = None
    intro_music_filename: str | None = None
    think_music_filename: str | None = None
    typewriter: bool = False
    type_speed: int = 15


class Category(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    round_id: int = Field(index=True, foreign_key="round.id")
    position: int = 0
    name: str = ""


class Question(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    round_id: int = Field(index=True, foreign_key="round.id")
    category_id: int | None = Field(default=None, index=True, foreign_key="category.id")
    position: int = 0
    text: str = ""
    text_left: bool = False  # the lines of the text start at one left edge (a poem), the block stays centred
    answer: str = ""
    media_filename: str | None = None
    media_kind: str | None = None  # "image" | "audio"
    # shown on the screen instead of the question's media once the answer is shown
    answer_media_filename: str | None = None
    answer_media_kind: str | None = None
    answer_in_place: bool = False  # the screen shows the answer instead of the question's text, not under it
    # jeopardy
    wanted: bool = False  # the screen shows the question, then the answer, on the «Wanted» sheet
    value: int = 0
    is_secret: bool = False
    # hints 1–2 of a plain question: {"media_filename", "media_kind", "text", "value"}; the question itself is not a hint
    stages: list[dict] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    # free input
    nominal: int = 1
    bonus: int = 0  # extra points for the additional answer, 0: no bonus
    bonus_answer: str = ""
    alt_answers: str = ""  # also accepted by auto-scoring, one per line; never leaves the admin
    options: list[str] = Field(default_factory=list, sa_column=Column(JSON, nullable=False))
    correct_option: int | None = None
    discuss_seconds: int | None = None
    input_seconds: int | None = None
    auto_timer: bool | None = None  # None: as the round says


class ActiveGame(SQLModel, table=True):
    id: int = Field(default=1, primary_key=True)
    quiz_id: int
    state_json: str
    updated_at: float
