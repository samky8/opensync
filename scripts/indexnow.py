"""Submit the canonical production sitemap to IndexNow after deployment."""
import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

HOST = "opensync.ca"
ORIGIN = "https://" + HOST
KEY = "b84c4f653be7490b9fa234d71c58e206"
KEY_URL = f"{ORIGIN}/{KEY}.txt"
ENDPOINT = "https://api.indexnow.org/indexnow"
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}


def read(url):
    req = urllib.request.Request(url, headers={"User-Agent": "OpenSync-IndexNow/1.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        if response.geturl() != url:
            raise ValueError(f"Unexpected redirect for {url}")
        return response.read()


def public_urls(xml):
    root = ET.fromstring(xml)
    if root.tag != f"{{{NS['s']}}}urlset":
        raise ValueError("Expected a canonical URL sitemap")
    urls = []
    for loc in root.findall("s:url/s:loc", NS):
        url = (loc.text or "").strip()
        parsed = urllib.parse.urlsplit(url)
        path = parsed.path
        if (
            parsed.scheme != "https" or parsed.netloc != HOST
            or parsed.query or parsed.fragment or not path.startswith("/")
            or path.split("/")[1] in {
                "api", "dashboard", "admin", "auth", "embed", "demo",
                "onboarding", "login", "signup", "reset-password",
            }
        ):
            raise ValueError(f"Non-public or non-canonical sitemap URL: {url}")
        urls.append(url)
    urls = list(dict.fromkeys(urls))
    if not urls:
        raise ValueError("Sitemap contains no URLs")
    return urls


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    # Deployment events can precede the public domain alias becoming available.
    for attempt in range(12):
        try:
            if read(KEY_URL).decode("utf-8").strip() != KEY:
                raise ValueError("Production IndexNow key does not match")
            urls = public_urls(read(ORIGIN + "/sitemap.xml"))
            break
        except (OSError, ValueError, ET.ParseError):
            if attempt == 11:
                raise
            time.sleep(10)
    print(f"Found {len(urls)} canonical public URLs")
    for start in range(0, len(urls), 10000):
        batch = urls[start:start + 10000]
        if args.dry_run:
            print("\n".join(batch))
            continue
        payload = json.dumps({
            "host": HOST, "key": KEY, "keyLocation": KEY_URL, "urlList": batch,
        }).encode("utf-8")
        req = urllib.request.Request(
            ENDPOINT, data=payload,
            headers={"Content-Type": "application/json; charset=utf-8",
                     "User-Agent": "OpenSync-IndexNow/1.0"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                if response.status not in (200, 202):
                    raise RuntimeError(f"Unexpected IndexNow status: {response.status}")
                print(f"IndexNow HTTP {response.status}: submitted {len(batch)} URLs")
        except urllib.error.HTTPError as error:
            raise RuntimeError(f"IndexNow rejected submission: HTTP {error.code}") from error


if __name__ == "__main__":
    main()
