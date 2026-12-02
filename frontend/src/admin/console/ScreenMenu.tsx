import { Button, Menu, Modal, Stack, Switch, Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { Qr } from "../../components/Qr";
import { api } from "../../lib/api";
import { notifyApiError } from "../notify";
import type { PanelProps } from "./types";

/** «Экран ▾»: open the hall screen, its QR, and the toggles (join QR, leaderboard on top, music).
 * While the leaderboard or the join QR covers the screen, the button says so and turns yellow.
 * In the lobby the join QR is the lobby screen itself, not something on top: no mark then. */
export default function ScreenMenu({ view, send }: PanelProps) {
  const st = view.state;
  const [screenUrl, setScreenUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    api<{ url: string }>("GET", "/api/game/screen-link")
      .then((r) => setScreenUrl(r.url))
      .catch((e) => notifyApiError(e, "Не удалось получить ссылку на экран"));
  }, []);

  const leaderboard = st.overlay === "leaderboard";
  const qrOnTop = st.qr_visible && st.stage !== "lobby";
  const suffix = leaderboard ? " · рейтинг" : qrOnTop ? " · QR входа" : "";

  return (
    <>
      {/* a toggle keeps the menu open; returnFocus off: no focus left on the top bar for Space to press */}
      <Menu position="bottom-end" width={300} closeOnItemClick={false} returnFocus={false}>
        <Menu.Target>
          <Button variant={suffix ? "light" : "default"} color={suffix ? "yellow" : undefined} c={suffix ? "yellow.9" : undefined}>
            Экран ▾{suffix}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Item closeMenuOnClick disabled={!screenUrl} onClick={() => screenUrl && window.open(screenUrl, "tquiz-screen")}>
            Открыть окно экрана
          </Menu.Item>
          <Menu.Item closeMenuOnClick disabled={!screenUrl} onClick={() => setShowQr(true)}>
            QR экрана (для ТВ)
          </Menu.Item>
          <Menu.Divider />
          <Stack gap="sm" px="sm" py="xs">
            <Toggle label="QR входа" checked={st.qr_visible} onChange={() => send({ type: "show_qr", visible: !st.qr_visible })} />
            <Toggle
              label="Рейтинг поверх всего"
              checked={leaderboard}
              onChange={() => send({ type: "set_overlay", overlay: leaderboard ? null : "leaderboard" })}
            />
            <Toggle
              label="Музыка"
              checked={st.music !== null && !st.music_paused}
              disabled={st.music === null}
              onChange={() => send({ type: "music_toggle" })}
            />
          </Stack>
        </Menu.Dropdown>
      </Menu>

      <Modal opened={showQr && !!screenUrl} onClose={() => setShowQr(false)} title="Откройте ссылку на ТВ или проекторе">
        {screenUrl && (
          <Stack align="center">
            <Qr value={screenUrl} size={260} />
            <Text style={{ wordBreak: "break-all" }} ta="center">
              {screenUrl}
            </Text>
            <Button variant="default" onClick={() => setShowQr(false)}>
              Закрыть
            </Button>
          </Stack>
        )}
      </Modal>
    </>
  );
}

/** A switch row of the menu: the whole row is its label, the switch sits at the right edge. */
function Toggle(props: { label: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <Switch
      label={props.label}
      labelPosition="left"
      size="md"
      checked={props.checked}
      disabled={props.disabled}
      onChange={props.onChange}
      styles={{ labelWrapper: { flex: 1 } }}
    />
  );
}
