"""Chromium journey against the real disposable PHP/PostgREST test stack."""

from datetime import datetime, timedelta
import re
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def exercise_browser(origin, sql, output, fixture_password):
    output.mkdir(parents=True, exist_ok=True)
    check_in = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date() + timedelta(days=30)
    check_out = check_in + timedelta(days=2)
    target = urlsplit(origin)

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=1,
            locale="vi-VN", timezone_id="Asia/Ho_Chi_Minh", service_workers="block",
        )
        # Do not reach the hosted demo, fonts/CDNs, or any other external host.
        def local_only(route):
            requested = urlsplit(route.request.url)
            if (requested.scheme, requested.netloc) == (target.scheme, target.netloc):
                route.continue_()
            else:
                route.abort()

        context.route("**/*", local_only)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def pick_dates():
            expect(page.locator("#bk-guests option[value='2']")).to_have_count(1)
            page.locator("#bk-guests").select_option("2")
            page.locator("#bk-checkin").fill(check_in.isoformat())
            page.locator("#bk-checkout").fill(check_out.isoformat())
            expect(page.locator("#bk-quote .total")).to_contain_text("230.000")
            expect(page.locator("#bk-submit")).to_be_enabled()

        page.goto(origin + "/customer/", wait_until="domcontentloaded")
        page.locator("#featured-units .card-title a").filter(has_text="Smoke Unit").click()
        expect(page.locator("#u-name")).to_have_text("Smoke Unit")
        pick_dates()
        page.locator("#bk-submit").click()
        expect(page).to_have_url(re.compile(r"/customer/login\.html\?next="))
        next_page = parse_qs(urlsplit(page.url).query)["next"]
        require(next_page == ["unit-detail.html?id=301"], "Login did not preserve the selected unit")
        page.locator("#email").fill("fixture-a@example.invalid")
        page.locator("#password").fill(fixture_password)
        page.locator("#login-form button[type='submit']").click()
        expect(page).to_have_url(origin + "/customer/unit-detail.html?id=301")
        expect(page.locator("#u-name")).to_have_text("Smoke Unit")
        print("PASS: Chromium featured catalog → quote → login → return to selected room")

        # The app preserves the selected room, not the dates; re-enter them.
        pick_dates()
        with page.expect_response(lambda r: "action=create-booking" in r.url and r.request.method == "POST") as booking:
            page.locator("#bk-submit").click()
        booked = booking.value
        require(booked.status == 201, f"Browser create booking returned HTTP {booked.status}")
        reference = booked.json()["data"]["booking_reference"]
        expect(page).to_have_url(re.compile(r"/customer/booking-success\.html\?ref="))
        expect(page.locator("#s-ref")).to_have_text(reference)
        expect(page.locator("#s-total")).to_contain_text("230.000")
        require(sql("SELECT count(*), min(total_amount) FROM public.bookings;") == "1|230000",
                "Browser booking not persisted with the expected total")
        page.screenshot(path=output / "01-booking-receipt.png", full_page=True)
        print("PASS: Chromium booking receipt matches the persisted reference and total")

        page.get_by_role("link", name="Xem đơn đặt", exact=True).click()
        row = page.locator("#list .booking-row").filter(has_text=reference)
        cancel = row.get_by_role("button", name="Hủy", exact=True)
        expect(cancel).to_be_visible()
        page.once("dialog", lambda dialog: dialog.accept())
        with page.expect_response(lambda r: "action=cancel-booking" in r.url and r.request.method == "POST") as cancellation:
            cancel.click()
        require(cancellation.value.status == 200, f"Browser cancellation returned HTTP {cancellation.value.status}")
        expect(row.locator(".status-pill")).to_have_text("Đã hủy")
        expect(cancel).to_have_count(0)
        require(sql("SELECT status FROM public.bookings;") == "cancelled", "Browser cancellation not persisted")
        page.screenshot(path=output / "02-cancelled-booking.png", full_page=True)
        require(not errors, "Browser page errors: " + " / ".join(errors))
        print("PASS: Chromium confirms cancellation and shows the persisted cancelled state")
        context.close()
        browser.close()
