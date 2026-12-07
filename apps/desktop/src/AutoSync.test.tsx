// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoSyncNotice, AutoSyncSettings, type AutoStatus } from "./AutoSync";

const calls: { cmd: string; args: unknown }[] = [];
let status: AutoStatus;
const base = (over: Partial<AutoStatus> = {}): AutoStatus => ({ enabled: true, morning: "05:30", evening: "21:00", state: "idle", newer_at: null, last: null, settings_pending: false, ...over });
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args?: unknown) => {
    calls.push({ cmd, args });
    if (cmd === "autosync_status" || cmd === "autosync_enable" || cmd === "autosync_disable") return status;
    if (cmd === "app_settings_get_cmd") return [{ key: "nou-theme", value: "dark" }];
    return 0;
  },
}));
const called = (cmd: string) => calls.filter(c => c.cmd === cmd);
beforeEach(() => { calls.length = 0; status = base(); localStorage.clear(); });
afterEach(cleanup);

describe("automatic sync", () => {
  it("is turned on with the typed password and the two times", async () => {
    status = base({ enabled: false, state: "off" });
    render(<AutoSyncSettings password="a long shared password" ready onDone={() => {}} />);
    fireEvent.change(await screen.findByLabelText("Morning send time"), { target: { value: "06:15" } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on automatic sync" }));
    await waitFor(() => expect(called("autosync_enable")[0]?.args).toEqual({ password: "a long shared password", morning: "06:15", evening: "21:00" }));
  });
  it("cannot be turned on without a password", async () => {
    status = base({ enabled: false, state: "off" });
    render(<AutoSyncSettings password="" ready={false} onDone={() => {}} />);
    expect((await screen.findByRole("button", { name: "Turn on automatic sync" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("shows nothing when there is nothing to do", async () => {
    render(<AutoSyncNotice canUpdate onOpenSync={() => {}} />);
    await waitFor(() => expect(called("autosync_status").length).toBe(1));
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("offers the newer copy, but not while work here is unsaved", async () => {
    status = base({ state: "update", newer_at: 1_800_000_000 });
    const reload = vi.fn();
    const view = render(<AutoSyncNotice canUpdate={false} onOpenSync={() => {}} reload={reload} />);
    expect((await screen.findByRole("button", { name: "Update now" }) as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<AutoSyncNotice canUpdate onOpenSync={() => {}} reload={reload} />);
    fireEvent.click(screen.getByRole("button", { name: "Update now" }));
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(called("autosync_apply").length).toBe(1);
  });
  it("sends you to choose when both changed, and never applies by itself", async () => {
    status = base({ state: "conflict", newer_at: 1_800_000_000 });
    const open = vi.fn();
    render(<AutoSyncNotice canUpdate onOpenSync={open} />);
    fireEvent.click(await screen.findByRole("button", { name: "Choose which to keep" }));
    expect(open).toHaveBeenCalled();
    expect(called("autosync_apply").length).toBe(0);
  });
  it("takes over the other device's settings once after an update", async () => {
    status = base({ settings_pending: true });
    const reload = vi.fn();
    render(<AutoSyncNotice canUpdate onOpenSync={() => {}} reload={reload} />);
    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(localStorage.getItem("nou-theme")).toBe("dark");
    expect(called("autosync_settings_applied").length).toBe(1);
    expect(called("app_settings_save_cmd").length).toBe(0);
  });
});
