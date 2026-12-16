# Zoho Attendance Helper

A simple Chrome extension that displays your remaining attendance time and expected full-day completion time in Zoho People.

## Features

- Displays attendance information in the Zoho header.
- Calculates worked time using punch-in and punch-out entries.
- Handles ongoing attendance entries.
- Shows remaining time to complete the full day.
- Shows expected completion time.
- Refresh button to fetch the latest attendance.

## Project Structure

```text
zoho-attendance-helper/
├── manifest.json
├── content.js
├── styles.css
└── README.md
```

## Installation

1. Download or copy the project folder.
2. Open Google Chrome.
3. Navigate to `chrome://extensions`.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select the `zoho-attendance-helper` folder.

## How to Use

1. Log in to Zoho People.
2. Open the Attendance Entry Summary page.
3. The attendance indicator will appear in the top navigation bar.
4. Click the refresh icon to get the latest attendance details.

## Updating

After modifying any extension file:

1. Open `chrome://extensions`.
2. Find **Zoho Attendance Helper**.
3. Click the reload icon.
4. Refresh the Zoho People page.

## Note

You must be logged in to Zoho People for the extension to fetch attendance details.