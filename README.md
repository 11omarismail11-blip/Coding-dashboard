# 🫧 Liquid Glass Command Center

A beautiful, Apple-style **liquid glass** app for chatting with AI and building software with **Claude Code** or **Codex**, running right on your own computer.

## 🚀 Get started in 3 steps

| | |
|:---:|---|
| **1** | **Download it.** Click the green **`<> Code`** button at the top of this page → **Download ZIP**, then unzip it (double-click on Mac, or right-click → **Extract All** on Windows). |
| **2** | **Start it.**<br>🍎 **Mac:** right-click **`Start-Command-Center.command`** → **Open** (or just double-click it).<br>🪟 **Windows:** double-click **`Start-Command-Center.bat`**. |
| **3** | **That's it!** Your browser opens automatically. Start chatting or building! 🎉 |

> **First launch takes 2–4 minutes** while it sets itself up. After that it opens in seconds.
>
> **You need two free things installed once:** [Node.js](https://nodejs.org) (the launcher opens the download page for you if it's missing) and **Claude Code**, signed in. Stuck? Follow the detailed guide for [🍎 Mac](#-mac-instructions) or [🪟 Windows](#-windows-instructions) below.

---

## ✨ What it does

- 💬 **Chat**: ask anything, like the Claude or ChatGPT website.
- 🕘 **Recent chats**: every Claude Code and Codex conversation you've had, from this app or the terminal, listed in the sidebar automatically. Click one to pick up exactly where you left off.
- 🤖 **Claude, Codex and Gemini**: switch between the three AI coding agents; a dot shows which ones are installed.
- 🪟 **Side-by-Side**: ask two agents the same question at once and compare their answers.
- ⌨️ **Built-in terminal**: flip any chat to a PowerShell (Windows) or Terminal (Mac) view to run commands in your project.
- 🌐 **Your Claude.ai chats too**: import your conversations from the Claude website or app and continue any of them here ([how](#-bring-in-your-claudeai-chats)).
- 📁 **Project**: point the AI at a folder and it can create files, edit code, run commands and build whole apps while you watch.
- 🌙 **Runs in the background**: no window to keep open, and it can start by itself when you log in ([how](#-run-it-in-the-background)).
- 🎨 **Glass Studio**: real WebGL glass that bends light. Tweak it live, pick a wallpaper, or use your own photo or video.

---

## 🍎 Mac instructions

### Step 1: Download the app

1. Near the top of this page, click the green **`<> Code`** button.
2. Click **Download ZIP**.
3. Open your **Downloads** folder (in Finder, or the Dock) and **double-click the ZIP**. A folder named `liquid-glass-command-center-main` appears.
4. Drag that folder to your **Desktop** or **Documents** so it's easy to find.

### Step 2: Install Node.js (the engine that runs the app)

1. Go to **[nodejs.org](https://nodejs.org)** and click the big **LTS** download button.
2. Open the downloaded `.pkg` file and click **Continue** through the installer, then **Install**. Enter your Mac password if asked.

*Have Homebrew? You can run `brew install node` in Terminal instead.*

### Step 3: Install and sign in to Claude Code

You need a Claude Pro or Max plan, or an Anthropic API account.

1. Press **`⌘ Command` + `Space`**, type **Terminal**, and press **Enter**.
2. Copy this line, paste it into Terminal (`⌘ V`), and press **Enter**:

   ```
   npm install -g @anthropic-ai/claude-code
   ```

   > If you see **"permission denied"** or **EACCES**, run this instead and enter your Mac password. Nothing shows while you type the password; that's normal.
   > ```
   > sudo npm install -g @anthropic-ai/claude-code
   > ```

3. Type `claude` and press **Enter**. Your browser opens. **Log in and approve.**
4. When Claude greets you in Terminal, type `/exit` and press **Enter**. You can close Terminal now.

<details>
<summary><b>Using Codex (ChatGPT) instead?</b> Click here.</summary>

In Terminal, run these one at a time:

```
npm install -g @openai/codex
codex login
```

</details>

### Step 4: Start the app

1. Open the app folder from Step 1.
2. **Double-click `Start-Command-Center.command`.**

**The first time, your Mac will probably block it.** That's normal for apps that don't come from the App Store. Here's how to allow it:

1. **Right-click** (or Control-click) `Start-Command-Center.command` → choose **Open** → click **Open** again.
2. If there's no Open button: go to  **Apple menu → System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to the message about `Start-Command-Center.command`. Then double-click the file again.
3. Still not opening? Open **Terminal**, type `bash ` (with a space after it), **drag the file into the Terminal window**, and press **Enter**.

A Terminal window opens and sets everything up. **The first time takes 2–4 minutes.** Then your browser opens the app at **http://localhost:3000**. 🎉

> 💡 **Keep the Terminal window open** while you use the app. Closing it turns the app off.
> **Don't want a window?** Use `Start-in-Background.command` instead ([more](#-run-it-in-the-background)).
> **Next time:** just double-click `Start-Command-Center.command`. It starts in seconds.

---

## 🪟 Windows instructions

### Step 1: Download the app

1. Near the top of this page, click the green **`<> Code`** button.
2. Click **Download ZIP**.
3. Open your **Downloads** folder, **right-click** the ZIP file → **Extract All…** → **Extract**.
4. A folder named `liquid-glass-command-center-main` opens. Move it to your **Desktop** or **Documents** if you like.

> ⚠️ Make sure you **extract** the ZIP. Double-clicking the launcher while it's still inside the ZIP won't work.

### Step 2: Install Node.js (the engine that runs the app)

1. Go to **[nodejs.org](https://nodejs.org)** and click the big **LTS** download button.
2. Open the downloaded `.msi` file and click **Next** through the installer, keeping the default options, then **Install**. Click **Yes** if Windows asks for permission.

### Step 3: Install and sign in to Claude Code

You need a Claude Pro or Max plan, or an Anthropic API account.

1. Click the **Start** button, type **PowerShell**, and press **Enter**.
2. Copy this line, paste it into PowerShell (right-click or `Ctrl V`), and press **Enter**:

   ```
   npm install -g @anthropic-ai/claude-code
   ```

   > If you see **"npm is not recognized"**, close PowerShell, open it again, and retry. It needs a fresh window after installing Node.js. If it still fails, restart your computer.
   >
   > If you see a red error mentioning **"running scripts is disabled"**, run this once, type **Y**, press Enter, then try again:
   > ```
   > Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   > ```

3. Type `claude` and press **Enter**. Your browser opens. **Log in and approve.**
4. When Claude greets you in PowerShell, type `/exit` and press **Enter**. You can close PowerShell now.

<details>
<summary><b>Using Codex (ChatGPT) instead?</b> Click here.</summary>

In PowerShell, run these one at a time:

```
npm install -g @openai/codex
codex login
```

</details>

### Step 4: Start the app

1. Open the app folder from Step 1.
2. **Double-click `Start-Command-Center.bat`.**

If a blue box says **"Windows protected your PC"**, click **More info** → **Run anyway**. You only need to do this once.

A black window opens and sets everything up. **The first time takes 2–4 minutes.** Then your browser opens the app at **http://localhost:3000**. 🎉

> 💡 **Keep the black window open** while you use the app. Closing it turns the app off.
> **Don't want a window?** Use `Start-in-Background.bat` instead ([more](#-run-it-in-the-background)).
> **Next time:** just double-click `Start-Command-Center.bat`. It starts in seconds.

---

## 🧭 How to use it

| Where | What it does |
|---|---|
| **Chat / Project** (top left) | Switch between talking freely and working inside a folder. |
| **Claude Code / Codex** | Choose your AI. A 🟢 green dot means it's ready. |
| **Open folder…** | Pick any folder on your computer to work in. |
| **+ New** | Make a fresh, empty project folder, then ask: *"Build me a to-do app."* |
| **Studio** (top right) | Change the glass look, presets, wallpaper, or upload your own image or video. |
| **Left panel → Chats** | Your recent conversations. Click one to reopen it and keep going; **+ New chat** starts fresh. Filter by **Claude Code** or **Claude.ai**. |
| **Left panel → Files** | Your project's files. Click one to preview it, or 📎 to attach it to your message. |
| **Ctrl + K** (⌘ + K on Mac) | Search every command. |

**In Project mode you choose how much freedom the AI gets** (buttons in the message bar):

- 🛡 **Default**: asks before changing files or running commands. You click **Approve & continue**.
- 📋 **Plan**: only thinks and plans. It never changes anything.
- ⚡ **Auto-Accept**: builds freely without asking. Great for new projects.

---

## 🌙 Run it in the background

Don't want a window to keep open? Start the app with **`Start-in-Background`** instead:

- 🍎 **Mac:** double-click **`Start-in-Background.command`** (the first time, right-click → **Open**, like in Step 4).
- 🪟 **Windows:** double-click **`Start-in-Background.bat`**.

It opens your browser and runs quietly with no window. Close the browser whenever you like; the app keeps running at **http://localhost:3000**, so you can bookmark it.

Click the **⏻ power button** at the top right of the app to:

- **Start when I log in**: turn this on and the app starts by itself every time you log in. Just open your bookmark.
- **Stop Command Center**: turns it off and frees its memory (about 150–300 MB). Start it again with `Start-in-Background` whenever you want.

> 💡 Moved the app folder? Open the power menu and click **Start when I log in** again to point it at the new place.

---

## 🌐 Bring in your Claude.ai chats

Chats from the Claude website and app are stored on Anthropic's servers, so you bring them in with Claude's official export:

1. On **claude.ai**, go to **Settings → Privacy → Export data**.
2. Claude emails you a download link. Download the **ZIP** file. You don't need to unzip it.
3. In this app, open the **Chats** tab, click the **⇪ import** button, and choose that ZIP.

Your chats appear with a 🌐 **Claude.ai** label. Click one to read it, then type a message to keep going: Claude gets the whole earlier conversation as context. Imported chats stay on your computer. Import again any time to add newer ones.

## 🆘 Something not working?

| What you see | What to do |
|---|---|
| "**Node.js is not installed**" | Do Step 2, then double-click the launcher again. |
| "**Claude Code isn't signed in**" | Do Step 3: run `claude` in Terminal (Mac) or PowerShell (Windows) and log in. |
| Claude Code has a ⚪ grey dot | It isn't installed. Do Step 3, then close the launcher window and start it again. |
| "**Port 3000 is being used**" | Another program is using it. Restart your computer and try again. |
| The glass looks flat | Use an up-to-date Chrome, Edge, Safari or Firefox. |
| "**Can't reach the Command Center**" | The app isn't running (maybe your computer restarted). Double-click `Start-in-Background` or `Start-Command-Center`, then reload the page. |
| Anything else | Stop the app (⏻ power button, or close the launcher window) and start it again. |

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
