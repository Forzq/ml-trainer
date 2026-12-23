"""Exercise the clearing with real pointer events and a mix of resident ages."""

from playwright.sync_api import expect


def check_village_play(page, logs):
    previous_size = page.viewport_size
    page.set_viewport_size({"width": 1360, "height": 1000})
    page.emulate_media(reduced_motion="no-preference")

    def mixed_ages(route):
        progress = route.fetch().json()
        for topic, score in zip(progress["topics"], (0, 80, 40, 75, 0, 45), strict=True):
            topic.update(total=100, mastered=score)
        route.fulfill(json=progress)

    page.route("**/api/progress*", mixed_ages)
    page.evaluate("renderVillage()")
    page.unroute("**/api/progress*", mixed_ages)
    clearing = page.locator(".village-clearing")
    clearing.scroll_into_view_if_needed()
    residents = clearing.locator(".village-resident")
    assert residents.evaluate_all("buttons => buttons.map(b => b.dataset.stage).join('')") == "021201"
    check_models(page, clearing)
    check_games(page, clearing, logs)

    def center(index):
        box = residents.nth(index).bounding_box()
        return box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.45, box["width"]

    def move_to(index):
        x, y, _ = center(index)
        page.mouse.move(x, y)

    def wait_for_effect(effect):
        expect(clearing.locator(f'[data-effect="{effect}"]').first).to_be_visible(timeout=2500)
        expect(clearing.locator("[data-trick]")).to_have_count(0)

    for index, (trick, effect, gift) in enumerate((
        ("pounce", "paw", "star"), ("tap", "paw", "acorn"), ("bite", "bite", "book"),
        ("tap", "paw", "photo"), ("pounce", "miss", "box"), ("bite", "bite", "house"),
    )):
        move_to(index)
        expect(residents.nth(index)).to_have_attribute("data-trick", trick, timeout=2200)
        if effect == "miss":
            page.mouse.move(0, 0)
        wait_for_effect(effect)
        move_to(index)
        wait_for_effect(gift)

    move_to(2)
    x, y, width = center(2)
    for offset in (-0.25, 0.25, -0.25, 0.25):
        page.mouse.move(x + width * offset, y, steps=4)
    wait_for_effect("heart")
    page.screenshot(path=str(logs / "preview-village.png"))

    x, y, _ = center(0)
    other_x, other_y, _ = center(1)
    page.mouse.move((x + other_x) / 2, (y + other_y) / 2)
    expect(clearing.locator('[data-trick="intercept"]')).to_have_count(2)
    wait_for_effect("star")

    move_to(0)
    expect(residents.first).to_have_attribute("data-curious", "")
    page.wait_for_timeout(210)
    x, y, width = center(0)
    page.mouse.move(x, y - width * .61)
    expect(residents.first).to_have_attribute("data-trick", "pounce", timeout=350)
    page.mouse.move(0, 0)
    wait_for_effect("miss")

    move_to(4)
    expect(residents.nth(4)).to_have_attribute("data-trick", "pounce")
    # Freeze at the apex and click the part of the model above the original button.
    point = residents.nth(4).evaluate("""button => {
        const motion = button.querySelector('.resident-motion');
        const jump = motion.getAnimations()[0];
        jump.pause();
        jump.currentTime = jump.effect.getTiming().duration * .8;
        const rect = motion.getBoundingClientRect();
        return [rect.left + rect.width / 2, button.getBoundingClientRect().top - 5];
    }""")
    page.mouse.click(*point)
    expect(page.locator("#resident-title")).to_contain_text("Шпунт")
    expect(clearing.locator("[data-trick], .village-effect")).to_have_count(0)
    page.keyboard.press("Escape")
    page.locator(".village-scene [data-play]").click()
    move_to(3)
    page.wait_for_timeout(750)
    expect(clearing.locator("[data-curious], [data-trick]")).to_have_count(0)

    page.emulate_media(reduced_motion="reduce")
    page.locator(".village-scene [data-play]").click()
    move_to(5)
    page.wait_for_timeout(750)
    expect(clearing.locator("[data-curious], [data-trick]")).to_have_count(0)
    page.mouse.move(0, 0)
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size(previous_size)
    page.evaluate("renderVillage()")
    check_weather(page, logs)


