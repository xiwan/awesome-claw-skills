#!/usr/bin/env -S uv run -q --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["cryptography", "websockets>=12"]
# ///
"""Holopix AI (holopix.cn) command-line client.

Reuses the login session of the user's Firefox (cookie `token_prod`), so there is
no separate login. Talks to the same private API the web app uses:
  REST  https://holopix.cn/pino_service_api/...   (AES-128-CBC encrypted bodies)
  WS    wss://holopix.cn/pino_service_api/websocket/{clientId}  (generation tasks)

Commands (run with --help for options):
  whoami | balance | styles | history | gen | upscale | cutout | download
Every command prints human-readable progress on stderr and one JSON object on
stdout, so an agent can parse the result.
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import datetime as dt
import glob
import json
import os
import random
import shutil
import sqlite3
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

BASE = "https://holopix.cn/pino_service_api"
WS_BASE = "wss://holopix.cn/pino_service_api/websocket/"
KEY = b"igC9gJ5tXyxS76Ne"  # static key+IV shipped in the web bundle (v6.16.2)
CONN_SUCCESS_ENC = "FO3V6+YWekojs02VRpkoLg=="
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0"
CACHE = Path(os.environ.get("HOLOPIX_CACHE", "~/.cache/holopix")).expanduser()
OUT_ROOT = Path(os.environ.get("HOLOPIX_OUT", "~/Pictures/holopix")).expanduser()
DEFAULT_ARTWORK = "holopix-cli"
MAX_BATCH_NO_CONFIRM = 4

STATUS_MSG = {
    -1: "未知错误", -2: "内容敏感，请修改后重试", -3: "登录已过期，请在 Firefox 里重新登录 holopix.cn",
    -100: "无可用算力，请稍后重试", -200: "超过并发限制，请稍后重试", -201: "套餐额度已用完",
    -202: "需要 VIP 权限", -203: "会员使用异常", -300: "模型不支持",
    -90712: "当前账号暂无该模型使用权限", -1501: "内容安全审查未通过，请修改提示词或图片",
}


class HolopixError(RuntimeError):
    pass


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------------------------------------------------------------- crypto
def enc(text: str) -> str:
    p = padding.PKCS7(128).padder()
    data = p.update(text.encode()) + p.finalize()
    e = Cipher(algorithms.AES(KEY), modes.CBC(KEY)).encryptor()
    return base64.b64encode(e.update(data) + e.finalize()).decode()


def dec(text: str) -> str:
    d = Cipher(algorithms.AES(KEY), modes.CBC(KEY)).decryptor()
    raw = d.update(base64.b64decode(text)) + d.finalize()
    u = padding.PKCS7(128).unpadder()
    return (u.update(raw) + u.finalize()).decode()


# ---------------------------------------------------------------- auth
def _firefox_token() -> str | None:
    profiles = glob.glob(os.path.expanduser("~/Library/Application Support/Firefox/Profiles/*"))
    profiles += glob.glob(os.path.expanduser("~/.mozilla/firefox/*"))
    best = None
    for prof in profiles:
        db = os.path.join(prof, "cookies.sqlite")
        if not os.path.exists(db):
            continue
        tmp = tempfile.mkdtemp(prefix="hpx-")
        try:
            for f in ("cookies.sqlite", "cookies.sqlite-wal"):
                if os.path.exists(os.path.join(prof, f)):
                    shutil.copy(os.path.join(prof, f), tmp)
            con = sqlite3.connect(os.path.join(tmp, "cookies.sqlite"))
            row = con.execute(
                "select value, lastAccessed from moz_cookies where host like '%holopix.cn' "
                "and name='token_prod' order by lastAccessed desc limit 1").fetchone()
            con.close()
            if row and (best is None or row[1] > best[1]):
                best = row
        except sqlite3.Error:
            pass
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return best[0] if best else None


_TOKEN: str | None = None


def token() -> str:
    global _TOKEN
    if _TOKEN:
        return _TOKEN
    t = os.environ.get("HOLOPIX_TOKEN") or _firefox_token()
    if not t:
        raise HolopixError("找不到 holopix 登录态：请在 Firefox 里登录 holopix.cn（或设置 HOLOPIX_TOKEN）")
    try:
        payload = json.loads(base64.urlsafe_b64decode(t.split(".")[1] + "=="))
        left = payload.get("exp", 0) - time.time()
        if left < 0:
            raise HolopixError("Firefox 里的 holopix 登录已过期，请打开 holopix.cn 重新登录")
        if left < 2 * 86400:
            log(f"[warn] holopix 登录还有 {left / 3600:.0f} 小时过期，记得在 Firefox 里刷新一下页面")
    except (IndexError, ValueError):
        pass
    _TOKEN = t
    return t


# ---------------------------------------------------------------- REST
def api(path: str, body: dict | None = None, method: str = "POST", timeout: int = 60):
    headers = {"token": token(), "User-Agent": UA, "Origin": "https://holopix.cn",
               "Referer": "https://holopix.cn/"}
    data = None
    if method == "POST":
        headers["Content-Type"] = "application/json"
        data = json.dumps(enc(json.dumps({"data": body or {}}, ensure_ascii=False))).encode()
    req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    for attempt in range(3):
        try:
            raw = urllib.request.urlopen(req, timeout=timeout).read().decode()
            break
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt == 2:
                raise HolopixError(f"{path} 请求失败: {e}") from e
            time.sleep(2 * (attempt + 1))
    try:
        res = json.loads(dec(json.loads(raw)))
    except Exception:
        res = json.loads(raw)
    if res.get("code") != 0:
        raise HolopixError(f"{path} 返回错误: code={res.get('code')} msg={res.get('msg')}")
    return res.get("data")


def user() -> dict:
    return api("/api/user/userInfo")


def points() -> float:
    return api("/api/rights/getRights")["totalPoints"]


def new_client_id(uid: int) -> str:
    return f"{uid}-{int(time.time() * 1000)}{random.randint(1, 100000)}"


# ---------------------------------------------------------------- artworks / styles
def _load_json(p: Path, default):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return default


def _save_json(p: Path, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=1))


def model_entry(m: dict) -> dict:
    keys = ["id", "modelName", "ckptType", "loraType", "preview", "source", "teamId", "shareType", "parentId"]
    return {k: m.get(k) for k in keys}


def artwork_id(name: str, uid: int, model_list: list, module: int) -> int:
    cache_p = CACHE / "artworks.json"
    cache = _load_json(cache_p, {})
    if name in cache:
        return cache[name]
    page = api("/api/artwork/list", {"pageNo": 1, "pageSize": 40, "orderCondition": 2, "offset": 0,
                                     "shareType": 0, "userId": uid, "artworkName": name})
    for r in page.get("records") or []:
        if r.get("artworkName") == name:
            cache[name] = r["id"]
            _save_json(cache_p, cache)
            return r["id"]
    aid = api("/api/artwork/add", {"artworkName": name, "lastModule": module,
                                   "modelList": json.dumps(model_list, ensure_ascii=False)})
    log(f"[info] 新建作品「{name}」 id={aid}")
    cache[name] = aid
    _save_json(cache_p, cache)
    return aid


def all_styles(refresh: bool = False) -> list[dict]:
    p = CACHE / "styles.json"
    c = _load_json(p, {})
    if not refresh and c.get("ts", 0) > time.time() - 7 * 86400:
        return c["items"]
    items, page = [], 1
    while True:
        d = api("/api/model/modelPublishList", {"pageNo": page, "pageSize": 100})
        recs = d.get("records") or []
        for r in recs:
            items.append({k: r.get(k) for k in ["id", "modelName", "ckptType", "loraType", "preview",
                                                "planId", "source", "teamId", "shareType", "parentId",
                                                "intro", "label"]})
        if not recs or len(items) >= d.get("total", 0):
            break
        page += 1
    _save_json(p, {"ts": time.time(), "items": items})
    return items


# ---------------------------------------------------------------- downloads
def out_dir(base: str | None) -> Path:
    d = Path(base).expanduser() if base else OUT_ROOT / dt.date.today().isoformat()
    d.mkdir(parents=True, exist_ok=True)
    return d


def download(url: str, folder: Path, stem: str | None = None) -> str:
    name = (stem + Path(url.split("?")[0]).suffix) if stem else url.split("?")[0].rsplit("/", 1)[-1]
    dest = folder / name
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f)
    return str(dest)


# ---------------------------------------------------------------- WebSocket generation
async def _ws_run(cid: str, param: dict, timeout: int) -> dict:
    import websockets
    url = WS_BASE + cid
    headers = {"Origin": "https://holopix.cn", "Cookie": f"token_prod={token()}", "User-Agent": UA}
    t0 = time.time()
    async with websockets.connect(url, additional_headers=headers, max_size=None,
                                  open_timeout=30, ping_interval=None) as ws:
        await ws.send(enc(json.dumps(param, ensure_ascii=False)))
        last = None
        while time.time() - t0 < timeout:
            raw = await asyncio.wait_for(ws.recv(), timeout=90)
            if raw in (CONN_SUCCESS_ENC, "conn_success"):
                log(f"[{time.time() - t0:5.0f}s] 已连接，提交任务")
                continue
            if raw == "heartBeat":
                continue
            msg = json.loads(dec(raw))
            st = msg.get("status")
            if st != last:
                label = {1: "排队中", 2: "生成中", 3: "完成"}.get(st, f"status={st}")
                log(f"[{time.time() - t0:5.0f}s] {label}")
                last = st
            if st == 3:
                return msg
            if isinstance(st, int) and st < 0:
                if st == -999:
                    raise ConnectionError("server asked to reconnect")
                raise HolopixError(STATUS_MSG.get(st, f"生成失败 status={st}") +
                                   (f" ({msg.get('message') or msg.get('errMsg')})" if msg.get('message') or msg.get('errMsg') else ""))
    raise TimeoutError("等待生成超时")


def _poll_by_client(cid: str, timeout: int) -> dict:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            v = api("/api/artwork/versionInfoByClientId", {"clientId": cid})
        except HolopixError:
            v = None
        if v and v.get("images"):
            return {"status": 3, "images": v["images"]}
        time.sleep(5)
    raise HolopixError(f"等待超时；稍后可用 `history` 查看，clientId={cid}")


def run_task(param: dict, timeout: int) -> dict:
    cid = param["clientId"]
    try:
        return asyncio.run(_ws_run(cid, param, timeout))
    except (HolopixError,):
        raise
    except Exception as e:  # network drop etc.: task keeps running server-side
        log(f"[warn] WebSocket 中断（{type(e).__name__}: {e}），改为轮询结果")
        return _poll_by_client(cid, timeout)


# ---------------------------------------------------------------- commands
EXPLORE_DEFAULTS = {
    "module": 1, "advancedMode": False, "imgTags": [], "imgTag": "", "negativePrompt": "",
    "negativePromptWeight": 0.4, "layoutReferId": None, "layoutRefer": None, "layoutReferPose": None,
    "layoutReferMode": "draft", "poseMode": "norm", "maskImage": None, "maskContrastImage": None,
    "sketchType": 2, "layoutReferWeight": 0.5, "colorRefer": True, "styleReferList": [],
    "styleReferType": 1, "styleReferWeight": 0.4, "simpleBackground": False, "faceDetail": False,
    "aspectRatios": "1:1", "batchSize": 1, "hdFix": False, "hdScale": 1.5, "enablePerturb": False,
    "perturb": 3, "alchemy": False, "colorSketchVer": 1, "source": 1, "firstGene": 0,
    "styleReferIdList": [], "maskId": None, "vipChannel": True,
}


def find_version(client_id: str) -> dict:
    v = api("/api/artwork/versionInfoByClientId", {"clientId": client_id})
    if not v:
        raise HolopixError(f"找不到 clientId={client_id} 的生成记录")
    return v


def cmd_gen(a):
    if a.n > MAX_BATCH_NO_CONFIRM and not a.yes:
        raise HolopixError(f"-n {a.n} 超过 {MAX_BATCH_NO_CONFIRM} 张，确认要花这么多积分请加 --yes")
    u = user()
    uid = u["id"]
    if a.like:
        src = find_version(a.like)
        param = json.loads(src["param"])
        for k in ("clientId", "apiClientId", "ctime", "artworkId", "userId", "uniqueId"):
            param.pop(k, None)
        model_list = param.get("modelList") or []
        if a.prompt is not None:
            param["prompt"] = a.prompt
        log(f"[info] 复用 {a.like} 的参数（module={param.get('module')}）")
    else:
        if not a.prompt:
            raise HolopixError("需要提示词（或用 --like CLIENT_ID 复用历史参数）")
        if a.style is None:
            raise HolopixError("一键成稿需要 --style 风格模型 id（用 `styles -q 关键词` 查）")
        m = api("/api/model/detail", {"id": a.style})
        model_list = [model_entry(m)]
        param = dict(EXPLORE_DEFAULTS, prompt=a.prompt, modelList=model_list,
                     loraList=[{"modelId": a.style}])
        log(f"[info] 风格: {m.get('modelName')} ({m.get('ckptType')})")
    if a.ratio:
        param["aspectRatios"] = a.ratio
    if a.negative is not None:
        param["negativePrompt"] = a.negative
    if a.simple_bg is not None:
        param["simpleBackground"] = a.simple_bg
    if a.set:
        for kv in a.set:
            k, _, v = kv.partition("=")
            try:
                param[k] = json.loads(v)
            except ValueError:
                param[k] = v
    param["batchSize"] = a.n if a.n else param.get("batchSize", 1)
    if param["batchSize"] > MAX_BATCH_NO_CONFIRM and not a.yes:
        raise HolopixError(f"batchSize={param['batchSize']} 超过 {MAX_BATCH_NO_CONFIRM}，确认请加 --yes")
    aid = artwork_id(a.artwork, uid, model_list, param.get("module", 1))
    cid = new_client_id(uid)
    param.update(userId=uid, uniqueId=u["uniqueId"], artworkId=aid, ctime=int(time.time() * 1000),
                 clientId=cid, apiClientId=cid)
    before = points()
    log(f"[info] 积分 {before}，提交 {param['batchSize']} 张 …")
    res = run_task(param, a.timeout)
    after = points()
    folder = out_dir(a.out)
    files = []
    for i, img in enumerate(res.get("images") or []):
        stem = f"{a.name}_{i + 1}" if a.name else None
        files.append({"file": download(img["image"], folder, stem), "url": img["image"],
                      "imageId": img.get("id"), "width": img.get("width"), "height": img.get("height")})
    log(f"[done] {len(files)} 张 -> {folder}，消耗 {before - after:g} 积分，剩余 {after:g}")
    return {"clientId": cid, "artworkId": aid, "module": param.get("module"), "pointsUsed": before - after,
            "pointsLeft": after, "images": files}


def _image_ref(a) -> dict:
    """Resolve --image-id / --client to a holopix image dict {id,image,width,height}."""
    if a.client:
        imgs = find_version(a.client)["images"]
        idx = (a.index or 1) - 1
        if idx >= len(imgs):
            raise HolopixError(f"{a.client} 只有 {len(imgs)} 张图")
        i = imgs[idx]
    else:
        raise HolopixError("需要 --client CLIENT_ID（可加 --index N 选第几张）")
    return {"id": i["id"], "image": i["image"], "width": i["width"], "height": i["height"]}


def _post_process(a, module: int, endpoint: str, extra: dict, poll_same: bool) -> dict:
    u = user()
    uid = u["id"]
    img = _image_ref(a)
    aid = artwork_id(a.artwork, uid, [], module)
    cid = new_client_id(uid)
    p = {"module": module, "source": 1, "userId": uid, "artworkId": aid, "clientId": cid,
         "apiClientId": cid, "batchSize": 1, "layoutRefer": img, "layoutReferId": img["id"],
         "originImgUrl": img["image"], "ctime": int(time.time() * 1000), **extra}
    before = points()
    t0 = time.time()
    url = None
    while time.time() - t0 < a.timeout:
        d = api(endpoint, {"message": json.dumps(p, ensure_ascii=False)})
        st = d.get("status") if isinstance(d, dict) else None
        if isinstance(st, int) and st < 0 and st != -999:
            raise HolopixError(STATUS_MSG.get(st, f"失败 status={st}"))
        if st == 3 and d.get("imgUrl"):
            url = d["imgUrl"]
            break
        if not poll_same:
            v = None
            try:
                v = api("/api/artwork/versionInfoByClientId", {"clientId": cid})
            except HolopixError:
                pass
            while not (v and v.get("images")) and time.time() - t0 < a.timeout:
                time.sleep(3)
                try:
                    v = api("/api/artwork/versionInfoByClientId", {"clientId": cid})
                except HolopixError:
                    v = None
            if v and v.get("images"):
                url = v["images"][0]["image"]
            break
        time.sleep(3)
    if not url:
        raise HolopixError(f"等待超时，clientId={cid}")
    after = points()
    folder = out_dir(a.out)
    f = download(url, folder, a.name)
    log(f"[done] -> {f}，消耗 {before - after:g} 积分，剩余 {after:g}")
    return {"clientId": cid, "file": f, "url": url, "pointsUsed": before - after, "pointsLeft": after}


def cmd_upscale(a):
    return _post_process(a, 20, "/aiApi/superImg",
                         {"rescaleFactor": a.factor, "superImgType": a.kind}, poll_same=True)


def cmd_cutout(a):
    return _post_process(a, 19, "/aiApi/remBg", {}, poll_same=False)


def cmd_whoami(a):
    u = user()
    r = api("/api/rights/getRights")
    mem = (r.get("memberList") or [{}])[0]
    out = {"userId": u["id"], "nickname": u["nickname"], "member": mem.get("memberType"),
           "memberEnd": mem.get("endTime"), "points": r["totalPoints"],
           "pointsExpire": r.get("memberPointsDdl"), "spaceGB": r.get("totalSpace")}
    log(f"{out['nickname']} | 会员 {out['member']} 到 {out['memberEnd']} | 积分 {out['points']}（{out['pointsExpire']} 清零）")
    return out


def cmd_balance(a):
    p = points()
    log(f"积分 {p}")
    return {"points": p}


def cmd_styles(a):
    items = all_styles(a.refresh)
    if a.base:
        items = [i for i in items if (i.get("ckptType") or "").lower().startswith(a.base.lower())]
    if a.q:
        qs = [q.lower() for q in a.q.split()]
        items = [i for i in items if all(q in ((i.get("modelName") or "") + (i.get("intro") or "")).lower() for q in qs)]
    for i in items[: a.limit]:
        log(f"{i['id']:>6}  {i.get('ckptType') or '':8} {i['modelName']}")
    log(f"共 {len(items)} 个（显示前 {min(len(items), a.limit)}）")
    return {"count": len(items), "styles": [{k: i.get(k) for k in ("id", "modelName", "ckptType", "preview")}
                                             for i in items[: a.limit]]}


def cmd_history(a):
    u = user()
    arts = api("/api/artwork/list", {"pageNo": 1, "pageSize": a.artworks, "orderCondition": 2, "offset": 0,
                                     "shareType": 0, "userId": u["id"]}).get("records") or []
    out = []
    for art in arts:
        vers = api("/api/artwork/versionList", {"artworkId": art["id"], "pageNo": 1, "pageSize": a.versions})
        vers = vers.get("records") if isinstance(vers, dict) else vers
        for v in vers or []:
            try:
                p = json.loads(v.get("param") or "{}")
            except ValueError:
                p = {}
            styles = [m.get("modelName") for m in p.get("modelList") or []]
            item = {"clientId": v.get("clientId"), "time": v.get("ctime"), "artwork": art["artworkName"],
                    "module": v.get("module"), "styles": styles, "prompt": (p.get("prompt") or "")[:120],
                    "images": [i["image"] for i in v.get("images") or []]}
            out.append(item)
            log(f"{item['time']}  {item['clientId']}  m={item['module']}  [{','.join(filter(None, styles))}]  "
                f"{len(item['images'])}张  {item['prompt'][:60]!r}")
    return {"versions": out}


def cmd_download(a):
    v = find_version(a.client)
    folder = out_dir(a.out)
    files = [download(i["image"], folder, f"{a.name}_{n + 1}" if a.name else None)
             for n, i in enumerate(v.get("images") or [])]
    log(f"[done] {len(files)} 张 -> {folder}")
    return {"files": files}


def main():
    ap = argparse.ArgumentParser(prog="holopix", description="Holopix AI 命令行（复用 Firefox 登录态）")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("whoami", help="账号、会员、积分")
    sub.add_parser("balance", help="只看积分")

    s = sub.add_parser("styles", help="列出/搜索风格模型（一键成稿用）")
    s.add_argument("-q", help="关键词，空格分隔多个（同时匹配名称和简介）")
    s.add_argument("--base", help="底模过滤：SDXL / Flux / A1 / A3 / Klein …")
    s.add_argument("--limit", type=int, default=30)
    s.add_argument("--refresh", action="store_true", help="刷新本地缓存（默认缓存 7 天）")

    h = sub.add_parser("history", help="最近的生成记录（含 clientId，可给 --like / upscale 用）")
    h.add_argument("--artworks", type=int, default=5)
    h.add_argument("--versions", type=int, default=5)

    def common(p):
        p.add_argument("--artwork", default=DEFAULT_ARTWORK, help=f"归到哪个作品（默认 {DEFAULT_ARTWORK}，不存在会新建）")
        p.add_argument("-o", "--out", help="输出目录（默认 ~/Pictures/holopix/日期/）")
        p.add_argument("--name", help="输出文件名前缀")
        p.add_argument("--timeout", type=int, default=600)

    g = sub.add_parser("gen", help="一键成稿出图（WebSocket）")
    g.add_argument("prompt", nargs="?", help="提示词（英文效果更稳）")
    g.add_argument("-s", "--style", type=int, help="风格模型 id（styles 查）")
    g.add_argument("--like", metavar="CLIENT_ID", help="复用某次历史生成的全部参数（任何模型都行），只换提示词")
    g.add_argument("-n", type=int, default=0, help="张数（默认 1；>4 要加 --yes）")
    g.add_argument("-r", "--ratio", help="比例，如 1:1 3:4 4:3 9:16 16:9")
    g.add_argument("--negative", help="负面提示词")
    g.add_argument("--simple-bg", dest="simple_bg", action="store_true", default=None, help="简单背景")
    g.add_argument("--set", action="append", metavar="KEY=JSON", help="直接覆盖任意参数，如 --set hdFix=true")
    g.add_argument("--yes", action="store_true", help="确认大批量")
    common(g)

    for name, helptext in (("upscale", "放大（超分）"), ("cutout", "一键抠图（去背景）")):
        p = sub.add_parser(name, help=helptext)
        p.add_argument("--client", required=True, help="源图所在生成记录的 clientId")
        p.add_argument("--index", type=int, default=1, help="第几张（从 1 开始）")
        if name == "upscale":
            p.add_argument("--factor", type=int, default=2, choices=[2, 4])
            p.add_argument("--kind", default="cartoon", choices=["cartoon", "person"], help="cartoon=插画/物件 person=人像")
        common(p)

    d = sub.add_parser("download", help="下载某次生成的全部图片")
    d.add_argument("--client", required=True)
    d.add_argument("-o", "--out")
    d.add_argument("--name")

    a = ap.parse_args()
    fn = globals()["cmd_" + a.cmd]
    try:
        res = fn(a)
        print(json.dumps({"ok": True, **res}, ensure_ascii=False, indent=1))
    except HolopixError as e:
        log(f"[error] {e}")
        print(json.dumps({"ok": False, "error": str(e)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
