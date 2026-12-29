import { useEffect, useState, type ComponentType } from "react";
import { createFileRoute } from "@tanstack/react-router";

/** Samostatný admin ovládač. Načíta sa až na /admin, hráči jeho kód nesťahujú. */
export const Route = createFileRoute("/admin")({
  component: AdminHost,
  head: () => ({ meta: [{ title: "Ovládač · Parkizmus" }, { name: "robots", content: "noindex, nofollow" }] }),
});

function AdminHost() {
  const [App, setApp] = useState<ComponentType | null>(null);
  useEffect(() => {
    let dead = false;
    void import("@/admin/AdminApp").then((m) => { if (!dead) setApp(() => m.AdminApp); });
    return () => { dead = true; };
  }, []);
  return App ? <App /> : <div style={{ position: "fixed", inset: 0, background: "#080a0d" }} />;
}
