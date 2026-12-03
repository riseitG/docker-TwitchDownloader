"""Job queue: runs TwitchDownloaderCLI processes, parses their progress and persists history."""
import asyncio
import json
import os
import re
import shlex
import signal
import time
from collections import Counter
from pathlib import Path

import builder
import cli
import config

ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
PERCENT = re.compile(r"(\d{1,3}(?:[.,]\d+)?)\s?%")
PREFIX = re.compile(r"^\[(\w+)\]\s*-?\s*")
MAX_LOG = 1500
KEEP_FINISHED = 300


class JobManager:
    def __init__(self):
        self.jobs: dict[str, dict] = {}
        self.procs: dict[str, asyncio.subprocess.Process] = {}
        self._dirty = False
        self._wake: asyncio.Event | None = None
        self._tasks: list[asyncio.Task] = []

    # ---------- lifecycle ----------
    async def start(self):
        self._wake = asyncio.Event()
        self._load()
        self._tasks = [asyncio.create_task(self._scheduler()), asyncio.create_task(self._autosave())]

    async def stop(self):
        for jid in list(self.procs):
            self.cancel(jid)
        self._save()
        for task in self._tasks:
            task.cancel()

    def _load(self):
        try:
            data = json.loads(config.JOBS_FILE.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return
        except Exception as exc:
            print(f"Could not read job history: {exc}")
            return
        for job in data:
            if job.get("status") == "running":
                job["status"] = "failed"
                job["status_text"] = "Durch Neustart des Containers unterbrochen"
                job["finished"] = time.time()
            self.jobs[job["id"]] = job

    def _save(self):
        self._dirty = False
        data = []
        for job in self.jobs.values():
            item = dict(job)
            item["log"] = job.get("log", [])[-200:]
            data.append(item)
        try:
            config.write_json_atomic(config.JOBS_FILE, data)
        except OSError as exc:
            print(f"Could not save job history: {exc}")

    async def _autosave(self):
        while True:
            await asyncio.sleep(3)
            if self._dirty:
                self._save()

    def _changed(self):
        self._dirty = True
        if self._wake:
            self._wake.set()

    # ---------- public api ----------
    def add(self, job: dict) -> dict:
        self.jobs[job["id"]] = job
        self._trim_history()
        self._changed()
        return job

    def get(self, jid: str) -> dict | None:
        return self.jobs.get(jid)

    def cancel(self, jid: str) -> None:
        job = self.jobs.get(jid)
        if not job:
            return
        if job["status"] == "queued":
            job.update(status="cancelled", status_text="Abgebrochen", finished=time.time())
        elif job["status"] == "running":
            job["cancel_requested"] = True
            job["status_text"] = "Wird abgebrochen …"
            proc = self.procs.get(jid)
            if proc and proc.returncode is None:
                self._signal(proc, signal.SIGTERM)
                asyncio.get_running_loop().call_later(6, self._signal, proc, signal.SIGKILL)
        self._changed()

    def retry(self, jid: str) -> dict | None:
        job = self.jobs.get(jid)
        if not job or job["status"] in ("queued", "running"):
            return None
        new = builder.build_job(job["request"])
        new["title"], new["channel"], new["thumbnail"] = job["title"], job["channel"], job["thumbnail"]
        return self.add(new)

    def remove(self, jid: str) -> None:
        job = self.jobs.get(jid)
        if job and job["status"] not in ("queued", "running"):
            del self.jobs[jid]
            self._changed()

    def clear_finished(self) -> None:
        for jid in [j["id"] for j in self.jobs.values() if j["status"] not in ("queued", "running")]:
            del self.jobs[jid]
        self._changed()

    def running_count(self) -> int:
        return sum(1 for j in self.jobs.values() if j["status"] == "running")

    @staticmethod
    def public(job: dict, with_log: bool = False) -> dict:
        out = {k: v for k, v in job.items() if k not in ("log", "args", "request")}
        out["command"] = shlex.join(["TwitchDownloaderCLI", *cli.redact(job.get("args", []))])
        out["output_rel"] = None
        try:
            out["output_rel"] = config.rel_to_output(Path(job["output"]))
        except Exception:
            pass
        if with_log:
            out["log"] = job.get("log", [])
        return out

    # ---------- internals ----------
    def _trim_history(self):
        finished = [j for j in self.jobs.values() if j["status"] not in ("queued", "running")]
        for job in finished[: max(0, len(finished) - KEEP_FINISHED)]:
            self.jobs.pop(job["id"], None)

    @staticmethod
    def _signal(proc, sig):
        if proc.returncode is None:
            try:
                os.killpg(proc.pid, sig)
            except ProcessLookupError:
                pass

    async def _scheduler(self):
        while True:
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=2)
            except asyncio.TimeoutError:
                pass
            self._wake.clear()
            limits = config.settings()["limits"]
            running = Counter(j["verb"] for j in self.jobs.values() if j["status"] == "running")
            for job in list(self.jobs.values()):
                if job["status"] != "queued":
                    continue
                verb = job["verb"]
                if running[verb] < max(1, int(limits.get(verb, 1))):
                    running[verb] += 1
                    job.update(status="running", started=time.time(), status_text="Startet …", progress=None)
                    self._changed()
                    asyncio.create_task(self._run(job))

    async def _run(self, job: dict):
        rc = -1
        try:
            Path(job["output"]).parent.mkdir(parents=True, exist_ok=True)
            Path(config.settings()["temp_path"]).mkdir(parents=True, exist_ok=True)
            env = dict(os.environ, TERM="dumb", NO_COLOR="1")
            proc = await asyncio.create_subprocess_exec(
                config.CLI_PATH,
                *job["args"],
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                env=env,
                cwd=str(config.OUTPUT_DIR),
                start_new_session=True,
            )
            self.procs[job["id"]] = proc
            buffer = b""
            while True:
                chunk = await proc.stdout.read(4096)
                if not chunk:
                    break
                buffer += chunk
                *lines, buffer = re.split(rb"[\r\n]", buffer)
                for line in lines:
                    self._handle_line(job, line)
            if buffer:
                self._handle_line(job, buffer)
            rc = await proc.wait()
        except Exception as exc:
            job["log"].append(f"[WEB] Fehler beim Starten: {exc}")
        finally:
            self.procs.pop(job["id"], None)

        job["returncode"] = rc
        job["finished"] = time.time()
        if job.pop("cancel_requested", False):
            job.update(status="cancelled", status_text="Abgebrochen")
        elif rc == 0:
            job.update(status="done", progress=100, status_text="Fertig")
            for follow in job.get("followups", []):
                try:
                    if follow.get("verb") == "chatrender":
                        render = builder.build_render_followup(job)
                        render["created_by"] = job.get("created_by")
                        self.add(render)
                except Exception as exc:
                    job["log"].append(f"[WEB] Folgeauftrag konnte nicht erstellt werden: {exc}")
        else:
            job.update(status="failed", status_text=self._error_text(job, rc))
        self._changed()

    def _handle_line(self, job: dict, raw: bytes):
        text = ANSI.sub("", raw.decode("utf-8", "replace")).strip()
        if not text:
            return
        log = job["log"]
        pct = PERCENT.findall(text)
        is_status = text.startswith("[STATUS]") or bool(pct)
        if pct:
            try:
                job["progress"] = min(100.0, float(pct[-1].replace(",", ".")))
            except ValueError:
                pass
        if is_status:
            job["status_text"] = PREFIX.sub("", text)[:240]
            # progress lines are rewritten in place instead of flooding the log
            if log and log[-1][:20] == text[:20] and (log[-1].startswith("[STATUS]") or PERCENT.search(log[-1])):
                log[-1] = text
                self._dirty = True
                return
        log.append(text)
        if len(log) > MAX_LOG:
            del log[: len(log) - MAX_LOG]
        self._dirty = True

    @staticmethod
    def _error_text(job: dict, rc: int) -> str:
        for line in reversed(job.get("log", [])):
            low = line.lower()
            if "[error]" in low or "exception" in low or "error" in low:
                return PREFIX.sub("", line)[:240]
        return f"Fehlgeschlagen (Exit-Code {rc})"
