import { Paper } from "@mantine/core";
import { SectionLabel } from "../ui";
import { CheckTableBody } from "./CheckDrawer";
import type { PanelProps } from "./types";

/** Old console only: the check table inline. The new console opens it in CheckDrawer. */
export default function CheckTable({ view, send }: PanelProps) {
  if (!view.state.free) return null;
  return (
    <Paper withBorder p="md">
      <SectionLabel>Проверка</SectionLabel>
      <CheckTableBody view={view} send={send} />
    </Paper>
  );
}
