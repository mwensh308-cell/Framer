# Outreach

A terminal tool you run yourself. It reads `outreach.csv`, writes one personalised plain-text
email per row, and sends it from your own Gmail through a Google Apps Script web app, with your
video and CV attached from Drive. Python 3.8+, standard library only: nothing to install.

**Dry run is the default.** With no flag it writes every email to `outbox/` and sends nothing.

| File | What it does |
|---|---|
| `outreach.py` | Builds the emails; dry run by default; `--live` sends |
| `check_assets.py` | Verifies the mp4 (real video, under 10 MB) and the PDF (opens, has pages) |
| `qa.py` | Pre-flight checks; `--live` refuses unless it passes |
| `report.py` | Sent / skipped / failed, each with its reason |
| `apps_script/Code.gs` | The web app that sends from your Gmail |
| `tests/test_acceptance.py` | Acceptance tests, no network: `python3 -m unittest discover -s tests -v` |

## Google setup (once, in this order)

1. Upload the video (`.mp4`, under 10 MB) and the CV (`.pdf`) to your Google Drive. For each, copy
   its file id: it is the part between `/d/` and `/view` in its share link
   (`https://drive.google.com/file/d/<FILE_ID>/view`). The files can stay private: the script
   reads them as you.
2. Go to **https://script.google.com** while signed in to the Gmail account you send from.
3. Click **New project**. Name it `Outreach`.
4. Delete the sample code in `Code.gs`, paste in the whole of `apps_script/Code.gs`, and save (Ctrl/Cmd+S).
5. Open **Project Settings** (the gear icon) → **Script properties** → **Add script property**, and add three:
   - `SECRET`: 32+ random characters. Make one with
     `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`
   - `VIDEO_FILE_ID`: the video's Drive file id
   - `CV_FILE_ID`: the CV's Drive file id

   Click **Save script properties**.
6. Click **Deploy** → **New deployment** → the gear next to "Select type" → **Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy**, then **Authorize access**. Pick your account; on "Google hasn't verified this
   app" click **Advanced** → **Go to Outreach (unsafe)**. It is your own script. Allow Gmail and Drive.
7. Copy the **Web app URL**. It ends in `/exec`.

"Anyone" means anyone can reach the URL, but every call without the secret is refused before it
reads or sends anything. Keep the URL and the secret private.

If you edit `Code.gs` later: **Deploy** → **Manage deployments** → pencil → Version: **New version**
→ **Deploy**. The URL stays the same.

## Run it

1. Copy the config and fill it in:
   ```bash
   cp .env.example .env
   ```
   - `APPS_SCRIPT_URL`: the `/exec` URL from step 7
   - `SHARED_SECRET`: the same value as `SECRET`
   - `SENDER_NAME`: your name. It signs every email and is the Gmail display name.
   - `SENDER_EMAIL`: the Gmail address the script runs as. `--live` refuses to send if the web app reports a different account.

2. Check the attachments (the Drive copies, through the web app):
   ```bash
   python3 check_assets.py
   ```
   To check local files without the web app: `python3 check_assets.py --local video.mp4 cv.pdf`

3. Fill in `outreach.csv` (`name,company,role,email,personal_line`). `personal_line` replaces the
   first sentence ("Two minutes, no deck."). It must be **one sentence stating a fact about them**,
   for example `Nile Pay launched InstaPay checkout for merchants in October.`, not a
   compliment. A row with an empty, placeholder, too-short, multi-sentence or complimentary
   line is skipped and logged. It is never sent generic.

4. Dry run, then read what it wrote:
   ```bash
   python3 outreach.py
   ```
   Emails go to `outbox/dry-<date-time>/NNN_<email>.txt`. Nothing is sent.

5. Pre-flight:
   ```bash
   python3 qa.py
   ```

6. Send:
   ```bash
   python3 outreach.py --live
   ```
   It runs `qa.py`, confirms the web app runs as `SENDER_EMAIL`, checks the Drive attachments,
   pulls new opt-outs and bounces from your inbox, shows how many emails it will send, and waits
   for you to type `SEND`. It will not run with piped input. Keep the terminal open: sends are
   2–5 minutes apart, so 50 emails take up to about 4 hours. `--limit N` caps a run.

7. Afterwards:
   ```bash
   python3 report.py
   ```
   `outreach.py` also prints the report at the end of every run. Other options:
   `report.py --list`, `report.py --run <id>`, `report.py --stops`.

Between runs, `python3 outreach.py --scan` pulls opt-outs and bounces into `suppression.csv` without sending.

## Safety rules (enforced in code)

- **50 sends in any rolling 24 hours.** Every attempt is written to `state/sends.jsonl` *before* the
  request goes out, so restarts and crashes cannot reset the count. Send #51 is refused. `Code.gs`
  keeps its own count and refuses #51 as well.
- **Random 120–300 s gap** between sends, measured from the last send even across restarts. Two
  sends in the same minute are refused by `outreach.py` and by `Code.gs`.
- **One first email per address, ever.** Addresses are compared lowercase against every past attempt.
- **`suppression.csv`** (`email,reason,added_at`) is honoured on every row and re-read before every send.
  Add addresses by hand any time.
- **Opt-outs.** A reply in a thread this tool sent that contains *unsubscribe*, *stop*, *remove*,
  *إلغاء* or *توقف* (quoted text ignored) puts the sender in `suppression.csv` and cancels their
  follow-up in `state/followups.json`. Follow-ups are tracked only; this tool never sends one.
- **Hard bounces** (address not found, 5.1.1, user unknown, …) go to `suppression.csv`.
- **The run stops at once** on any Gmail warning, rate-limit or quota message, on more than 3 hard
  bounces in one run, or on the same error twice. The reason and the counts go to
  `state/stops.jsonl`. Nothing sends again, even in a new run, until you investigate and run:
  ```bash
  python3 outreach.py --clear-stop "what you checked"
  ```
- **Unknown outcome** (for example a network drop mid-send): the send counts toward the cap and the
  address stays blocked. Check Gmail → Sent. If it did not go out:
  `python3 outreach.py --release someone@example.com`.
- Every email ends with `Reply "stop" and I won't email again.` A reply with that word is handled as an opt-out (your own quoted line is ignored).
- Plain text only. `Code.gs` refuses HTML bodies. The email copy is fixed in `outreach.py`, and
  `qa.py` fails if it changes (`COPY_SHA256`).

## Privacy

`.env`, `state/`, `outbox/`, `suppression.csv` and `assets/` are git-ignored. `outreach.csv` is
tracked with its header only. **This repository is public**, so do not commit it once it holds
real contacts. Run `git update-index --skip-worktree outreach.csv` after filling it in, or keep your
list in another file and pass `--csv path/to/list.csv`.
