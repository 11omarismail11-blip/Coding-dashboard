# Liquid Glass Command Center

A beautiful, Apple-style **liquid glass** app for chatting with and building software using **Claude Code** and **Codex**, right on your own computer.

- 💬 **General Chat** works like the Claude or ChatGPT website: ask questions, write, brainstorm. No folder needed.
- 📁 **Project Workspace** points the AI at a real folder on your computer. It can read your files, create new ones, edit code, run commands and build whole apps, and you watch every step live.
- 🫧 **Real WebGL liquid glass** with light refraction, rainbow edge fringing, curved 3D bevels and highlights, all adjustable live in the **Glass Studio**.

Everything runs locally on your machine. Your files never leave your computer except through the AI tool you choose (Claude Code or Codex), just like using them in a terminal.

---

## Step 1: Download from GitHub

1. On this project's GitHub page, click the green **`<> Code`** button.
2. Click **Download ZIP**.
3. Find the ZIP in your **Downloads** folder and **unzip it**:
   - **Mac:** double-click the ZIP.
   - **Windows:** right-click the ZIP → **Extract All…** → **Extract**.
4. Move the unzipped folder somewhere handy, like your Desktop or Documents.

> ⚠️ **Windows:** run the app from the *extracted* folder, not from inside the ZIP.

---

## Step 2: Quick prerequisites (one time only)

### a) Install Node.js

Download the **LTS** version from **[nodejs.org](https://nodejs.org)** and install it with the default options.

Mac users with Homebrew can run `brew install node` instead.

### b) Install and sign in to at least one AI tool

You need **Claude Code** *or* **Codex** (or both). Open **Terminal** (Mac) or **PowerShell** (Windows) and run:

**Claude Code** (needs a Claude Pro/Max plan or an Anthropic API account):

```bash
npm install -g @anthropic-ai/claude-code
claude
```

Running `claude` the first time opens a sign-in in your browser. Finish it, then type `/exit` to leave.

**Codex** (needs a ChatGPT plan or an OpenAI API key):

```bash
npm install -g @openai/codex
codex login
```

That's it. You never need to touch the terminal again.

---

## Step 3: Launch on Mac 🍎

Double-click **`Start-Command-Center.command`**.

The first launch installs everything and builds the app, which takes **2–4 minutes**. After that it starts in seconds. Your browser opens at **http://localhost:3000** automatically.

**If macOS says it's from an "unidentified developer" or "can't be opened":**

- **Right-click** (or Control-click) `Start-Command-Center.command` → **Open** → **Open**. You only need to do this once.
- If it says you **don't have permission** or nothing happens, open **Terminal**, type `chmod +x ` (with a space after it), drag the file into the Terminal window, and press **Enter**. Then double-click it again.
- Still stuck? In Terminal, type `bash ` (with a space), drag the file in, and press **Enter**. This always works.

Keep the Terminal window open while you use the app. Closing it stops the app.

---

## Step 4: Launch on Windows 🪟

Double-click **`Start-Command-Center.bat`**.

The first launch installs everything and builds the app, which takes **2–4 minutes**. After that it starts in seconds. Your browser opens at **http://localhost:3000** automatically.

**If Windows shows "Windows protected your PC":** click **More info** → **Run anyway**. You only need to do this once.

Keep the black window open while you use the app. Closing it stops the app.

---

## Using it

| Where | What it does |
| --- | --- |
| **Top bar: Chat / Project** | Switch between general chat and working inside a folder. |
| **Top bar: Claude Code / Codex** | Pick which AI to use. A green dot means it's installed and ready. |
| **Top bar: folder button** | Open any folder on your computer (browse, or paste a path). |
| **Top bar: + New** | Create a brand-new empty project folder and start building, e.g. *"Build me a to-do app"*. |
| **Top bar: Studio** | Glass Studio: presets, optical sliders, wallpapers, your own image or video background. |
| **Left panel** | Your project's real files. Click to preview, 📎 to attach a file to your message. |
| **Prompt bar: modes** (Project only) | 🛡 **Default** asks before edits and commands · 📋 **Plan** only plans, never edits · ⚡ **Auto-Accept** builds freely, editing files and running commands without asking. |
| **Ctrl + K** (⌘ + K on Mac) | Command palette for everything. |

When the AI wants to do something that needs permission in **Default** mode, you'll see an **Approve & continue** button.

### Glass Studio

- **Presets:** Clear Crystal, Apple Frosted, Prism Edge, Smoked Glass, Dome Lens.
- **Optics:** blur, refraction, chromatic aberration, bevel depth, edge highlight, specular, fresnel, corner radius, plus a Pill or Dome bevel.
- **Wallpapers:** 7 animated high-contrast designs, or **your own 4K image or looping MP4 video**.
- Your settings are saved automatically in your browser. Export and import them as a file under *Advanced*.

> 💡 Liquid glass looks best over bold, colourful backgrounds, because the bending light and coloured edges really pop.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| **"Claude Code isn't signed in"** | Open Terminal or PowerShell, run `claude`, and finish the sign-in. Then send your message again. |
| **"Codex isn't signed in"** | Run `codex login` in Terminal or PowerShell. |
| **Claude Code / Codex shows a grey dot** | It isn't installed or can't be found. Install it (Step 2b), then close and reopen the launcher. |
| **"Port 3000 is being used by another program"** | Close other dev servers or apps using port 3000, or restart your computer. |
| **Glass looks flat or blurry instead of refracting** | Your browser may have WebGL turned off. Use an up-to-date Chrome, Edge, Safari or Firefox. You can also pick **CSS Blur** in *Studio → Advanced*. |
| **Something looks stuck** | Close the launcher window and double-click it again. |

---

## Safety notes

- The app only listens on your own computer (`127.0.0.1`). Other devices on your Wi-Fi **can't** reach it, and other websites can't talk to it.
- In **Project** mode the AI works inside the folder you chose. In **Auto-Accept** mode it can run commands without asking, so use it on projects you're happy for it to change.

---

## For developers

```bash
npm install          # installs deps (install scripts are disabled via .npmrc)
npm run dev          # dev server on http://127.0.0.1:3000
npm run build        # production build
npm start            # serve the production build
npm run lint         # ESLint
npm run typecheck    # TypeScript
```

Built with Next.js (App Router), React, Tailwind CSS, Framer Motion, Lucide icons and [`@ybouane/liquidglass`](https://github.com/ybouane/liquidglass).

- `src/app/api/files`: local file browsing, file reading and new-folder creation.
- `src/app/api/agent`: spawns `claude` or `codex` and streams normalised events (text, tool calls, diffs, permission prompts).
- `src/components/liquid`: the WebGL layer. Empty glass "plates" track each UI panel, so streaming chat never forces the shader to re-capture the DOM.

### Publishing this repo with Git (keeps the Mac launcher executable)

```bash
git init
git add .
git update-index --chmod=+x Start-Command-Center.command
git commit -m "Liquid Glass Command Center"
```

Then push to a new GitHub repository. If you upload files through GitHub's website instead, Mac users may need the `chmod +x` tip from Step 3.
