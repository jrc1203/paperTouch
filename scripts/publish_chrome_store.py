"""Submit an approved package to Chrome Web Store API v2."""

import json
import os
from pathlib import Path
import re
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zipfile import ZipFile

API = "https://chromewebstore.googleapis.com"


def request(url, *, data=None, token=None, content_type=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if content_type:
        headers["Content-Type"] = content_type
    try:
        with urlopen(Request(url, data=data, headers=headers), timeout=90) as response:
            return json.load(response)
    except HTTPError as error:
        # Never echo upstream bodies or credentials into Actions logs.
        raise SystemExit(f"Release API request failed (HTTP {error.code}). Check the store dashboard.")


def version_key(version):
    return tuple(int(part) for part in (version + ".0.0.0").split(".")[:4])


def publish(package):
    publisher = os.environ["CWS_PUBLISHER_ID"]
    item = os.environ["CWS_EXTENSION_ID"]
    if not re.fullmatch(r"[A-Za-z0-9_-]+", publisher) or not re.fullmatch(r"[a-p]{32}", item):
        raise SystemExit("Invalid publisher or extension ID.")
    form = urlencode({
        "grant_type": "refresh_token",
        "client_id": os.environ["CWS_CLIENT_ID"],
        "client_secret": os.environ["CWS_CLIENT_SECRET"],
        "refresh_token": os.environ["CWS_REFRESH_TOKEN"],
    }).encode()
    token = request("https://oauth2.googleapis.com/token", data=form,
                    content_type="application/x-www-form-urlencoded")["access_token"]
    path = f"v2/publishers/{publisher}/items/{item}"
    status_url = f"{API}/{path}:fetchStatus"
    with ZipFile(package) as archive:
        version = json.loads(archive.read("manifest.json"))["version"]
    status = request(status_url, token=token)
    if status.get("takenDown") or status.get("warned"):
        raise SystemExit("The store flagged this item. Review the dashboard before publishing.")
    if not status.get("publishedItemRevisionStatus"):
        raise SystemExit("Publish the first listing manually before enabling automation.")
    for key in ("publishedItemRevisionStatus", "submittedItemRevisionStatus"):
        for channel in status.get(key, {}).get("distributionChannels", []):
            current = channel.get("crxVersion")
            if current and version_key(version) <= version_key(current):
                print(f"No submission needed. Store already has {current} or newer.")
                return
    result = request(f"{API}/upload/{path}:upload", data=package.read_bytes(),
                     token=token, content_type="application/zip")
    state = result.get("uploadState")
    if result.get("crxVersion") not in (None, version):
        raise SystemExit("The upload response reported a different package version.")
    for _ in range(30):
        if state not in ("IN_PROGRESS", "UPLOAD_IN_PROGRESS"):
            break
        time.sleep(10)
        state = request(status_url, token=token).get("lastAsyncUploadState")
    if state != "SUCCEEDED":
        raise SystemExit(f"Upload was not confirmed ({state}). Check the dashboard before retrying.")
    request(f"{API}/{path}:publish", data=b"{}", token=token, content_type="application/json")
    print(f"paperTouch {version} submitted for Chrome Web Store review.")


if __name__ == "__main__":
    publish(Path(sys.argv[1]))
