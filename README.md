# MemeGrab — Vlipsy Meme Bulk Downloader

MemeGrab is a premium, glassmorphic web tool designed for bulk downloading video memes from [Vlipsy](https://vlipsy.com/). It makes it easy to gather large numbers of memes for video creation (e.g., YouTube compilations) by integrating directly with **Internet Download Manager (IDM)** for high-speed automated queuing, with a direct server-side download option as a fallback.

## Features

- **🔥 Glassmorphic Dark UI**: Modern responsive design with micro-animations, built using vanilla CSS.
- **🎬 Hover to Preview**: Hovering over any meme card automatically plays its video preview.
- **⚡ IDM Integration**: Add selected clips straight to your Internet Download Manager queue and run it instantly.
- **📂 Fallback Direct Download**: Save clips directly to your local workspace if IDM is not installed.
- **⚙️ Settings Configuration**: Set a custom IDM path, output download folder, and select whether to download videos with or without Vlipsy watermarks.
- **🚀 Zero-Dependency Backend**: Powered by Python's standard library (no pip packages required).

## Getting Started

### Prerequisites

- Python 3.x installed.
- (Optional) Internet Download Manager (IDM) on Windows.

### Installation & Run

1. Clone or download this repository to your local machine.
2. Run the application:
   ```bash
   python server.py
   ```
3. Open your browser and navigate to:
   ```
   http://localhost:3456
   ```

### Project Structure

- `server.py`: Python stdlib HTTP server for proxying API calls, serving assets, and interacting with IDM.
- `public/`: Frontend assets (HTML, CSS, JS).
  - `index.html`: Main UI markup.
  - `style.css`: Theme, animations, grid layouts.
  - `app.js`: Main frontend logic & API interaction.
