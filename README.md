# 🫧 Liquid Glass Command Center

A beautiful, Apple-style **liquid glass** app for chatting with AI and building software with **Claude Code** or **Codex**, running right on your own computer.

- 💬 **Chat**: ask anything, like the Claude or ChatGPT website.
- 📁 **Project**: point the AI at a folder and it can create files, edit code, run commands and build whole apps while you watch.
- 🎨 **Glass Studio**: real WebGL glass that bends light. Tweak it live, pick a wallpaper, or use your own photo or video.

---

## ⚡ Quick start (about 10 minutes, one time only)

| # | Do this | Mac 🍎 | Windows 🪟 |
|---|---|---|---|
| 1 | **Download** | Green **`<> Code`** button above → **Download ZIP** → double-click the ZIP | Green **`<> Code`** button above → **Download ZIP** → right-click it → **Extract All** |
| 2 | **Install Node.js** | Get the **LTS** version from [nodejs.org](https://nodejs.org) | Get the **LTS** version from [nodejs.org](https://nodejs.org) |
| 3 | **Install and sign in to Claude Code** | In **Terminal**: `npm install -g @anthropic-ai/claude-code`, then `claude` | In **PowerShell**: `npm install -g @anthropic-ai/claude-code`, then `claude` |
| 4 | **Start the app** | Double-click **`Start-Command-Center.command`** | Double-click **`Start-Command-Center.bat`** |

The app opens in your browser at **http://localhost:3000**. 🎉

The first start takes **2–4 minutes** while it sets itself up. After that it starts in seconds.

---

## 📖 Step by step

### Step 1: Download and unzip

1. Near the top of this page, click the green **`<> Code`** button, then **Download ZIP**.
2. Open your **Downloads** folder and unzip it:
   - **Mac:** double-click the ZIP file.
   - **Windows:** right-click the ZIP → **Extract All…** → **Extract**.
3. Move the unzipped folder somewhere easy to find, like your **Desktop** or **Documents**.

> ⚠️ **Windows:** open the *extracted* folder. Starting the app from inside the ZIP won't work.

### Step 2: Install Node.js

Node.js is the free engine that runs the app.

1. Go to **[nodejs.org](https://nodejs.org)** and download the **LTS** version.
2. Open the installer and click **Next / Continue** through it. The default options are fine.

*Mac with Homebrew? You can run `brew install node` instead.*

### Step 3: Sign in to an AI (Claude Code or Codex)

You need **at least one**. Claude Code needs a Claude Pro or Max plan, or an Anthropic API account. Codex needs a ChatGPT plan.

1. Open the terminal app:
   - **Mac:** press `⌘ Space`, type **Terminal**, press Enter.
   - **Windows:** press the Start button, type **PowerShell**, press Enter.
2. Copy and paste this line, then press Enter:

   ```
   npm install -g @anthropic-ai/claude-code
   ```

3. Type `claude` and press Enter. A browser window opens. **Log in and approve.**
4. When Claude says hello in the terminal, type `/exit` and press Enter. You're done with the terminal for good.

<details>
<summary><b>Prefer Codex (ChatGPT)?</b> Click here.</summary>

```
npm install -g @openai/codex
codex login
```

</details>

### Step 4: Start the app

**🍎 Mac:** double-click **`Start-Command-Center.command`**.

If your Mac blocks it ("unidentified developer" or "can't be opened"):

- **Right-click** the file → **Open** → **Open**. You only need to do this the first time.
- Still blocked? Go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
- Last resort: open **Terminal**, type `bash ` (with a space after it), drag the file into the window, and press Enter.

**🪟 Windows:** double-click **`Start-Command-Center.bat`**.

If you see "Windows protected your PC", click **More info** → **Run anyway**. You only need to do this the first time.

> 💡 A small terminal window stays open while the app runs. **Keep it open.** Closing it turns the app off. To start again later, just double-click the same file.

---

## 🧭 How to use it

| Where | What it does |
|---|---|
| **Chat / Project** (top left) | Switch between talking freely and working inside a folder. |
| **Claude Code / Codex** | Choose your AI. A 🟢 green dot means it's ready. |
| **Open folder…** | Pick any folder on your computer to work in. |
| **+ New** | Make a fresh, empty project folder, then ask: *"Build me a to-do app."* |
| **Studio** (top right) | Change the glass look, presets, wallpaper, or upload your own image or video. |
| **Left panel** | Your project's files. Click one to preview it, or 📎 to attach it to your message. |
| **Ctrl + K** (⌘ + K on Mac) | Search every command. |

**In Project mode you choose how much freedom the AI gets** (buttons in the message bar):

- 🛡 **Default**: asks before changing files or running commands. You click **Approve & continue**.
- 📋 **Plan**: only thinks and plans. It never changes anything.
- ⚡ **Auto-Accept**: builds freely without asking. Great for new projects.

---

## 🆘 Something not working?

| What you see | What to do |
|---|---|
| "**Node.js is not installed**" | Do Step 2, then double-click the launcher again. |
| "**Claude Code isn't signed in**" | Do Step 3 (type `claude` in Terminal or PowerShell and log in). |
| Claude Code has a ⚪ grey dot | It isn't installed. Do Step 3, then close and reopen the app. |
| "**Port 3000 is being used**" | Another program is using it. Restart your computer and try again. |
| The glass looks flat | Use an up-to-date Chrome, Edge, Safari or Firefox. |
| Anything else | Close the terminal window and double-click the launcher again. |

---

## 🔒 Is it safe?

- The app runs **only on your computer**. Other people on your Wi-Fi can't open it, and websites can't talk to it.
- In **Project** mode the AI works in the folder you choose. Use **Auto-Accept** only for projects you're happy for it to change.

---

<details>
<summary><b>For developers</b></summary>

```bash
npm install          # install scripts are disabled via .npmrc
npm run dev          # dev server on http://127.0.0.1:3000
npm run build        # production build
npm start            # serve the production build
npm run lint         # ESLint
npm run typecheck    # TypeScript
```

Built with Next.js (App Router), React, Tailwind CSS, Framer Motion, Lucide and [`@ybouane/liquidglass`](https://github.com/ybouane/liquidglass).

- `src/app/api/files`: local file browsing, reading and new-folder creation.
- `src/app/api/agent`: spawns `claude` or `codex` and streams normalised events (text, tool calls, diffs, permission prompts).
- `src/components/liquid`: the WebGL layer. Empty glass "plates" track each UI panel, so streaming chat never forces the shader to re-capture the page.

</details>
