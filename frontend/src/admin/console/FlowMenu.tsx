import { ActionIcon, Box, Menu } from "@mantine/core";
import { useNavigate } from "react-router-dom";
import { runStep } from "./actions";
import { menuItems } from "./step";
import type { PanelProps } from "./types";

/** «⋯»: the steps that are not expected right now and the rare jumps, all with their usual confirmations.
 * With nothing to offer the button is gone, but its place stays so «Экран ▾» does not move. */
export default function FlowMenu({ view, send }: PanelProps) {
  const navigate = useNavigate();
  const items = menuItems(view);
  if (items.length === 0) return <Box w={36} />;
  return (
    <Menu position="bottom-end" returnFocus={false}>
      <Menu.Target>
        <ActionIcon variant="default" size="input-sm" aria-label="Ещё">
          ⋯
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {items.map((it) => (
          <Menu.Item key={it.action} onClick={() => void runStep(view, it.action, send, () => navigate("/admin"))}>
            {it.label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
