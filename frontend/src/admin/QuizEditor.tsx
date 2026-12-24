import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Divider,
  Fieldset,
  FileButton,
  Flex,
  Group,
  NavLink,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, uploadMedia } from "../lib/api";
import { plainText } from "../lib/markup";
import type { EditorPayload, QuestionData, RoundData } from "../lib/types";
import { AutoTextInput, SaveIndicator, SaveTrackerContext, type SaveTracker } from "./autosave";
import { confirmDialog, newRoundDialog, promptDialog } from "./dialogs";
import { notifyApiError, notifyError } from "./notify";
import QuestionForm from "./QuestionForm";
import { incompleteCount, missingParts } from "./questionStatus";
import { moveItem } from "./reorder";
import QuizAppearance from "./QuizAppearance";
import RoundSettings from "./RoundSettings";
import { ROUND_KINDS } from "./roundKinds";
import { INITIAL_SAVE_STATE, saveReducer } from "./saving";
import { startGame } from "./startGame";
import { SectionLabel } from "./ui";

type Selection = { kind: "round"; id: number } | { kind: "question"; id: number } | null;

/** On a wide screen the editor fits the window under the app header: the page does not scroll, its two columns do. */
const EDITOR_HEIGHT = "calc(100dvh - var(--app-shell-header-offset, 0rem) - 2 * var(--app-shell-padding, 0rem))";

/** Cells in a row of a jeopardy theme in the tree: five values and «+». */
const JEOPARDY_GRID_COLS = 6;

/** Sends an editor change; resolves to the new payload, or null when it failed (the error is already shown). */
export type Mutate = (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) => Promise<EditorPayload | null>;

/** Small icon button for tree rows; stops the click from selecting the row underneath. */
function RowAction(props: { title?: string; onClick: () => void; children: ReactNode }) {
  return (
    <ActionIcon
      variant="subtle"
      color="gray"
      size="sm"
      title={props.title}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      {props.children}
    </ActionIcon>
  );
}

