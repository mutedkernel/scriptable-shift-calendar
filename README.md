# Shift Calendar for Scriptable

See your next shifts on your iPhone Home Screen and tap to open a monthly
calendar. You enter your schedule once a month in a simple text file.

[Repository](https://github.com/mutedkernel/scriptable-shift-calendar) · [Changelog](CHANGELOG.md)

![Platform](https://img.shields.io/badge/Platform-iOS-black)
![Scriptable](https://img.shields.io/badge/Scriptable-JavaScript-blue)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

## What it does

- Shows today and tomorrow in a small, medium or large widget. The large one
  adds the next five days.
- Shows when your next shift starts (medium and large widgets).
- Opens a monthly calendar with shift details and a count of each shift type.
- Handles night shifts, also across months, and late shifts past midnight.
- Works offline with the last schedule it loaded.
- Warns you about missing days and mistakes in your schedule.
- Follows light and dark mode, with colors you can change.

## Screenshots

### Light mode

<p align="center">
  <img src="screenshots/small-widget-light.png" width="190" alt="Small widget, light mode">
  <img src="screenshots/medium-widget-light.png" width="380" alt="Medium widget, light mode">
</p>

<p align="center">
  <img src="screenshots/large-widget-light.png" width="280" alt="Large widget, light mode">
  <img src="screenshots/monthly-calendar-light.png" width="280" alt="Monthly calendar, light mode">
</p>

### Dark mode

<p align="center">
  <img src="screenshots/small-widget-dark.png" width="190" alt="Small widget, dark mode">
  <img src="screenshots/medium-widget-dark.png" width="380" alt="Medium widget, dark mode">
</p>

<p align="center">
  <img src="screenshots/large-widget-dark.png" width="280" alt="Large widget, dark mode">
  <img src="screenshots/monthly-calendar-dark.png" width="280" alt="Monthly calendar, dark mode">
</p>

The author confirms that the schedules pictured above are fictional.

## Installation

You need an iPhone with [Scriptable](https://scriptable.app/) and iCloud Drive
enabled. Open Scriptable once so its iCloud Drive folder is available.

1. Open [Shift Calendar.js](https://github.com/mutedkernel/scriptable-shift-calendar/blob/main/Shift%20Calendar.js)
   and select **Download raw file**. Save it as `Shift Calendar.js` in
   **iCloud Drive → Scriptable** using Files.
2. In Files, create a new folder in iCloud Drive, for example `Shift Plans`.
   Use it only for your schedules.
3. In Scriptable settings, create a **File Bookmark** named `Shifts` that
   points to this folder.
4. [Create your first schedule](#create-your-schedule) in that folder.
5. Run **Shift Calendar** in Scriptable. The calendar opens. Expand any
   warning at the top to see what is missing.
6. Add a small, medium or large Scriptable widget to your Home Screen. Edit
   the widget, select **Shift Calendar** and set the tap action to run the
   script.

## Create your schedule

Each month is one text file, for example `2027-01.json` for January 2027.
The easiest way is to change the example file. Start with the current month.

You need an app that can edit plain text files in iCloud Drive, for example
[Runestone](https://apps.apple.com/app/id1548193893). You can also edit the
files on a computer that syncs with your iCloud Drive.

1. Open [2030-04.json](examples/2030-04.json), select **Download raw file**
   and save it in your schedule folder.
2. In Files, touch and hold the file, tap **Rename** and enter your year and
   month, for example `2027-01.json`. The name must end in `.json`, not
   `.json.txt`. If you cannot see the ending, turn on file extensions under
   **View Options** in the Files menu.
3. Open the file in your editor. In the second line, change `"2030-04"` to
   the same month as in the file name, for example `"2027-01"`.
4. Replace the example shifts with your own, one line per shift. For example,
   `[1, "early", "06:00", "14:00"]` means day 1, early shift, 06:00 to 14:00.
5. List your days off by number after `"free"`, for example `[5, 7, 10]`.
   Check that every day of the month is covered. The example has only 30 days.
6. Save and run **Shift Calendar** in Scriptable to check the result.

Repeat this for each new month and keep the previous file.

**Watch out for two things.** Put a comma after every shift except the last
one. Use straight quotes (`"`), not curly ones (`“ ”`). If your keyboard adds
curly quotes, turn off **Smart Punctuation** in the iPhone keyboard settings.

### Shift types

| Type | Description |
|------|-------------|
| `early` | Early shift |
| `day` | Day shift |
| `late` | Late shift |
| `night` | Overnight shift |
| `free` | Day off |

### Complete example

This fictional month is identical to [2030-04.json](examples/2030-04.json).

```json
{
  "2030-04": {
    "shifts": [
      [1, "early", "06:00", "14:00"],
      [2, "late", "14:00", "22:00"],
      [3, "night", "22:00", "06:00"],
      [6, "day", "08:00", "16:00"],
      [8, "early", "06:00", "14:00"],
      [9, "early", "06:00", "14:00"],
      [11, "late", "14:00", "22:00"],
      [12, "night", "22:00", "06:00"],
      [15, "day", "08:00", "16:00"],
      [16, "day", "08:00", "16:00"],
      [18, "late", "14:00", "22:00"],
      [19, "night", "22:00", "06:00"],
      [22, "early", "06:00", "14:00"],
      [23, "late", "14:00", "22:00"],
      [24, "night", "22:00", "06:00"],
      [27, "day", "08:00", "16:00"],
      [29, "early", "06:00", "14:00"],
      [30, "early", "06:00", "14:00"]
    ],
    "free": [5, 7, 10, 14, 17, 21, 26, 28]
  }
}
```

### Rules

- Every day needs a shift or an entry in `free`. Other days appear as
  **No schedule** and cause a warning.
- Times use the 24-hour clock (`HH:MM`).
- A `night` shift always ends the next day. That day needs no entry of its
  own, but you can list it as `free`. The widget then shows the end of the
  shift until it is over and **Off** afterwards.
- A `late` shift may end at or after midnight, for example `"16:00", "00:30"`,
  if it lasts no more than 12 hours. The next day needs its own entry as usual.
- A day can have several shifts if they do not overlap. No shift may start on
  a day listed as `free`.

One mistake invalidates the whole month, so check the calendar after editing.

## Troubleshooting

Run the script in Scriptable after each fix. The widget updates when iOS next
refreshes it.

| Message | What to do |
|---------|------------|
| **Check schedule** | The widget has no schedule to show. Follow the line below it, listed next. |
| No monthly schedules in folder | Check that the files are in the bookmarked folder itself, not in a subfolder, and are named like `2027-01.json`. |
| No valid schedules available | Every file has a mistake. Check the month in the second line, commas, quotes, times and overlapping shifts. |
| Check folder access… | Check that the File Bookmark is named `Shifts` and still points to your folder. |
| Folder unavailable and no offline schedule | Open the folder in Files while online, then run the script again. |
| Cache clearing enabled | Set `clearCache` back to `false`. |
| **⚠ 1 warning** (or more) | Tap the widget and expand the warning. It names missing days, missing months or the month with a mistake. |
| **Cache** 5 h | iCloud could not be read. You see the last loaded schedule, here 5 hours old. |
| **⚠ Stale cache** | The offline copy is older than 24 hours. Open the schedule folder in Files while online. |
| **No schedule** | This day has no entry, or its month is missing or has a mistake. |
| **Next shift unknown** | There is a day without an entry before your next shift, or no later shift is entered. |

## Configuration

Customize the `CONFIG` object at the beginning of the script.

| Setting | Description |
|---------|-------------|
| `name` | Widget display name |
| `bookmark` | Scriptable File Bookmark name |
| `timeZone` | Device zone by default. For a fixed schedule, use an IANA zone supported by Intl, e.g. `"Europe/Berlin"`. |
| `calendarInApp` | Enable the interactive calendar |
| `previewSize` | `small`, `medium` or `large` in the app |
| `previewDate` | App-only date as `"YYYY-MM-DD"` at noon, or `null` |
| `showNextShift` | Show the next start in medium and large widgets |
| `refreshMinutes` | Requested widget refresh interval |
| `minNightHours`, `maxNightHours` | Allowed overnight duration in wall-clock hours (default 1–24) |
| `clearCache` | Enable the in-app cache removal prompt |
| `staleHours` | Cache age warning threshold |
| `palette` | Custom widget colors |

### Try the example month

The example lies in the future, so the widget cannot show it on your Home
Screen. To see it in the app, copy the unchanged example into your schedule
folder, set `previewDate` to `"2030-04-01"` and run the script. To preview a
widget instead of the calendar, also set `calendarInApp` to `false`. Afterwards
restore `previewDate: null` and `calendarInApp: true` and delete the example.
Until then, warnings about months missing in between are normal.

## Privacy

Your schedules stay in your iCloud Drive and on your device. The script makes
no network requests of its own and uses no analytics or advertising. For
offline use it keeps an unencrypted copy inside Scriptable. Anyone who can see
your Home Screen can see your shifts.

## Limitations

- Times are displayed as entered. For refresh and shift selection, the
  first occurrence of a repeated local time wins. A skipped time advances
  by the clock change (for example 02:30 becomes 03:30 in a one-hour gap).
  iOS controls actual widget refresh timing.
- The summary counts shift starts, free days and unknown days. Overnight
  endings are not counted twice. It does not calculate payroll or hours.
- iPad behavior has not been verified.

## Technical details

### Offline copy

The copy holds your plans, read times, the bookmark name and the folder path.
It is used only if iCloud cannot be read and the bookmark still points to the
same folder. Files with mistakes are never replaced by an older copy. Deleting
a schedule file also removes it from the copy the next time the script can
read the folder.

To delete the copy, set `clearCache: true`, run the script in the app, confirm
and set it back to `false`. Your files in iCloud are not changed. Do this
before you use the same folder for a different schedule.

### File limits

- Up to 36 monthly files of up to 32 KiB each, encoded as UTF-8.
- Up to 128 shifts per month, in years 1000–9999.
- Each file has one month with both `shifts` and `free`. The only optional
  field is `schemaVersion: 1`.
- The next-shift search stops at the first unknown day or after 370 days.

## Development

With Node.js 22 or later, run these commands from the repository root.
No package installation is needed.

```sh
node --input-type=module --check < "Shift Calendar.js"
node --test
```

Tests simulate Scriptable APIs and the calendar DOM. Verify the widgets,
bookmark access and offline behavior on a real device before release.
[Report an issue](https://github.com/mutedkernel/scriptable-shift-calendar/issues)
using fictional schedules only.

## License

Copyright (c) 2026 mutedkernel

The code is available under the [MIT License](LICENSE). Apple and Scriptable
retain the rights to their respective assets.
