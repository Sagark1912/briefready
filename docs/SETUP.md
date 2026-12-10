# Windows setup

Use Node.js 22.19 or newer. Run `npm ci` in the project folder when dependencies are missing. Open Ollama for local inference. `ollama list` should show `qwen2.5:7b` and `qwen2.5-coder:3b`.

In PowerShell run:

```powershell
.\scripts\check.ps1
npm run build
.\scripts\start.ps1
```

Open [BriefReady](http://127.0.0.1:3000). Use `.\scripts\stop.ps1` to stop only the process launched from this workspace. For development, use `npm run dev` in an open terminal and Ctrl+C to stop it. If Windows blocks script execution, use an allowed PowerShell session or the documented npm commands.

Set `OLLAMA_RESOURCE_MODE=cpu` in `.env` to skip accelerator initialization on this PC. Use **Compile without models** if the service or models are unavailable. Startup does not download models. Saved projects use the unencrypted local SQLite database. On Windows, the default location is `%LOCALAPPDATA%\BriefReady\projects.sqlite`.