export default function QuizEditor() {
  const { id } = useParams();
  const quizId = Number(id);
  const navigate = useNavigate();
  const [payload, setPayload] = useState<EditorPayload | null>(null);
  const [selection, setSelection] = useState<Selection>(null);

  const load = useCallback(() => {
    api<EditorPayload>("GET", `/api/quizzes/${quizId}`)
      .then(setPayload)
      .catch((e) => notifyApiError(e, "Не удалось загрузить квиз"));
  }, [quizId]);
  useEffect(load, [load]);

  const [saveState, dispatchSave] = useReducer(saveReducer, INITIAL_SAVE_STATE);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const unloading = useRef(false);

  /**
   * Every change goes through here, one request at a time: the server's answers arrive in the order the
   * changes were made, so an older payload never replaces a newer one. Returns the new payload, null on error.
   */
  const request = useCallback(
    (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown, fallback = "Ошибка сохранения") => {
      const run = async (): Promise<EditorPayload | null> => {
        dispatchSave({ type: "sent" });
        try {
          const p = await api<EditorPayload>(method, path, body, { keepalive: unloading.current });
          setPayload(p);
          dispatchSave({ type: "done", ok: true });
          return p;
        } catch (e) {
          notifyApiError(e, fallback);
          dispatchSave({ type: "done", ok: false });
          return null;
        }
      };
      // the page is going away: no waiting in the queue, the request has to start now
      if (unloading.current) return run();
      const result = queue.current.then(run);
      queue.current = result;
      return result;
    },
    [],
  );

  const mutate: Mutate = useCallback((method, path, body) => request(method, path, body), [request]);

  // fields report the edits waiting for their timer and flush them when the page unloads
  const waiting = useRef(new Set<object>());
  const flushes = useRef(new Set<() => void>());
  const tracker = useMemo<SaveTracker>(
    () => ({
      setWaiting(key, isWaiting) {
        const set = waiting.current;
        const before = set.size;
        if (isWaiting) set.add(key);
        else set.delete(key);
        if (set.size !== before) dispatchSave({ type: "waiting", count: set.size });
      },
      register(flush) {
        flushes.current.add(flush);
        return () => flushes.current.delete(flush);
      },
    }),
    [],
  );
  useEffect(() => {
    const onHide = () => {
      unloading.current = true;
      for (const flush of flushes.current) flush();
      unloading.current = false;
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  /** Drag and drop of a free-input question: the list shows the new order at once, the server's answer replaces it. */
  const moveQuestion = async (round: RoundData, from: number, to: number) => {
    if (from === to) return;
    const question = round.questions[from];
    setPayload((p) =>
      p && {
        ...p,
        quiz: { ...p.quiz, rounds: p.quiz.rounds.map((r) => (r.id === round.id ? { ...r, questions: moveItem(r.questions, from, to) } : r)) },
      },
    );
    if (!(await mutate("POST", `/api/questions/${question.id}/move-to`, { index: to }))) load();
  };

  if (!payload) return null;
  const { quiz, locked } = payload;
  const isSelected = (kind: "round" | "question", itemId: number) => selection?.kind === kind && selection.id === itemId;

  const selectedRound: RoundData | undefined =
    selection?.kind === "round" ? quiz.rounds.find((r) => r.id === selection.id) : undefined;
  let selectedQuestion: QuestionData | undefined;
  let questionRound: RoundData | undefined;
  // the form panel's caption: where the selected item is
  let panelTitle = "";
  if (selectedRound) panelTitle = `Тур ${quiz.rounds.indexOf(selectedRound) + 1} · ${ROUND_KINDS[selectedRound.kind].title}`;
  if (selection?.kind === "question") {
    quiz.rounds.forEach((r, ri) => {
      if (r.kind === "jeopardy") {
        for (const c of r.categories) {
          const found = c.questions.find((q) => q.id === selection.id);
          if (!found) continue;
          selectedQuestion = found;
          questionRound = r;
          panelTitle = `Тур ${ri + 1} · ${c.name || "Без названия"} · ${found.value}`;
        }
      } else {
        const qi = r.questions.findIndex((q) => q.id === selection.id);
        if (qi < 0) return;
        selectedQuestion = r.questions[qi];
        questionRound = r;
        panelTitle = `Тур ${ri + 1} · вопрос ${qi + 1}`;
      }
    });
  }

  const addRound = async () => {
    const choice = await newRoundDialog();
    if (!choice) return;
    const before = new Set(quiz.rounds.map((r) => r.id));
    const p = await request("POST", `/api/quizzes/${quizId}/rounds`, choice);
    // the new round opens in the form at once
    const created = p?.quiz.rounds.find((r) => !before.has(r.id));
    if (created) setSelection({ kind: "round", id: created.id });
  };

  const renameCategory = async (categoryId: number, current: string) => {
    const name = await promptDialog({ title: "Переименовать тему", label: "Название", initial: current });
    if (name !== null && name !== current) mutate("PATCH", `/api/categories/${categoryId}`, { name });
  };

  const deleteCategory = async (categoryId: number, name: string) => {
    const ok = await confirmDialog({
      title: `Удалить тему «${name}»?`,
      message: "Вместе с ней удалятся все её вопросы.",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (ok) mutate("DELETE", `/api/categories/${categoryId}`);
  };

  const addCategory = async (roundId: number) => {
    const name = await promptDialog({ title: "Новая тема", label: "Название", confirmLabel: "Добавить" });
    if (name !== null) mutate("POST", `/api/rounds/${roundId}/categories`, { name });
  };

  const addQuestion = async (round: RoundData, categoryId?: number) => {
    const before = new Set(
      (round.kind === "jeopardy" ? round.categories.flatMap((c) => c.questions) : round.questions).map((q) => q.id),
    );
    const p = await request("POST", `/api/rounds/${round.id}/questions`, { category_id: categoryId ?? null }, "Ошибка");
    const r = p?.quiz.rounds.find((x) => x.id === round.id);
    const all = r ? (r.kind === "jeopardy" ? r.categories.flatMap((c) => c.questions) : r.questions) : [];
    const created = all.find((q) => !before.has(q.id));
    if (created) setSelection({ kind: "question", id: created.id });
  };

  const uploadLogo = async (file: File | null) => {
    if (!file) return;
    try {
      const media = await uploadMedia(file);
      if (media.kind !== "image") {
        notifyError("Эмблема должна быть картинкой");
        return;
      }
      await mutate("PATCH", `/api/quizzes/${quizId}`, { logo_filename: media.filename });
    } catch (e) {
      notifyApiError(e, "Не удалось загрузить файл");
    }
  };

  const start = async () => {
    try {
      if (await startGame(quizId)) navigate("/admin/game");
    } catch (e) {
      notifyApiError(e, "Не удалось начать игру");
    }
  };

  const editor = (
    <Stack h={{ md: EDITOR_HEIGHT }}>
      {locked && (
        <Alert color="yellow" variant="light">
          Идёт игра — редактирование недоступно
        </Alert>
      )}

      <Group wrap="nowrap">
        <Avatar src={quiz.logo?.url} size={40} />
        <AutoTextInput
          flex={1}
          miw={120}
          size="md"
          maxLength={200}
          disabled={locked}
          value={quiz.title}
          styles={{ input: { fontSize: "var(--mantine-font-size-xl)", fontWeight: 700 } }}
          // a quiz always has a title: an empty field saves nothing and shows the saved one on blur
          onSave={(v) => (v.trim() ? mutate("PATCH", `/api/quizzes/${quizId}`, { title: v.trim() }).then((p) => p !== null) : undefined)}
        />
        <FileButton accept="image/*" onChange={uploadLogo} disabled={locked}>
          {(props) => (
            <Button variant="default" {...props}>
              Загрузить эмблему
            </Button>
          )}
        </FileButton>
        {quiz.logo && (
          <Button
            variant="default"
            disabled={locked}
            onClick={() => mutate("PATCH", `/api/quizzes/${quizId}`, { logo_filename: null })}
          >
            Убрать эмблему
          </Button>
        )}
        <Button onClick={start}>Начать игру</Button>
      </Group>

      <Paper withBorder px="md" py="sm">
        <QuizAppearance quiz={quiz} locked={locked} mutate={mutate} />
      </Paper>

      {/* one scroll per column; the scrollbar takes its own room and never covers a button */}
      <Flex flex={{ md: 1 }} mih={0} gap="md" direction={{ base: "column", md: "row" }}>
        <Fieldset variant="unstyled" disabled={locked} m={0} flex={{ md: 1 }} miw={0}>
          <Paper withBorder h="100%" component={Stack} gap={0}>
            <Group px="md" py="xs">
              <SectionLabel mb={0}>Туры</SectionLabel>
            </Group>
            <Divider />
            <ScrollArea flex={1} mih={0} scrollbars="y" offsetScrollbars="present">
              <Stack gap="sm" p="sm">
                {quiz.rounds.map((r, i) => (
                  <div key={r.id}>
                    <NavLink
                      component="div"
                      color="blue"
                      bdrs="sm"
                      noWrap
                      active={isSelected("round", r.id)}
                      onClick={() => setSelection({ kind: "round", id: r.id })}
                      label={
                        <Text span fw={600}>
                          {i + 1}. {r.title || "Без названия"}
                        </Text>
                      }
                      // under the title, not beside it: a third badge would cut the round title off
                      description={
                        incompleteCount(r) > 0 && (
                          <Text span size="xs" c="orange.7">
                            не заполнено: {incompleteCount(r)}
                          </Text>
                        )
                      }
                      rightSection={
                        <Group gap={4} wrap="nowrap">
                          <Badge>{ROUND_KINDS[r.kind].short}</Badge>
                          {r.kind === "free" && r.stakes && <Badge color="yellow">ставки</Badge>}
                          <RowAction title="Выше" onClick={() => mutate("POST", `/api/rounds/${r.id}/move`, { delta: -1 })}>
                            ↑
                          </RowAction>
                          <RowAction title="Ниже" onClick={() => mutate("POST", `/api/rounds/${r.id}/move`, { delta: 1 })}>
                            ↓
                          </RowAction>
                        </Group>
                      }
                    />
                    <Stack gap={2} pl="md">
                      {r.kind === "jeopardy" ? (
                        <>
                          {r.categories.map((c) => (
                            <div key={c.id}>
                              <Group gap={4} wrap="nowrap" px="sm" py={4}>
                                <Text flex={1} truncate>
                                  {c.name || "Без названия"}
                                </Text>
                                <RowAction title="Переименовать" onClick={() => renameCategory(c.id, c.name)}>
                                  ✎
                                </RowAction>
                                <RowAction onClick={() => mutate("POST", `/api/categories/${c.id}/move`, { delta: -1 })}>
                                  ↑
                                </RowAction>
                                <RowAction onClick={() => mutate("POST", `/api/categories/${c.id}/move`, { delta: 1 })}>
                                  ↓
                                </RowAction>
                                <RowAction title="Удалить тему" onClick={() => deleteCategory(c.id, c.name)}>
                                  ✕
                                </RowAction>
                              </Group>
                              {/* equal columns, the marks on a line of their own: a cell never changes its size */}
                              <SimpleGrid cols={JEOPARDY_GRID_COLS} spacing={4} verticalSpacing={4} px="sm" pb="xs">
                                {c.questions.map((q) => {
                                  const missing = missingParts(q);
                                  const selected = isSelected("question", q.id);
                                  const incomplete = missing.length > 0 && !selected;
                                  return (
                                    <Button
                                      key={q.id}
                                      size="compact-sm"
                                      h="auto"
                                      px={0}
                                      py={2}
                                      variant={selected ? "filled" : incomplete ? "light" : "default"}
                                      color={incomplete ? "orange" : undefined}
                                      // a light button has no border of its own: the secret's dash takes the text colour
                                      style={q.is_secret ? { borderStyle: "dashed", ...(incomplete && { borderColor: "currentColor" }) } : undefined}
                                      title={missing.length > 0 ? `Не заполнено: ${missing.join(", ")}` : plainText(q.text)}
                                      onClick={() => setSelection({ kind: "question", id: q.id })}
                                    >
                                      <Stack gap={0} align="center">
                                        <span>{q.value}</span>
                                        <Text span fz={11} lh="14px" h={14}>
                                          {[q.is_secret && "🎁", q.media && (q.media.kind === "audio" ? "♪" : "▣")]
                                            .filter(Boolean)
                                            .join(" ")}
                                        </Text>
                                      </Stack>
                                    </Button>
                                  );
                                })}
                                <Button size="compact-sm" h="auto" variant="default" onClick={() => addQuestion(r, c.id)}>
                                  +
                                </Button>
                              </SimpleGrid>
                            </div>
                          ))}
                          <AddButton onClick={() => addCategory(r.id)}>+ тема</AddButton>
                        </>
                      ) : (
                        <>
                          <DragDropContext onDragEnd={(res) => res.destination && void moveQuestion(r, res.source.index, res.destination.index)}>
                            <Droppable droppableId={`round-${r.id}`}>
                              {(drop) => (
                                <Box ref={drop.innerRef} {...drop.droppableProps}>
                                  {r.questions.map((q, qi) => {
                                    const missing = missingParts(q);
                                    return (
                                      <Draggable key={q.id} draggableId={String(q.id)} index={qi} isDragDisabled={locked}>
                                        {(drag) => (
                                          // padding, not a gap: the drag library measures the boxes of the rows
                                          <Box ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps} pb={2}>
                                            <NavLink
                                              component="div"
                                              color="blue"
                                              bdrs="sm"
                                              noWrap
                                              active={isSelected("question", q.id)}
                                              onClick={() => setSelection({ kind: "question", id: q.id })}
                                              label={
                                                <>
                                                  {qi + 1}.{" "}
                                                  {plainText(q.text) || (
                                                    <Text span c="dimmed" inherit>
                                                      пустой вопрос
                                                    </Text>
                                                  )}
                                                </>
                                              }
                                              title={missing.length > 0 ? `Не заполнено: ${missing.join(", ")}` : undefined}
                                              rightSection={
                                                (q.options.length > 0 || q.media || missing.length > 0) && (
                                                  <Group gap={4} wrap="nowrap">
                                                    {/* just a mark: what is missing is in the row's tooltip */}
                                                    {missing.length > 0 && (
                                                      <Badge color="orange" variant="filled" circle aria-label="Вопрос заполнен не до конца">
                                                        !
                                                      </Badge>
                                                    )}
                                                    {q.options.length > 0 && <Badge>варианты</Badge>}
                                                    {q.media && <Badge>{q.media.kind === "audio" ? "♪" : "▣"}</Badge>}
                                                  </Group>
                                                )
                                              }
                                            />
                                          </Box>
                                        )}
                                      </Draggable>
                                    );
                                  })}
                                  {drop.placeholder}
                                </Box>
                              )}
                            </Droppable>
                          </DragDropContext>
                          <AddButton onClick={() => addQuestion(r)}>+ вопрос</AddButton>
                        </>
                      )}
                    </Stack>
                  </div>
                ))}
                <Button variant="light" color="blue" onClick={addRound}>
                  + тур
                </Button>
              </Stack>
            </ScrollArea>
          </Paper>
        </Fieldset>

        <Fieldset variant="unstyled" disabled={locked} m={0} flex={{ md: 2 }} miw={0}>
          <Paper withBorder h="100%">
            <Stack h="100%" gap={0}>
              <Group justify="space-between" wrap="nowrap" px="md" py="xs">
                <SectionLabel mb={0}>{panelTitle || "Редактор"}</SectionLabel>
                <SaveIndicator state={saveState} />
              </Group>
              <Divider />
              {/* a new selection starts at the top of its form */}
              <ScrollArea
                key={selection ? `${selection.kind}-${selection.id}` : "none"}
                flex={1}
                mih={0}
                scrollbars="y"
                offsetScrollbars="present"
              >
                <Box p="md">
                  {selectedRound && (
                    <RoundSettings
                      key={selectedRound.id}
                      round={selectedRound}
                      mutate={mutate}
                      onDeleted={() => setSelection(null)}
                    />
                  )}
                  {selectedQuestion && questionRound && (
                    <QuestionForm
                      key={selectedQuestion.id}
                      question={selectedQuestion}
                      round={questionRound}
                      rounds={quiz.rounds}
                      mutate={mutate}
                      onDeleted={() => setSelection(null)}
                      onSelect={(questionId) => setSelection({ kind: "question", id: questionId })}
                    />
                  )}
                  {!selectedRound && !selectedQuestion && <Text c="dimmed">Выберите тур или вопрос слева.</Text>}
                </Box>
              </ScrollArea>
            </Stack>
          </Paper>
        </Fieldset>
      </Flex>
    </Stack>
  );
  // the fields report their edits for the save status and get flushed when the page unloads
  return <SaveTrackerContext.Provider value={tracker}>{editor}</SaveTrackerContext.Provider>;
}

function AddButton(props: { onClick: () => void; children: ReactNode }) {
  return (
    <Box>
      <Button variant="subtle" color="gray" size="compact-sm" onClick={props.onClick}>
        {props.children}
      </Button>
    </Box>
  );
}
