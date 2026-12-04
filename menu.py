import json
import os
import re
import sys
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

PAGE_URL = "https://www.facebook.com/p/SIA-Glaz%C5%ABra-61565568467194/"
ROOT = Path(__file__).resolve().parent
MENU_FILE = ROOT / "docs" / "data" / "menu.json"
TZ = ZoneInfo(os.environ.get("TIMEZONE", "Europe/Riga"))
FIRST_HOUR = 7
LAST_HOUR = 13
KEEP_ITEMS = 10
MAX_IMAGE_BYTES = 5 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
DECLINE_COOKIES = re.compile(r"decline optional cookies|only allow essential cookies|atteikt", re.I)
POSTS_RENDERED_JS = """() => [...document.querySelectorAll('[role="article"]')].some(article => article.innerText.trim().length > 40)"""
LARGEST_IMAGE_JS = """async article => {
  const images = [...article.querySelectorAll("img")];
  await Promise.all(images.map(image => image.decode().catch(() => {})));
  const large = images.filter(image => image.naturalWidth >= 400);
  large.sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight);
  return large[0]?.src || null;
}"""


def date_pattern(day):
    return re.compile(rf"(?<!\d){day:%d}\.{day:%m}\.(?:{day:%Y}|{day:%y})(?!\d)")


def load_menu():
    return json.loads(MENU_FILE.read_text())


def is_needed(now, menu):
    has_today = any(item.get("date") == now.date().isoformat() for item in menu.get("items", []))
    return now.weekday() < 5 and FIRST_HOUR <= now.hour < LAST_HOUR and not has_today


def fetch_post_image(day):
    from playwright.sync_api import TimeoutError, sync_playwright

    pattern = date_pattern(day)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            page = browser.new_page(locale="lv-LV", viewport={"width": 1280, "height": 2400})
            page.goto(PAGE_URL, wait_until="domcontentloaded", timeout=60_000)
            decline = page.get_by_role("button", name=DECLINE_COOKIES)
            if decline.count():
                decline.first.click()
            try:
                page.wait_for_function(POSTS_RENDERED_JS, timeout=45_000)
            except TimeoutError as error:
                raise RuntimeError(f"no posts rendered on {page.url} (login wall or blocked?)") from error
            for article in page.locator('[role="article"]').all():
                if not pattern.search(article.inner_text()):
                    continue
                src = article.evaluate(LARGEST_IMAGE_JS)
                if not src:
                    continue
                response = page.request.get(src, timeout=30_000)
                content_type = response.headers.get("content-type", "").split(";")[0]
                body = response.body()
                if not response.ok or content_type not in IMAGE_TYPES or len(body) > MAX_IMAGE_BYTES:
                    raise RuntimeError(f"unusable menu image: HTTP {response.status}, {content_type}, {len(body)} bytes")
                return body, IMAGE_TYPES[content_type]
            return None
        finally:
            browser.close()


def save_menu(menu, day, image, extension):
    image_dir = MENU_FILE.parent / "menu"
    image_dir.mkdir(exist_ok=True)
    name = f"{day.isoformat()}{extension}"
    (image_dir / name).write_bytes(image)
    items = [{"date": day.isoformat(), "image": f"menu/{name}"}] + [i for i in menu.get("items", []) if i.get("date") != day.isoformat()]
    for item in items[KEEP_ITEMS:]:
        if str(item.get("image", "")).startswith("menu/"):
            (image_dir / Path(item["image"]).name).unlink(missing_ok=True)
    MENU_FILE.write_text(json.dumps({**menu, "items": items[:KEEP_ITEMS]}, ensure_ascii=False, indent=2) + "\n")


def main():
    now = datetime.now(TZ)
    menu = load_menu()
    if "--check" in sys.argv:
        print(f"needed={'true' if is_needed(now, menu) else 'false'}")
        return
    day = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else now.date()
    found = fetch_post_image(day)
    if found is None:
        print(f"No menu post for {day} yet.")
        return
    save_menu(menu, day, *found)
    print(f"Saved menu for {day}.")


if __name__ == "__main__":
    main()
