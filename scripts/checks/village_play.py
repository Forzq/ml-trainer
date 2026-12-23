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
    check_village_visits(page)
    check_panorama(page, logs)
    page.evaluate("renderVillage()")
    check_weather(page, logs)


def check_panorama(page, logs):
    original_size = page.viewport_size
    page.set_viewport_size({"width": 1360, "height": 1000})
    page.evaluate("""() => storage.set('mockroom-oak:ml:local', JSON.stringify({stage:3,gardener:4}))""")
    page.evaluate("renderVillage()")
    expect(page.locator(".village-oak")).to_have_attribute("data-growth", "3")
    assert page.evaluate("storage.get('mockroom-oak:ml:local')") is None
    assert page.evaluate("""() => {
        const path = villageRoute({x:0,y:0}, {x:10,y:0}, [{left:3,right:7,top:-1,bottom:3}]);
        const stages = ["planks", "frame", "bench", "lamp", "swing", "gazebo"];
        const check = (total, thresholds) => thresholds.every((count, i) => {
            const before = villageSites([], { total, mastered: count - 1 });
            const after = villageSites([], { total, mastered: count });
            const last = map => map.sites.filter(site => site.art).at(-1).art;
            return last(before) === stages[i] && last(after) === stages[i + 1]
                && before.goal.endsWith("из " + count);
        });
        return path.length === 4 && path[1].y === -1 && path[2].y === -1 &&
            check(569, [29,86,171,285,427]) && check(560, [28,84,168,280,420])
            && check(336, [17,51,101,168,252]);
    }""")
    viewport = page.locator(".village-window")
    viewport.scroll_into_view_if_needed()
    box = viewport.bounding_box()
    page.mouse.move(box["x"] + box["width"] * .3, box["y"] + box["height"] * .3)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"] * .8, box["y"] + box["height"] * .3, steps=8)
    page.mouse.up()
    expect(page.locator('[data-zone="0"]')).to_have_attribute("aria-pressed", "true")
    with page.expect_response("**/api/village/events*", timeout=11000) as event:
        page.locator('[data-site="lake"]').click()
        expect(page.locator('[data-exploring="lake"]')).to_have_count(2)
        expect(page.locator(".village-tracking")).to_be_visible()
    assert event.value.json()["events"][0]["kind"] == "lake"
    page.locator(".village-scene").screenshot(path=str(logs / "preview-village-lake.png"))
    page.locator("[data-diary]").click()
    expect(page.locator("#village-diary")).to_contain_text("на озере")
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 360, "height": 900})
    page.evaluate("renderVillage()")
    page.locator(".resident-progress").first.click()
    expect(page.locator(".village-profile")).to_contain_text("Мечтательная")
    page.locator("[data-follow]").click()
    expect(page.locator(".village-tracking")).to_contain_text("Астра")
    expect(page.locator(".village-resident[data-exploring]")).to_have_count(2)
    page.locator('[data-zone="2"]').click()
    expect(page.locator(".village-tracking")).to_be_hidden()
    expect(page.locator('[data-zone="2"]')).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size(original_size)


def check_village_visits(page):
    clearing = page.locator(".village-clearing")
    oak = clearing.locator(".village-oak")
    toys = page.locator(".village-toys")
    play = page.locator(".village-scene [data-play]")
    residents = clearing.locator(".village-resident")
    original_size = page.viewport_size
    page.set_viewport_size({"width": 360, "height": 900})
    toys.locator('[data-toy="acorn"]').click()
    page.keyboard.press("Escape")
    expect(toys.locator('[aria-pressed="true"]')).to_have_count(0)
    toys.locator('[data-toy="acorn"]').click()
    residents.first.click()
    expect(clearing).to_have_attribute("data-game", "plant")
    expect(clearing.locator("[data-visiting]")).to_have_count(2)
    expect(clearing.locator("[data-watch]")).to_have_count(4)
    expect(page.locator(".village-line strong")).to_have_text("Астра")
    expect(page.locator("#resident-dialog")).not_to_be_visible()
    page.wait_for_selector('[data-visiting] .raccoon-sprite[style*="step-"]')
    page.wait_for_selector('[data-visiting] .raccoon-sprite[style*="crouch-"]')
    expect(oak).to_have_attribute("data-growth", "1")
    helper = clearing.locator(".speaking").get_attribute("data-resident")
    play.click()
    expect(clearing.locator("[data-playing], [data-visiting], [data-watch], .village-effect")).to_have_count(0)
    expect(toys.locator("button").first).to_be_disabled()
    page.set_viewport_size(original_size)
    page.mouse.move(0, 0)
    page.evaluate("renderVillage()")
    expect(oak).to_have_attribute("data-growth", "1")
    # After an ordinary game the previous helper should independently water the tree.
    page.locator(".village-conversation [data-roll]").click()
    page.wait_for_selector('.village-clearing[data-game="water"]', timeout=11500)
    expect(clearing.locator(".speaking")).to_have_attribute("data-resident", helper)
    expect(oak).to_have_attribute("data-growth", "2")
    for toy, game in (("ball", "pass"), ("fire", "fireside"), ("acorn", "water")):
        item = toys.locator(f'[data-toy="{toy}"]')
        if toy == "ball":
            item.drag_to(residents.last)
            expect(page.locator(".held-toy")).to_have_count(0)
            expect(page.locator(".village-line strong")).to_have_text("Рута")
        else:
            item.click()
            residents.last.click()
        expect(clearing).to_have_attribute("data-game", game)
        if toy == "ball":
            page.wait_for_selector('[data-visiting] .raccoon-sprite[style*="jump-"]')
    play.click()
    expect(oak).to_have_attribute("data-growth", "2")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


def check_models(page, clearing):
    models = clearing.locator(".resident-motion .raccoon-sprite")
    expect(models).to_have_count(6)
    assert models.evaluate_all("""sprites => sprites.every((sprite, index) => {
        const style = getComputedStyle(sprite);
        const age = Number(sprite.closest(".village-resident").dataset.stage);
        return ["residents", "step-a", "step-b"].some(pose =>
            style.backgroundImage.includes(pose + "-" + (index < 3 ? 1 : 2) + ".webp"))
            && style.backgroundPosition === (index % 3 * 50) + "% " + (age * 50) + "%";
    })""")
    assert page.evaluate("""async () => {
        const frame = document.createElement("canvas");
        frame.width = frame.height = 512;
        const ctx = frame.getContext("2d", {willReadFrequently: true});
        for (const sheet of [1, 2]) {
            const image = new Image();
            image.src = "/static/village/residents-" + sheet + ".webp";
            await image.decode();
            if (image.width !== 1536 || image.height !== 1536) return false;
            for (let i = 0; i < 9; i++) {
                ctx.clearRect(0, 0, 512, 512);
                ctx.drawImage(image, -(i % 3) * 512, -Math.floor(i / 3) * 512);
                const opaque = (x, y, w, h) => ctx.getImageData(x, y, w, h).data
                    .some((value, j) => j % 4 === 3 && value > 128);
                if (!opaque(150, 480, 106, 8) || !opaque(256, 480, 106, 8)) return false;
                if (opaque(0, 490, 512, 22) || opaque(0, 0, 512, 20)) return false;
            }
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
