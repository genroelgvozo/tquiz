import {
  AccordionChevron,
  AspectRatio,
  BackgroundImage,
  Box,
  Collapse,
  ColorInput,
  ColorSwatch,
  Flex,
  Group,
  SimpleGrid,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { QRCodeSVG } from "qrcode.react";
import { useState, type ReactNode } from "react";
import { THEME_PRESETS, presetOf, themeVars } from "../lib/theme";
import type { QuizData, Theme } from "../lib/types";
import MediaField from "./MediaField";
import type { Mutate } from "./QuizEditor";
import { SectionLabel } from "./ui";

const COLOR_FIELDS: { key: keyof Theme; label: string }[] = [
  { key: "bg", label: "Фон" },
  { key: "text", label: "Текст" },
  { key: "accent", label: "Акцент" },
  { key: "second", label: "Цвет ввода" },
];

/** The hall screen's lobby in miniature: the quiz background (or the theme colour) and the palette's colours. */
function ScreenPreview({ quiz }: { quiz: QuizData }) {
  const { bg, text, accent, second } = quiz.theme;
  const surface = themeVars(quiz.theme)["--surface"];
  const lobby: ReactNode = (
    <Group h="100%" wrap="nowrap" gap="sm" px="md">
      <Stack flex={1} miw={0} gap={6}>
        <Text fz={17} fw={800} lh={1.1} c={accent} lineClamp={2}>
          {quiz.title}
        </Text>
        <Box w={28} h={4} bdrs="xl" bg={second} />
        <Text fz={9} fw={600} c={text}>
          Сканируйте, чтобы войти
        </Text>
        <Group gap={4}>
          {["Команда 1", "Команда 2"].map((name) => (
            <Text key={name} span fz={9} fw={600} px={6} py={2} bdrs="xl" bg={surface} c={text}>
              <Text span inherit c={accent}>
                ✓
              </Text>{" "}
              {name}
            </Text>
          ))}
        </Group>
      </Stack>
      <Box p={5} bg="white" bdrs="xs" lh={0}>
        <QRCodeSVG value={`${window.location.origin}/play`} size={44} marginSize={0} />
      </Box>
    </Group>
  );
  return (
    <AspectRatio ratio={16 / 9}>
      {quiz.background ? (
        <BackgroundImage src={quiz.background.url} radius="sm">
          {lobby}
        </BackgroundImage>
      ) : (
        <Box bg={bg} bdrs="sm" bd="1px solid var(--mantine-color-default-border)">
          {lobby}
        </Box>
      )}
    </AspectRatio>
  );
}

/** Theme, background and lobby music of the quiz: one line with the palette, the controls fold out on click. */
export default function QuizAppearance({ quiz, locked, mutate }: { quiz: QuizData; locked: boolean; mutate: Mutate }) {
  const path = `/api/quizzes/${quiz.id}`;
  const active = presetOf(quiz.theme);
  const paletteName = THEME_PRESETS.find((p) => p.id === active)?.name ?? "своя палитра";
  const [opened, setOpened] = useState(false);

  return (
    <Stack gap={0}>
      <UnstyledButton w="100%" onClick={() => setOpened((o) => !o)} aria-expanded={opened}>
        <Group gap="sm" wrap="nowrap">
          <SectionLabel mb={0}>Оформление</SectionLabel>
          <Group gap={4} wrap="nowrap">
            {[quiz.theme.bg, quiz.theme.text, quiz.theme.accent, quiz.theme.second].map((c, i) => (
              <ColorSwatch key={i} color={c} size={14} withShadow={false} />
            ))}
          </Group>
          <Text size="sm">{paletteName}</Text>
          {(quiz.background || quiz.lobby_music) && (
            <Text size="xs" c="dimmed">
              {[quiz.background && "свой фон", quiz.lobby_music && "музыка лобби"].filter(Boolean).join(", ")}
            </Text>
          )}
          <Box ml="auto" c="dimmed" lh={0}>
            <AccordionChevron style={{ transform: opened ? "rotate(180deg)" : undefined }} />
          </Box>
        </Group>
      </UnstyledButton>

      <Collapse in={opened}>
        <Flex gap="lg" pt="md" direction={{ base: "column", md: "row" }} align={{ md: "flex-start" }}>
          <Stack flex={1} miw={0}>
            <SimpleGrid cols={{ base: 2, sm: 4 }}>
              {THEME_PRESETS.map((p) => (
                <UnstyledButton
                  key={p.id}
                  disabled={locked}
                  onClick={() => mutate("PATCH", path, { theme: p.theme })}
                  p="xs"
                  bd={
                    active === p.id
                      ? "2px solid var(--mantine-primary-color-filled)"
                      : "1px solid var(--mantine-color-default-border)"
                  }
                  bdrs="sm"
                >
                  <Group gap={0} mb={6} wrap="nowrap" h={14}>
                    {[p.theme.bg, p.theme.text, p.theme.accent, p.theme.second].map((c, i) => (
                      <Box key={i} flex={1} h="100%" bg={c} />
                    ))}
                  </Group>
                  <Text size="sm" fw={active === p.id ? 700 : 400}>
                    {p.name}
                  </Text>
                </UnstyledButton>
              ))}
            </SimpleGrid>
            <SimpleGrid cols={{ base: 2, sm: 4 }}>
              {COLOR_FIELDS.map((f) => (
                <ColorInput
                  key={`${f.key}-${quiz.theme[f.key]}`}
                  label={f.label}
                  format="hex"
                  disabled={locked}
                  defaultValue={quiz.theme[f.key]}
                  onChangeEnd={(v) => {
                    if (v.toLowerCase() !== quiz.theme[f.key].toLowerCase()) {
                      mutate("PATCH", path, { theme: { ...quiz.theme, [f.key]: v } });
                    }
                  }}
                />
              ))}
            </SimpleGrid>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <MediaField
                label="Фон по умолчанию"
                description="лучше 1920×1080, украшения по краям, центр спокойный"
                kind="image"
                value={quiz.background}
                disabled={locked}
                onChange={(f) => mutate("PATCH", path, { background_filename: f })}
              />
              <MediaField
                label="Музыка лобби"
                kind="audio"
                value={quiz.lobby_music}
                disabled={locked}
                onChange={(f) => mutate("PATCH", path, { lobby_music_filename: f })}
              />
            </SimpleGrid>
          </Stack>
          <Stack gap={4} w={{ md: 300 }}>
            <ScreenPreview quiz={quiz} />
            <Text size="xs" c="dimmed">
              Так экран выглядит в лобби
            </Text>
          </Stack>
        </Flex>
      </Collapse>
    </Stack>
  );
}