def check_models(page, clearing):
    models = clearing.locator("canvas.resident-model")
    expect(models).to_have_count(6)
    assert models.evaluate_all("""canvases => canvases.every(canvas => {
        const ctx = canvas.getContext("2d");
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        return pixels.some((channel, i) => i % 4 === 3 && channel !== 0);
    })""")
    assert page.evaluate("""() => {
        for (const age of [0, 1, 2]) {
            const pose = (step, action = "", beat = 0, lift = 0) => raccoonPose({
                id: 0, age, time: 0, face: .5, action, beat, lift, lean: 0, aimY: 0,
                walk: step == null ? null : raccoonWalk(.12 + .13 * step / 4, 24, 32),
            });
            const a = pose(.25), b = pose(.75), c = pose(1.5);
            const fixed = a.legs[0].ankle, later = b.legs[0].ankle;
            if (Math.abs(fixed.x - later.x - 3) > .01 || Math.abs(fixed.y - later.y - 4) > .01) return false;
            if (a.legs[1].ankle.y >= -5 || c.legs[0].ankle.y >= -5) return false;
            if (a.arms[0].hand.x === b.arms[0].hand.x) return false;
            const rest = pose(null), crouch = pose(null, "pounce", 22), air = pose(null, "pounce", 40, 35);
            if (crouch.hip.y <= rest.hip.y || air.legs.some(leg => leg.ankle.y >= -5)) return false;
            if (air.arms.some(arm => arm.hand.y > arm.shoulder.y)) return false;
        }
        return true;
    }""")


def check_games(page, clearing, logs):
    roll = page.locator(".village-conversation [data-roll]")
    page.mouse.move(0, 0)
    page.locator(".village-conversation [data-next]").click()
    page.wait_for_selector(".village-clearing[data-game]", timeout=6500)
    for width in (1360, 360):
        page.set_viewport_size({"width": width, "height": 1000})
        seen = set()
        for _ in range(10):
            if width != 1360 or seen:
                roll.click()
            name = clearing.get_attribute("data-game")
            assert name and name not in seen, (name, seen)
            seen.add(name)
            expect(clearing.locator("[data-playing]")).to_have_count(6 if name == "wave" else 2)
            assert clearing.evaluate("""el => {
                const frames = el.querySelectorAll('.village-effect');
                const motions = el.querySelectorAll('[data-playing] .resident-motion');
                return frames.length > 0 && [...frames, ...motions].every(node => {
                    const animation = node.getAnimations()[0];
                    if (!animation) return false;
                    animation.pause();
                    animation.currentTime = animation.effect.getTiming().duration * .45;
                    return true;
                });
            }""")
            if name == "portrait":
                page.screenshot(path=str(logs / f"preview-game-{width}.png"))
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator(".village-conversation [data-play]").click()
        expect(clearing.locator("[data-playing], .village-effect")).to_have_count(0)
        expect(roll).to_be_disabled()
        page.locator(".village-conversation [data-play]").click()
    page.set_viewport_size({"width": 1360, "height": 1000})
    roll.click()
    clearing.locator(".village-resident").first.hover()
    expect(clearing.locator("[data-playing], .village-effect")).to_have_count(0)
    page.mouse.move(0, 0)


def check_weather(page, logs):
    calls = []

    def weather(route):
        body = route.request.post_data_json
        calls.append(body)
        if "name" in body:
            route.fulfill(json=[{"name": "Минск", "country": "Беларусь", "lat": 53.9, "lon": 27.6}])
        else:
            route.fulfill(json={"temperature": -4, "day": False, "code": 73})

    page.route("**/api/weather/*", weather)
    control = page.locator("[data-weather-open]")
    sky = page.locator(".village-sky")
    control.click()
    assert not calls
    page.get_by_role("searchbox", name="Город").fill("Минск")
    page.locator("[data-search-city] button").click()
    page.get_by_role("button", name="Минск, Беларусь").click()
    expect(sky).to_have_attribute("data-weather", "snow")
    expect(sky).to_have_attribute("data-light", "night")
    expect(control).to_contain_text("Минск · -4°C · Снег")
    page.screenshot(path=str(logs / "preview-village-snow.png"))
    assert calls == [{"name": "Минск"}, {"lat": 53.9, "lon": 27.6}]
    page.evaluate("renderVillage()")
    expect(sky).to_have_attribute("data-weather", "snow")
    control.click()
    page.locator("[data-weather-off]").click()
    expect(control).to_have_text("Погода")
    assert sky.get_attribute("data-weather") is None
    assert page.evaluate("storage.get('mockroom-weather:local')") is None
    page.unroute("**/api/weather/*", weather)
