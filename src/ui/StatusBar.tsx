import type { Labels } from "../i18n/messages.ts";

export function StatusBar({ t, status, temporary, units, groups }: {
  t: Labels; status: keyof Labels; temporary: boolean; units: number; groups: number;
}) {
  const error = !["ready", "busy", "cancelled", "opened", "saved", "exported"].includes(status);
  return <footer>
    <span className="local"><i />{t.offlineLabel}</span>
    <span role="status" className={error ? "error" : ""}>{t[status]}{temporary && " · " + t.temporary}</span>
    <div className="spacer" />
    <span>{units} {t.units}</span>
    <span>{groups} {t.groups}</span>
  </footer>;
}
