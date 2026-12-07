# Automatic two-way sync

Builds on the OneDrive folder sync (`sync.rs`). Off until turned on under **Settings → Backups & restore → Automatic sync**, on each device. Devices take turns; nothing is merged.

## What happens

| When | Action | Condition |
| --- | --- | --- |
| NOU closes | send | something changed here, and no other device's copy is waiting |
| Two set times (05:30, 21:00) | send | same. With NOU closed, a Windows task runs `nou-desktop.exe --auto-sync` and may wake the PC |
| NOU opens | receive | another device's newer copy, and nothing changed here |
| While NOU is open | notice with **Update now** | same; the folder is checked every minute |
| Both changed | notice with **Choose which to keep** | nothing is sent or replaced until you choose |

Receiving saves a safety copy to the folder first, and the normal local rollback copy is kept.

There is no unattended receive while NOU is closed; it happens when NOU is next opened. There is no shutdown trigger.

## "Changed"

`sync::fingerprint` hashes the database rows, ignoring tables NOU writes by itself (`app_settings`, `audit_log`, `api_tokens`, `auto_state`, `checkin_events`, `schema_migrations`, the search index). Bot messages and proposals count as changes. Window settings travel with the next real change.

A device that has never synced with the folder counts as changed, so the first meeting of two devices always asks.

## The password

Saved only while automatic sync is on, in `<profile>/auto-sync.key`, protected with Windows DPAPI for the signed-in account. It is not in the database, the sync folder or any copy. Other programs running as the same Windows user could ask Windows to unprotect it.

## Limits

- Windows only. The PC must be signed in (locked is fine); wake from sleep depends on Windows allowing wake timers.
- OneDrive must be running to move files between devices.
- A send at closing time keeps the process alive for a few seconds after the window disappears; reopening in that moment reports that NOU is already running.
- Both devices need the same NOU version. After a database upgrade, expect to be asked once.
- With `NOU_PROFILE_DIR` set (test profiles) the Windows task is never created or removed.
