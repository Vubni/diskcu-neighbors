const { createHmac } = require("node:crypto");
const { expect, test } = require("@playwright/test");
const { BASE_URL, FIXTURE_TOKEN } = require("./settings.cjs");

function signedInitData(user) {
  const values = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: `test-${user.id}`,
    user: JSON.stringify(user),
  };
  const message = Object.entries(values).map(([name, value]) => `${name}=${value}`).join("\n");
  const key = createHmac("sha256", "WebAppData").update(FIXTURE_TOKEN).digest();
  const hash = createHmac("sha256", key).update(message).digest("hex");
  return new URLSearchParams({ ...values, hash }).toString();
}

function projectOffset(testInfo) {
  return testInfo.project.name === "mobile-webkit" ? 1 : 0;
}

async function start(page, user) {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const initData = user ? signedInitData(user) : "";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (/\/telegram-web-app(?:\.[a-f0-9]{12})?\.js$/.test(url.pathname)) {
      return route.fulfill({
        contentType: "application/javascript",
        body: `window.Telegram = { WebApp: {
          initData: ${JSON.stringify(initData)}, colorScheme: "dark",
          ready() {}, expand() {}, onEvent() {}, openTelegramLink(url) { window.openedContact = url; },
          isVersionAtLeast(version) { return version === '6.1'; },
          BackButton: {
            show() { window.backVisible = true; }, hide() { window.backVisible = false; },
            onClick(callback) { window.telegramBack = callback; }
          },
        } };`,
      });
    }
    return url.origin === BASE_URL ? route.continue() : route.abort();
  });
  await page.goto("/");
  return errors;
}

async function join(request, user, block, wing = "A", side = "a") {
  const response = await request.post("/api/join", {
    data: { wing, num: block, side, capacity: 3, consent: "2026-12-21" },
    headers: { Authorization: "tma " + signedInitData(user) },
  });
  await expect(response).toBeOK();
}

test("registers in Telegram, changes capacity and keeps the room after reload", async ({ page }, testInfo) => {
  const offset = projectOffset(testInfo);
  const block = 305 + offset;
  const user = { id: 7001 + offset, first_name: "Тестовый жилец", username: "test_resident" };
  await page.emulateMedia({colorScheme:"light"});
  const errors = await start(page, user);
  await expect(page.locator('[data-mode="dark"]')).toHaveAttribute("aria-pressed","true");

  await page.locator("#wings label").first().click();
  await page.getByLabel("Номер блока").fill(String(block));
  await page.locator("#sides label").first().click();
  await page.locator("#privacyConsent").check();
  await page.getByRole("button", { name: /Проверить адрес/ }).click();
  await page.locator("#capacity label").nth(1).click();
  await page.getByRole("button", { name: /Сохранить комнату/ }).click();
  await expect(page.getByRole("heading", { name: "Мой профиль" })).toBeVisible();
  await expect(page.locator("#myName")).toHaveText(user.first_name);
  await expect(page.locator("#myRoom")).toHaveText(`${block}a`);
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*3/);

  await page.getByRole("button", { name: /Изменить вместимость/ }).click();
  const dialog = page.getByRole("dialog", { name: "Вместимость комнаты" });
  await dialog.locator("label").filter({ hasText: /^4$/ }).click();
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*4/);

  await page.reload();
  await page.getByRole("button", { name: "Профиль", exact: true }).click();
  await expect(page.locator("#myRoom")).toHaveText(`${block}a`);
  await expect(page.locator("#occupancy")).toHaveText(/1\s*\/\s*4/);
  expect(errors).toEqual([]);
});

test("shows neighbors and opens the correct room on plan and corridor", async ({ page, request }, testInfo) => {
  const offset = projectOffset(testInfo);
  const block = 309 + offset;
  const user = { id: 7101 + offset, first_name: "Сосед с картой" };
  const neighbor = { id: 7201 + offset, first_name: "Тестовый сосед" };
  await join(request, user, block);
  await join(request, neighbor, block);
  const errors = await start(page, user);

  await expect(page.locator("#list").getByText(neighbor.first_name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  await expect(page.locator("#mapOwnAddress")).toHaveText(`A · ${block}a`);
  const search = page.getByRole("searchbox", { name: "Номер комнаты или блока" });
  await search.fill("299а");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(search).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#mapSearchError")).toBeVisible();

  await search.fill(`${block}а`);
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(search).toHaveAttribute("aria-invalid", "false");
  const sheet = page.getByRole("region", { name: "Выбранный блок" });
  await expect(sheet.getByRole("heading", { name: `Блок ${block}` })).toBeVisible();
  await sheet.locator("button[data-room]").filter({ hasText: new RegExp(`${block}\\.a`) }).click();
  const room = page.getByRole("dialog");
  await expect(room.getByRole("heading", { name: `Комната ${block}.a` })).toBeVisible();
  await expect(room.getByText(neighbor.first_name, { exact: true })).toBeVisible();
  await room.getByRole("button", { name: "Закрыть", exact: true }).click();
  await expect(room).toBeHidden();
  await sheet.getByRole("button", { name: "Закрыть карточку блока" }).click();

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await expect(page.getByRole("button", { name: "Коридор", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#mapStage svg.aisle")).toBeVisible();
  await page.getByRole("button", { name: /Моя комната/ }).click();
  await expect(sheet.getByRole("heading", { name: `Блок ${block}` })).toBeVisible();
  expect(errors).toEqual([]);
});

test("opens a public preview without resident API calls and remembers the chosen theme", async ({ page }) => {
  const requests = [];
  page.on("request", req => {
    if (new URL(req.url()).pathname.startsWith("/api/")) requests.push(req.url());
  });
  const errors = await start(page);
  await expect(page.locator("#status")).toContainText("Режим просмотра");
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  await expect(page.locator('.themeRail button')).toHaveCount(2);
  await expect(page.locator('[data-mode="dark"]')).toHaveAttribute("aria-pressed","true");
  await page.evaluate(()=>localStorage.setItem("neighbors-theme","auto"));
  await page.emulateMedia({colorScheme:"light"});
  await page.reload();
  await expect(page.locator('[data-mode="light"]')).toHaveAttribute("aria-pressed","true");
  await page.emulateMedia({colorScheme:"dark"});
  await expect(page.locator('[data-mode="dark"]')).toHaveAttribute("aria-pressed","true");
  await page.getByRole("button", { name: "Светлая тема" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("#status")).toContainText("Режим просмотра");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Светлая тема" })).toHaveAttribute("aria-pressed", "true");
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test("shows all blocks on the complete building D plans and opens newly mapped rooms", async ({ page }) => {
  const errors = await start(page);
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  await page.getByRole("button", { name: "Корпус D", exact: true }).click();
  const blocks = page.locator(".floorplan [data-block]");
  await expect(page.getByRole("button", { name: "4 этаж" })).toHaveAttribute("aria-pressed", "true");

  const kitchen = page.getByRole("button", { name: "Кухня (примерно)", exact: true });
  const kitchenDialog = page.getByRole("dialog");
  for (const floor of [2, 3, 4]) {
    await page.getByRole("button", { name: `${floor} этаж` }).click();
    await expect(kitchen).toHaveAttribute("transform", "translate(630 456)");
    await kitchen.click();
    await expect(kitchenDialog).toContainText(`Рядом с ${floor}11.b`);
    await kitchenDialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  }
  await expect(blocks).toHaveCount(16);
  await page.getByRole("button", { name: "2 этаж" }).click();
  await expect(blocks).toHaveCount(16);

  const search = page.getByRole("searchbox", { name: "Номер комнаты или блока" });
  const sheet = page.getByRole("region", { name: "Выбранный блок" });
  await search.fill("206а");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(sheet.locator(".mapRoomLinks button[data-room='206.a']")).toBeVisible();
  await page.getByRole("button", { name: "3 этаж" }).click();
  await expect(blocks).toHaveCount(16);
  await expect(blocks.filter({ hasText: "306" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "2 этаж" }).click();

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await search.fill("203");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page.locator(".aisle [data-room='203']")).toBeVisible();
  await expect(sheet.locator(".mapRoomLinks button")).toHaveText(["Комната 203"]);
  expect(errors).toEqual([]);
});

test("opens both lower floors of building A with their room and facility labels", async ({ page }, testInfo) => {
  const offset = projectOffset(testInfo);
  const number = String(101 + offset);
  const user = { id: 7401 + offset, first_name: "Жилец первого этажа" };
  const errors = await start(page, user);
  await page.setViewportSize({ width: 320, height: 800 });

  await page.locator("#wings label").first().click();
  await page.getByLabel("Номер блока").fill(number);
  await expect(page.locator("#sides")).toBeHidden();
  await page.locator("#privacyConsent").check();
  await page.getByRole("button", { name: /Проверить адрес/ }).click();
  await page.locator("#capacity label").nth(1).click();
  await page.getByRole("button", { name: /Сохранить комнату/ }).click();
  await expect(page.locator("#myRoom")).toHaveText(number);
  await page.getByRole("button", { name: "Карта", exact: true }).click();
  await expect(page.getByRole("button", { name: "1 этаж", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".floorplan [data-block]")).toHaveCount(9);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("button", { name: "−1 этаж, подвал" }).click();
  await expect(page.getByText("Подвал · этаж −1", { exact: true })).toBeVisible();
  await expect(page.locator(".floorplan [data-block]")).toHaveCount(0);
  const dialog = page.getByRole("dialog");
  for (const [label, position] of [["Багажная", "translate(767 12)"], ["Прачечная", "translate(770 391)"]]) {
    const facility = page.getByRole("button", { name: label, exact: true });
    await expect(facility).toHaveAttribute("transform", position);
    await facility.click();
    await expect(dialog.getByRole("heading", { name: label })).toBeVisible();
    await dialog.getByRole("button", { name: "Закрыть", exact: true }).click();
  }

  await page.getByRole("button", { name: "Коридор", exact: true }).click();
  await page.locator(".zones").getByRole("button", { name: "Правая часть" }).click();
  await expect(page.locator(".aisle [data-place=luggage]")).toBeVisible();
  await expect(page.locator(".aisle [data-place=laundry]")).toBeVisible();
  await page.getByRole("button", { name: "1 этаж", exact: true }).click();
  await page.getByRole("searchbox", { name: "Номер комнаты или блока" }).fill("109б");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page.locator(".mapRoomLinks button[data-room='109.b']")).toBeVisible();
  expect(errors).toEqual([]);
});

test("keeps plan position, searches across buildings and returns home", async ({ page }) => {
  const errors = await start(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.click('[data-page="map"]');
  await expect(page.locator('[data-block][aria-pressed=true]')).toHaveCount(0);
  await page.click('#mapOwnRoom');
  await page.click('[data-zoom="in"]');
  await expect(page.locator('[data-block="302"]')).toBeInViewport({ ratio: 0.9 });
  await page.click('[data-close-sheet]');
  await page.locator(".scroll").evaluate(el => { el.scrollLeft = 100; });
  await page.click('[data-map-view="1"]');
  await page.click('[data-map-view="0"]');
  expect(await page.locator(".scroll").evaluate(el => el.scrollLeft)).toBeCloseTo(100, 0);
  for (const level of [4, 5, 3]) {
    await page.click('[data-floor="' + level + '"]');
    await expect(page.locator('[data-zoom="reset"]')).toHaveText("175%");
    expect(await page.locator(".scroll").evaluate(el => el.scrollLeft)).toBeCloseTo(100, 0);
  }
  await page.click('[data-zoom="reset"]');
  await expect(page.locator('[data-zoom="out"]')).toBeDisabled();
  await page.fill("#mapQuery", "Д · 206.б");
  await page.click(".mapFind");
  await expect(page.locator('[data-building="D"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mapRoomLinks .on")).toHaveText("Комната 206.b");
  await page.click("[data-territory]");
  await page.click("#mapOwnRoom");
  await expect(page.locator(".mapRoomLinks .on")).toHaveText("Комната 302.a");
  await expect(page.locator('[data-building="A"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("shares a pending building request, retries failed reads and links a directory room to the plan", async ({ page, request }, info) => {
  const user = { id: 7501 + projectOffset(info), first_name: "Жилец" };
  await join(request, user, 311);
  const errors = await start(page, user);
  let count = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/api/browse", async route => {
    if (++count === 1) {
      await gate;
      return route.fulfill({ status: 502, body: "Temporary failure" });
    }
    await route.continue();
  });
  await page.click('[data-page="map"]');
  await expect(page.locator(".floorplan")).toBeVisible();
  await page.click('[data-page="explore"]');
  release();
  await expect(page.locator("#retryBrowse")).toBeVisible();
  expect(count).toBe(1);
  await page.click("#retryBrowse");
  await page.check("#occupiedOnly");
  await expect(page.locator("#roomList .roomCard").filter({ hasText: "311b" })).toHaveCount(0);
  await page.locator("#roomList .roomCard").filter({ hasText: "311a" }).click();
  await page.click("#roomOnMap");
  await expect(page.locator(".mapRoomLinks .on")).toHaveText("Комната 311.a");
  await page.route("**/api/residents", route => route.abort(), { times: 1 });
  await page.click(".mapRoomLinks .on");
  await page.locator("#mapDialogBody button").click();
  await expect(page.locator("#mapDialogBody")).toContainText(user.first_name);
  expect(count).toBe(2);
  expect(errors).toEqual([]);
});

test("handles a first visit with the bundled Telegram SDK, then a move to a room without letters", async ({ page }, info) => {
  const id = 7601 + projectOffset(info);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => { window.TelegramWebviewProxy = { postEvent() {} }; });
  const params = new URLSearchParams({
    tgWebAppPlatform: "ios", tgWebAppVersion: "8.0",
    tgWebAppData: signedInitData({ id, first_name: "Новосёл" }),
  });
  await page.goto("/#" + params);
  await page.fill("#num", "A · 407б");
  await expect(page.locator("#addressHint")).toContainText("407b");
  await page.check("#privacyConsent");
  await page.click("#submit");
  await expect(page.locator("#confirmAddress")).toBeVisible();
  if (await page.locator("#capacity").isVisible()) await page.locator("#capacity label").nth(1).click();
  await page.click("#submit");
  await expect(page.locator("#myRoom")).toHaveText("407b");
  await page.click("#seeNeighbors");
  await page.click('[data-page="map"]');
  await expect(page.locator('[data-floor="4"]')).toHaveAttribute("aria-pressed","true");
  await page.click('[data-page="profile"]');
  await page.click("#edit");
  await page.fill("#num", "303");
  await expect(page.locator("#sides")).toBeHidden();
  await page.click("#submit");
  await expect(page.locator("#confirmAddress")).toBeVisible();
  if (await page.locator("#capacity").isVisible()) await page.locator("#capacity label").nth(0).click();
  await page.click("#submit");
  await expect(page.locator("#myRoom")).toHaveText("303");
  await page.click('[data-page="map"]');
  await page.click("#mapOwnRoom");
  await expect(page.locator(".mapRoomLinks button")).toHaveText(["Комната 303"]);
  await page.click(".mapRoomLinks button");
  const back = () => page.evaluate(() => window.Telegram.WebView.receiveEvent("back_button_pressed"));
  await back();
  await expect(page.locator("#mapDialog")).toBeHidden();
  await back();
  await expect(page.locator("#mapBlockSheet")).toBeHidden();
  await back();
  await expect(page.locator("#directory")).toBeVisible();
  expect(errors).toEqual([]);
});

test("rapid floor changes and a delayed response cannot replace the last building", async ({ page, request }, info) => {
  const user = { id: 7701 + projectOffset(info), first_name: "Тест карты" };
  await join(request, user, 312);
  const errors = await start(page, user);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route("**/api/browse", async route => {
    if (route.request().postDataJSON().wing !== "B") return route.continue();
    await gate;
    await route.fulfill({ json: { rooms: [] } });
  });
  await page.click('[data-page="map"]');
  const pending = page.waitForRequest(r => r.url().endsWith("/api/browse") && r.postDataJSON().wing === "B");
  await page.click('[data-building="B"]');
  await pending;
  const top = await page.locator(".floorplan").evaluate(node => node.getBoundingClientRect().top);
  await expect(page.locator("#mapStatus")).toContainText("Загружаем");
  expect(await page.locator(".floorplan").evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(top, 0);
  await page.click('[data-building="D"]');
  await page.click("#mapOwnRoom");
  release();
  await expect(page.locator("#mapBlockSheet .mapAvatar").first()).toBeVisible();
  for (const width of [320, 390, 900]) {
    await page.setViewportSize({ width, height: 760 });
    const checkedFloors = await page.evaluate(() => {
      let count = 0;
      for (const building of document.querySelectorAll("[data-building]")) {
        building.click();
        for (const floor of document.querySelectorAll("[data-floor]:not([hidden])")) {
          floor.click();
          if (!document.querySelector("#mapStage .floorplan") ||
              floor.getAttribute("aria-pressed") !== "true" || document.documentElement.scrollWidth > innerWidth) {
            throw Error("Invalid plan for " + building.dataset.building + floor.dataset.floor);
          }
          if (!document.querySelector("#mapViews").hidden) {
            document.querySelector('[data-map-view="1"]').click();
            for (const zone of [0, 1, 2]) {
              document.querySelector('.zones [data-zone="' + zone + '"]').click();
              if (!document.querySelector("svg.aisle") || document.documentElement.scrollWidth > innerWidth) {
                throw Error("Invalid corridor");
              }
            }
            document.querySelector('[data-map-view="0"]').click();
          }
          count++;
        }
      }
      return count;
    });
    expect(checkedFloors).toBe(15);
  }
  expect(errors).toEqual([]);
});

test("keeps plan markers inside the facade and corridor labels inside their rooms", async ({ page }) => {
  const errors = await start(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.click('[data-page="map"]');
  const issues = await page.evaluate(async () => {
    await document.fonts.ready;
    const issues = [];
    function inside(element, polygon) {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      const inverse = polygon.getScreenCTM().inverse();
      return [left, right].every(x => [top, bottom].every(y =>
        polygon.isPointInFill(new DOMPoint(x, y).matrixTransform(inverse))));
    }
    for (const building of document.querySelectorAll("[data-building]")) {
      building.click();
      for (const floor of document.querySelectorAll("[data-floor]:not([hidden])")) {
        floor.click();
        const key = building.dataset.building + floor.dataset.floor;
        const plan = document.querySelector(".floorplan");
        const shell = plan.querySelector(".floorSurface");
        const markers = [];
        for (const marker of plan.querySelectorAll(".mapLandmarkIcon,.numberPlate")) {
          const name = marker.closest("[role=button]").getAttribute("aria-label");
          if (!inside(marker, shell)) issues.push([key, name, "outside"]);
          const box = marker.getBoundingClientRect();
          for (const [other, rect] of markers) {
            if (box.left < rect.right && rect.left < box.right &&
                box.top < rect.bottom && rect.top < box.bottom) issues.push([key, name, other]);
          }
          markers.push([name, box]);
        }
        if (document.querySelector("#mapViews").hidden) continue;
        document.querySelector('[data-map-view="1"]').click();
        for (const zone of [0, 1, 2]) {
          document.querySelector('.zones [data-zone="' + zone + '"]').click();
          const aisle = document.querySelector(".aisle");
          const frame = aisle.getBoundingClientRect();
          for (const el of aisle.querySelectorAll(".roomLabel,.mapLandmarkIcon")) {
            const box = el.getBoundingClientRect();
            if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom)
              issues.push([key, zone, el.textContent, "clipped"]);
            if (el.matches(".roomLabel") && !inside(el, el.closest("[data-room]").querySelector("polygon")))
              issues.push([key, zone, el.textContent, "crosses wall"]);
          }
        }
        document.querySelector('[data-map-view="0"]').click();
      }
    }
    return issues;
  });
  expect(issues).toEqual([]);
  expect(errors).toEqual([]);
});

test("starts with a clean floor and clears selections even when a plan is reused", async ({ page, request }, info) => {
  const user = { id: 7901 + projectOffset(info), first_name: "Жилец" };
  await join(request, user, 318);
  const errors = await start(page, user);
  const clean = async () => {
    await expect(page.locator(".floorplan")).toBeVisible();
    await expect(page.locator(".floorplan [data-block][aria-pressed=true], .floorplan [data-paint][fill]")).toHaveCount(0);
    await expect(page.locator(".blockPicker [aria-pressed=true]")).toHaveCount(0);
    await expect(page.locator(".mapBoardHead span")).toHaveText("Выбери блок");
    await expect(page.locator("#mapBlockSheet")).toBeHidden();
    await expect(page.locator("#mapQuery")).toHaveValue("");
    await expect(page.locator('[data-zoom="reset"]')).toHaveText("100%");
  };
  await page.click('[data-page="map"]');
  await clean();
  await expect(page.locator('[data-floor="3"]')).toHaveAttribute("aria-pressed","true");
  for (const wing of ["B", "D", "A"]) {
    await page.click('[data-building="' + wing + '"]');
    await clean();
    await page.click('[data-floor="2"]');
    await clean();
  }
  await page.click('[data-floor="3"]');
  await page.click(".blockPicker summary");
  await page.click('[data-pick="318"]');
  await expect(page.locator('[data-pick="318"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".mapBoardHead span")).toHaveText("Блок 318");
  await expect(page.locator('[data-block="318"]')).toHaveAttribute("aria-pressed", "true");
  await page.click("[data-close-sheet]");
  await clean();
  await page.click("#mapOwnRoom");
  await page.click('[data-zoom="in"]');
  await page.click('[data-page="directory"]');
  await page.click('[data-page="map"]');
  await clean();
  await page.click('[data-map-view="1"]');
  await expect(page.locator('[data-room-paint][fill="var(--map-focused)"], [data-room-paint][fill="var(--map-selected)"]')).toHaveCount(0);
  await page.click('[data-page="directory"]');
  await page.click("#homeMap");
  await expect(page.locator(".mapRoomLinks .on")).toHaveText("Комната 318.a");
  await page.click('[data-page="map"]');
  await clean();
  expect(errors).toEqual([]);
});

async function pressBack(page) {
  await page.evaluate(() => {
    if (!window.backVisible) throw Error("Telegram back button is hidden");
    window.telegramBack();
  });
}

async function expectFits(page) {
  const issues = await page.evaluate(async () => {
    await document.fonts.ready;
    const elements = document.querySelectorAll("body,main,button,summary,h1,h2,.person,.person>div,.identity>div,.agQuote,.agRow small,[role=status],[role=alert],#mapDialogBody,#pages");
    return Array.from(elements).filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
      .map(el => [el.id || el.className || el.tagName, el.scrollWidth - el.clientWidth]);
  });
  expect(issues).toEqual([]);
}

test("single-room neighbors show once, search the entire floor and open the right contact", async ({ page, request }, info) => {
  const offset = projectOffset(info);
  const user = { id: 8100 + offset, first_name: "Жилец" };
  const neighbor = { id: 8110 + offset, first_name: "Александра-Елизавета Вишневская-Ковальчук", username: "aleksandra_wisniewska_kowalczyk" };
  await join(request, user, 203, "D");
  await join(request, neighbor, 203, "D");
  await join(request, { id: 8120 + offset, first_name: "Семён" }, 205, "D", "b");
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await start(page, user);
  await expect(page.locator("#tabs button")).toHaveCount(2);
  await expect(page.locator("#list")).toContainText(neighbor.first_name);
  await page.click("#agreementEntry");
  await expect(page.locator(".agRow")).toHaveCount(7);
  await expect(page.locator("#agreements")).not.toContainText("Мусор");
  await expect(page.locator("[data-scope]")).toHaveCount(0);
  await pressBack(page);
  await page.locator("#tabs button").last().click();
  await page.fill("#neighborQuery", "205.б");
  await expect(page.locator("#list")).toContainText("Семён");
  await page.fill("#neighborQuery", "семен");
  await expect(page.locator("#list")).toContainText("205b");
  await page.fill("#neighborQuery", "НикогоНет");
  await expect(page.locator("#list .empty")).toBeVisible();
  await page.click("#list .empty button");
  await page.fill("#neighborQuery", "@aleksandra");
  await expectFits(page);
  await page.locator("#list .person").first().click();
  expect(await page.evaluate(() => window.openedContact)).toBe("https://t.me/" + neighbor.username);
  await pressBack(page);
  await expect(page.locator("#neighborQuery")).toHaveValue("");
  await pressBack(page);
  await expect(page.locator("#neighborSearch")).toBeHidden();
  expect(errors).toEqual([]);
});

test("all six entrance arrows point into their buildings", async ({page}) => {
  const errors=await start(page);
  await page.click('[data-page="map"]');
  await page.click('[data-territory]');
  const arrows=page.locator('.campusDoors [data-entrance]');
  await expect(arrows).toHaveCount(6);
  const directions=await arrows.evaluateAll(paths=>paths.map(arrow=>{
    const id=arrow.dataset.entrance;
    const roof=document.querySelector(`[data-campus-building="${id}"] .campusRoof, [data-room-list="${id}"] .campusRoof`);
    const matrix=roof.getCTM().inverse().multiply(arrow.getCTM());
    const tip=arrow.getPointAtLength(0);
    const inside=scale=>roof.isPointInFill(new DOMPoint(tip.x*scale,tip.y*scale).matrixTransform(matrix));
    return inside(3) && !inside(-3) ? id : 'reversed '+id;
  }));
  expect(directions.sort()).toEqual(['A','B','C','C','D','E']);
  expect(errors).toEqual([]);
});

test("rooms search spans floors and returns from map to filtered results", async ({ page, request }, info) => {
  const user = { id: 8200 + projectOffset(info), first_name: "Жилец каталога" };
  await join(request, user, 201);
  await join(request, { id: 8210 + projectOffset(info), first_name: "Яна" }, 418, "A", "b");
  const errors = await start(page, user);
  await page.click('[data-page="explore"]');
  await page.click("#toggleRoomSearch");
  await page.check("#occupiedOnly");
  await page.fill("#roomQuery", "418.б");
  await expect(page.locator("#roomList .roomCard")).toHaveCount(1);
  await page.click("#roomList .roomCard");
  await expect(page.locator("#roomPeople")).toContainText("Яна");
  await page.click("#roomOnMap");
  await expect(page.locator(".mapRoomLinks .on")).toContainText("418.b");
  await pressBack(page);
  await expect(page.locator("#mapBlockSheet")).toBeHidden();
  await pressBack(page);
  await expect(page.locator("#roomTitle")).toHaveText("Комната 418b");
  await pressBack(page);
  await expect(page.locator("#roomQuery")).toHaveValue("418.б");
  await expect(page.locator("#occupiedOnly")).toBeChecked();
  await pressBack(page);
  await expect(page.locator("#roomQuery")).toBeHidden();
  await expect(page.locator("#browseFloor [aria-pressed=true]")).toHaveText("2");
  await page.click('[data-page="map"]');
  await expect(page.locator("#backToRoom")).toBeHidden();
  await page.click("[data-territory]");
  await page.locator('[data-room-list="E"]').press("Enter");
  await expect(page.locator("#browseWing [aria-pressed=true]")).toHaveText("E");
  await expect(page.locator("#browseNote")).toContainText("пока нет");
  await expect(page.locator("#floorFilter")).toBeHidden();
  expect(errors).toEqual([]);
});

test("block agreements handle long Unicode text, peer confirmation and late refresh", async ({ page, request, context }, info) => {
  const offset = projectOffset(info);
  const user = { id: 8300 + offset, first_name: "Автор" };
  const peer = { id: 8310 + offset, first_name: "Соседка" };
  const num = 212 + offset;
  await join(request, user, num, "B");
  await join(request, peer, num, "B", "b");
  const errors = await start(page, user);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator("#agreementEntry")).toContainText("Для блока");
  await page.click("#agreementEntry");
  await page.click('[data-topic="5"]');
  await page.click('[data-mode-choice="custom"]');
  const msg = "📚\n" + "расписание".repeat(49) + "до 22:00";
  expect(Array.from(msg)).toHaveLength(500);
  await page.fill("#agCustomText", msg+"!");
  await expect(page.locator("#agLength")).toContainText("501 / 500");
  await expect(page.locator('[data-action="save"]')).toBeDisabled();
  await page.fill("#agCustomText", msg);
  await expect(page.locator("#agLength")).toHaveText("500 / 500");
  await page.click('[data-action="save"]');
  await expect(page.locator(".agQuote p")).toHaveText(msg);
  await expectFits(page);
  await pressBack(page);
  await expect(page.locator('[data-topic="5"]')).toContainText("1 из 2");
  const other = await context.newPage();
  const peerErrors = await start(other, peer);
  await expect(other.locator("#agreementEntry")).toContainText("Ждут ответа");
  await other.click("#agreementEntry");
  await other.click('[data-topic="5"]');
  await other.click('[data-action="confirm"]');
  await expect(other.locator(".agQuote")).toContainText("Договорились");
  await other.close();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator('[data-topic="5"]')).toContainText(msg);
  await expectFits(page);
  await pressBack(page);
  await expect(page.locator("#agreementEntry")).not.toHaveClass(/awaitingResponse/);
  expect([...errors,...peerErrors]).toEqual([]);
});

test("profile handles a failed save, birthday changes, cancel and profile removal", async ({ page, request }, info) => {
  const user = { id: 8400 + projectOffset(info), first_name: "Александра-Елизавета", last_name: "Вишневская-Ковальчук", username: "aleksandra_wisniewska_kowalczyk" };
  await join(request, user, 213);
  const errors = await start(page, user);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.click('[data-page="profile"]');
  await page.click("#birthdayPanel summary");
  await page.fill("#birthdayDate", "31.04");
  await page.click("#birthdayForm .primary");
  await expect(page.locator("#birthdayStatus")).toContainText("Такой даты нет");
  const error = "Ошибка проверки " + "97821801514e4ce09f64e063ab498719".repeat(3);
  await page.route("**/api/birthday", route => route.fulfill({ status: 503, json: { error } }), { times: 1 });
  await page.fill("#birthdayDate", "29.02");
  await page.click("#birthdayForm .primary");
  await expect(page.locator("#birthdayStatus")).toHaveText(error);
  await expectFits(page);
  await page.click("#birthdayForm .primary");
  await expect(page.locator("#birthdayCurrent")).toHaveText("29.02");
  await expect(page.locator("#birthdaySummary")).toContainText("Флудилке");
  await page.reload();
  await page.click('[data-page="profile"]');
  await expect(page.locator("#birthdayCurrent")).toHaveText("29.02");
  await page.click("#birthdayPanel summary");
  await page.click("#birthdayDelete");
  await expect(page.locator("#birthdayCurrent")).toBeEmpty();
  await expect(page.locator("#birthdaySummary")).toHaveText("Поздравления выключены");
  await page.click("#edit");
  await page.fill("#num", "301");
  await pressBack(page);
  await expect(page.locator("#myRoom")).toHaveText("213");
  await page.click("#removeProfile");
  await pressBack(page);
  await expect(page.locator("#deletePrivacy")).toBeHidden();
  await page.click("#removeProfile");
  await page.click("#confirmRemoval");
  await expect(page.locator("#form")).toBeVisible();
  await expect(page.locator("#privacyConsent")).not.toBeChecked();
  await expect(page.locator("#pages")).toBeHidden();
  expect(errors).toEqual([]);
});

test("small screens keep the plan visible and long names inside the contact dialog", async ({ page, request }, info) => {
  const offset = projectOffset(info);
  const number = 304 + offset;
  const user = { id: 8500 + offset, first_name: "Жилец" };
  const peer = { id: 8510 + offset, first_name: "АлександраЕлизаветаВишневскаяКовальчук".repeat(3), username: "aleksandra_wisniewska_kowalczyk" };
  await join(request, user, number, "D");
  await join(request, peer, number, "D");
  const errors = await start(page, user);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.click('[data-page="explore"]');
  await page.waitForSelector("#roomList .roomCard");
  await expectFits(page);
  await page.click('[data-page="map"]');
  await page.click('[data-building="A"]');
  await page.click('[data-floor="3"]');
  for(const [width,height] of [[320,568],[375,667],[390,844],[844,390],[900,800]]){
    await page.setViewportSize({ width,height });
    await expectFits(page);
    const gap = await page.evaluate(() => document.querySelector("#pages").getBoundingClientRect().top -
      document.querySelector(".floorplan").getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(0);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  const shortcut = page.locator("#mapOwnRoom");
  await expect(shortcut).toBeInViewport({ ratio: 1 });
  expect(await shortcut.evaluate(el => el.getBoundingClientRect().bottom <=
    document.querySelector("#pages").getBoundingClientRect().top)).toBe(true);
  const legend = page.locator(".mapLegend");
  await expect(legend.locator(".mapKey")).toBeHidden();
  await legend.locator("summary").click();
  await expect(legend.getByText("Лестница")).toBeVisible();
  await legend.locator("summary").click();
  await page.click("#mapOwnRoom");
  await page.locator('#mapBlockSheet [data-resident="' + peer.id + '"]').click();
  await expect(page.locator("#mapDialogBody strong")).toHaveText(peer.first_name);
  await expect(page.locator("#mapDialog .mapSheetClose")).toBeInViewport();
  await expect(page.locator("#mapDialogBody a")).toHaveAttribute("href", "https://t.me/" + peer.username);
  await expectFits(page);
  await page.click("#mapDialog button");
  await expect(page.locator("#mapDialog")).toBeHidden();
  expect(errors).toEqual([]);
});

test("admin navigation, a long resident name, cancellation and removal in a disposable database", async ({ page, request }, info) => {
  const admin = { id: 9800, first_name: "Администратор" };
  const neighbor = { id: 9810 + projectOffset(info), first_name: "АлександраВишневскаяКовальчук".repeat(3) };
  await join(request, admin, 202, "B");
  await join(request, neighbor, 202, "B");
  const errors = await start(page, admin);
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(page.locator("#adminPanel")).toBeHidden();
  await page.click('[data-page="profile"]');
  await page.click("#adminPanel > summary");
  await expect(page.locator("#approvalSection")).toBeHidden();
  await page.click("#adminResidentsTab");
  await page.fill("#adminSearch", String(neighbor.id));
  await expect(page.locator(".adminResident")).toHaveCount(1);
  await expectFits(page);
  await page.click(".adminResident button");
  await expect(page.locator("#adminConfirmTarget")).toContainText(neighbor.first_name);
  await expect(page.locator("#adminConfirmTarget")).toContainText(String(neighbor.id));
  await expect(page.locator("#adminConfirmTarget")).toContainText("B · 202");
  await expectFits(page);
  await page.click('#adminConfirm [value="cancel"]');
  await expect(page.locator(".adminResident")).toHaveCount(1);
  await page.click(".adminResident button");
  await page.click("#adminConfirmAction");
  await expect(page.locator("#adminStatus")).toContainText("больше не в комнате");
  await expect(page.locator(".adminResident")).toHaveCount(0);
  await expectFits(page);
  await page.click("#adminConflictsTab");
  await expect(page.locator("#capacityConflicts")).toBeVisible();
  expect(errors).toEqual([]);
});

test("admin checks room capacity and address permissions before applying changes",async({page,request})=>{
  const admin={id:9800,first_name:"Администратор"};
  await join(request,admin,202,"B");
  const errors=await start(page,admin);
  const changes=[];
  const group={wing:"A",num:305,side:"a",reports:[{num:305,capacity:3},{num:405,capacity:2}],occupied:{305:1,405:2}};
  await page.route("**/api/admin-list",route=>route.fulfill({json:{people:[],conflicts:[group],approvals:true}}));
  await page.route(/\/api\/(approve-room|resolve-capacity)$/,route=>{
    changes.push(route.request().postDataJSON());
    return route.fulfill({json:{ok:true,conflicts:[]}});
  });
  await page.setViewportSize({width:320,height:568});
  await page.click('[data-page="profile"]');
  await page.click("#adminPanel > summary");
  await expect(page.locator("#adminConflictsTab")).toHaveAttribute("aria-pressed","true");
  await page.click(".adminCapacityActions button:first-child");
  await expect(page.locator("#adminConfirmTarget")).toContainText("305a, 405a");
  await page.evaluate(()=>window.telegramBack());
  await expect(page.locator("#adminConfirm")).toBeHidden();
  expect(changes).toEqual([]);
  await page.click(".adminCapacityActions button:nth-child(2)");
  await page.click("#adminConfirmAction");
  await expect(page.locator("#conflictList")).toContainText("разобраны");
  expect(changes[0]).toMatchObject({capacity:3,reports:group.reports});
  await page.click("#approvalSection summary");
  await page.fill("#approvalId","1234567890");
  await page.fill("#approvalAddress","А · 305а");
  await expectFits(page);
  await page.click('#approvalForm [value="revoke"]');
  await expect(page.locator("#adminConfirmTarget")).toContainText("1234567890 · A · 305a");
  await page.keyboard.press("Escape");
  await expect(page.locator("#adminConfirm")).toBeHidden();
  expect(changes).toHaveLength(1);
  await page.click('#approvalForm [value="allow"]');
  await page.click("#adminConfirmAction");
  await expect(page.locator("#approvalStatus")).toContainText("24 часа");
  expect(changes[1]).toMatchObject({id:1234567890,wing:"A",num:305,side:"a",revoke:false});
  await page.fill("#approvalId","1234567890");
  await page.fill("#approvalAddress","A 305a");
  await page.click('#approvalForm [value="revoke"]');
  await page.click("#adminConfirmAction");
  await expect(page.locator("#approvalStatus")).toContainText("отозвано");
  expect(changes[2]).toMatchObject({id:1234567890,wing:"A",num:305,side:"a",revoke:true});
  expect(errors).toEqual([]);
});

test("market keeps photos local, switches covers and waits for explicit publication", async ({page,request},testInfo)=>{
  const offset=projectOffset(testInfo);
  const user={id:11201+offset,first_name:"Аня",username:"username"};
  await join(request,user,303+offset,"B");
  const errors=await start(page,user);
  const sent=[];
  page.on("request",r=>{if(r.url().includes("/api/market"))sent.push(r.url());});
  await page.click("#openMarket");
  await page.setViewportSize({width:320,height:568});
  await page.click("#marketHelp summary");
  await expect(page.locator('#marketHelp a[href="/rules#market"]')).toBeVisible();
  await expectFits(page);
  await page.click("#marketHelp summary");
  await page.getByText("Отдам",{exact:true}).click();
  await expect(page.locator("#itemPrice")).toBeHidden();
  await page.getByText("Продам",{exact:true}).click();
  const files=Array.from({length:11},(_,i)=>({
    name:i+".svg",mimeType:"image/svg+xml",
    buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><rect width="100%" height="100%" fill="rgb('+i*24+',70,50)"/></svg>')
  }));
  await page.setInputFiles("#photos",files);
  await expect(page.locator("#pictureTray img")).toHaveCount(10);
  await expect(page.locator("#pictureTray .coverBadge")).toHaveCount(1);
  await expect(page.locator("#photoError")).toContainText("10 фото");
  const second=await page.locator("#pictureTray img").nth(1).getAttribute("src");
  await page.getByRole("button",{name:"Сделать фото 2 первым",exact:true}).click();
  await expect(page.locator("#pictureTray > div").first().locator("img")).toHaveAttribute("src",second);
  await page.fill("#itemTitle","Настольная лампа");
  await page.fill("#itemPrice","700");
  await page.fill("#itemDescription","Три режима яркости, есть USB. Пользовалась один семестр, всё работает.");
  await page.click("#handover summary");
  await page.check("#showWing");
  await page.fill("#itemWhen","сегодня после 18:00");
  await page.click("#listing .primary");
  await expect(page.locator("#album img")).toHaveCount(10);
  await expect(page.locator("#marketTopic")).toBeHidden();
  await expect(page.locator("#marketBack")).toHaveAccessibleName("Изменить объявление");
  await expect(page.locator("#album img").first()).toHaveAttribute("src",second);
  await expect(page.locator("#postHeading")).toHaveText("700 ₽ · Настольная лампа");
  await expect(page.locator("#postPlace")).toContainText("Корпус B");
  await expect(page.locator("#post")).not.toContainText(String(315+offset));
  await expect(page.locator("#publish")).toBeVisible();
  await page.evaluate(()=>window.telegramBack());
  await page.getByRole("button",{name:"Удалить фото 1",exact:true}).click();
  await expect(page.locator("#pictureTray img")).toHaveCount(9);
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});

test("global resident search and activity preferences",async({page,request},testInfo)=>{
  const offset=projectOffset(testInfo);
  const user={id:11301+offset,first_name:"Игорь"};
  await join(request,user,305+offset,"B");
  await join(request,{id:11311+offset,first_name:"Новый сосед"},305+offset,"B","b");
  await join(request,{id:11321+offset,first_name:"Артём",username:"art_person"+offset},312+offset,"D");
  const errors=await start(page,user);
  await page.click('[data-page="explore"]');
  await page.click("#toggleRoomSearch");
  await page.fill("#roomQuery","@ART_PERSON"+offset);
  await expect(page.locator("#foundPeople")).toContainText("D · "+(312+offset));
  await page.fill("#roomQuery","артем");
  await expect(page.locator("#foundPeople")).toContainText("Артём");
  await page.fill("#roomQuery",String(305+offset));
  await expect(page.locator("#roomList")).toContainText(String(305+offset));
  await page.click('[data-page="profile"]');
  await page.click("#activityPanel summary");
  await expect(page.locator("#activityCount")).toHaveText("1");
  await expect(page.locator("#events")).toContainText("появился сосед");
  await page.click("#events .noticeRead");
  await expect(page.locator("#events")).toBeEmpty();
  await page.uncheck("#neighborAlert");
  await expect(page.locator("#activityPanel")).not.toHaveAttribute("inert","");
  await page.reload();
  await page.click('[data-page="profile"]');
  await page.click("#activityPanel summary");
  await expect(page.locator("#neighborAlert")).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("prices preserve intent, whitespace and draft navigation at 320px",async({page,request},testInfo)=>{
  const offset=projectOffset(testInfo);
  const user={id:11501+offset,first_name:"Иван"};
  await join(request,user,311+offset,"B");
  const errors=await start(page,user);
  await page.setViewportSize({width:320,height:568});
  await page.click('#openMarket');
  const price=page.locator('#itemPrice'), upper=page.locator('#itemPriceMax'), mode=page.locator('#priceMode');
  const preview=async text=>{
    await page.click('#showListing');
    await expect(page.locator('#postHeading')).toHaveText(text+' · Лампа');
    await expect(page.locator('#publish')).toBeVisible();
    await expect(page.locator('#marketTitle')).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.click('#editListing');
  };
  await page.click('#showListing');
  await expect(page.locator('#itemTitle')).toBeFocused();
  await page.fill('#itemTitle','Лампа');
  await page.fill('#itemDescription','Первая строка\nВторая строка\n\nЕщё абзац');
  for(const amount of ['10 000 000 ₽','10000000','-120','0','15.99','1 2','9,40']){
    await price.fill(amount);
    await page.click('#showListing');
    await expect(price).toHaveValue(amount);
    await expect(price).toHaveAttribute('aria-invalid','true');
    await expect(page.locator('#priceError')).toBeVisible();
  }
  await price.fill('1 500 ₽');
  await preview('1 500 ₽');
  await expect(page.locator('#postDescription')).toHaveJSProperty('textContent','Первая строка\nВторая строка\n\nЕщё абзац');
  for(const [selection,heading] of [['from','От 1 500 ₽'],['to','До 1 500 ₽'],['bargain','1 500 ₽, торг']]){
    await mode.selectOption(selection);
    await preview(heading);
  }
  await mode.selectOption("range");
  await upper.fill('1000');
  await page.click('#showListing');
  await expect(upper).toBeFocused();
  await expect(page.locator('#priceError')).toContainText('больше');
  await upper.fill('2500');
  await preview('1 500–2 500 ₽');
  await price.fill('1600');
  await upper.fill('2700');
  await preview('1 600–2 700 ₽');
  await price.fill('1500');
  await upper.fill('2500');
  await mode.selectOption('to');
  await preview('До 2 500 ₽');
  await mode.selectOption('range');
  await preview('1 500–2 500 ₽');
  await mode.selectOption('negotiable');
  await expect(price).toBeHidden();
  await preview('По договорённости');
  await page.getByText('Отдам',{exact:true}).click();
  await expect(mode).toBeHidden();
  await preview('Бесплатно');
  await page.getByText('Куплю',{exact:true}).click();
  await expect(mode).toHaveValue('to');
  await price.fill('850');
  await preview('До 850 ₽');
  await page.click('#discardListing');
  await page.click('#discardDialog [value=cancel]');
  await expect(price).toHaveValue('850');
  await page.click('#discardListing');
  await page.click('#discardDialog [value=discard]');
  await expect(price).toHaveValue('');
  await expect(page.locator('#marketKinds input').first()).toBeChecked();
  await expect(mode).toHaveValue('exact');
  await expect(page.locator('#itemTitle')).toHaveValue('');
  expect(errors).toEqual([]);
});

test("photo recovery, one-photo layout, viewer and paste",async({page,request},testInfo)=>{
  const offset=projectOffset(testInfo);
  const user={id:11601+offset,first_name:"Кира"};
  await join(request,user,309+offset,"B");
  const errors=await start(page,user);
  await page.click('#openMarket');
  const picture={name:"sample.svg",mimeType:"image/svg+xml",
    buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100"><rect width="100%" height="100%" fill="green"/></svg>')};
  const broken={name:"broken.jpg",mimeType:"image/jpeg",buffer:Buffer.from("invalid")};
  await page.setInputFiles('#photos',[picture]);
  await expect(page.locator('#pictureTray img')).toHaveCount(1);
  await page.fill('#itemTitle','Лампа');
  await page.locator('#itemPrice').evaluate(input=>{
    const event=new Event('paste',{cancelable:true});
    Object.defineProperty(event,'clipboardData',{value:{getData:()=> 'от 1 200 до 2 500 ₽'}});
    input.dispatchEvent(event);
  });
  await expect(page.locator('#priceMode')).toHaveValue('range');
  await page.click('#handover summary');
  await page.fill('#itemWhen','после 17:00');
  await page.click('#handover summary');
  await expect(page.locator('#handoverSummary')).toContainText('после 17:00');
  await page.click('#showListing');
  await expect(page.locator('#postPlace')).toHaveText('🕒 после 17:00');
  await expect(page.locator('#postHeading')).toHaveText('1 200–2 500 ₽ · Лампа');
  expect(await page.locator('#album').evaluate(el=>el.clientWidth-el.querySelector('img').clientWidth)).toBeLessThan(2);
  await page.click('#album button');
  await expect(page.locator('#fullPhoto')).toBeVisible();
  await page.evaluate(()=>window.telegramBack());
  await expect(page.locator('#photoViewer')).toBeHidden();
  await page.click('#editListing');
  await page.setInputFiles('#photos',[broken,...Array(9).fill(picture)]);
  await expect(page.locator('#pictureTray img')).toHaveCount(10);
  await expect(page.locator('#photoError')).toContainText('Не удалось');
  await page.getByRole('button',{name:'Удалить фото 2',exact:true}).click();
  await expect(page.locator('#pictureTray img')).toHaveCount(9);
  await page.click('#photoUndo button');
  await expect(page.locator('#pictureTray img')).toHaveCount(10);
  await page.click('#showListing');
  await page.locator('#album button').first().click();
  await page.click('#prevPhoto');
  await expect(page.locator('#photoNumber')).toHaveText('10 из 10');
  await page.click('#closePhoto');
  expect(errors).toEqual([]);
});

test("agreement notices open the correct section, keep the other unread and show the final result",async({page,request},info)=>{
  const offset=projectOffset(info), num=401+offset;
  const me={id:12810+offset,first_name:"Ира"}, peer={id:12820+offset,first_name:"Илья"};
  await join(request,me,num,"C");
  await join(request,peer,num,"C");
  const send=async(user,scope,topic,fields)=>{
    const res=await request.post("/api/agreements",{
      headers:{Authorization:"tma "+signedInitData(user)},
      data:{address:["C",num,"a"],format:2,scope,topic,...fields}
    });
    await expect(res).toBeOK();
    return (await res.json()).items[topic];
  };
  for(let i=0;i<4;i++){
    const row=await send(peer,"room",i,{action:"propose",text:"Вариант "+i});
    if(i<3)await send(me,"room",i,{action:"confirm",revision:row.revision});
  }
  await send(peer,"block",6,{action:"propose",choices:[0,1]});
  await page.setViewportSize({width:320,height:568});
  const errors=await start(page,me);
  await page.click('[data-page="profile"]');
  await page.click("#activityPanel summary");
  await expect(page.locator("#activityCount")).toHaveText("3");
  await expect(page.locator("#alertSummary")).toHaveText("Только в приложении");
  await page.check("#telegramAlert");
  await expect(page.locator("#activityPanel")).not.toHaveAttribute("inert","");
  await expect(page.locator("#alertSummary")).toHaveText("В приложении и Telegram");
  await page.uncheck("#telegramAlert");
  await expect(page.locator("#activityPanel")).not.toHaveAttribute("inert","");
  await expect(page.locator("#alertSummary")).toHaveText("Только в приложении");
  await page.locator("#events button").filter({hasText:"Обсудить в блоке"}).click();
  await expect(page.locator(".agRow")).toHaveCount(3);
  await expect(page.locator("#agreements")).not.toContainText("Тишина");
  await expectFits(page);
  await expect(page.locator("#activityCount")).toHaveText("2");
  await page.goto("/?open=room");
  await expect(page.locator(".agRow")).toHaveCount(4);
  await expect(page.locator("#agreements")).not.toContainText("Продукты");
  await page.click('[data-topic="3"]');
  await page.click('[data-action="confirm"]');
  await page.getByText("Посмотреть итог").click();
  await expect(page.locator(".agHero.agReady")).toContainText("4 из 4");
  await expect(page.locator("#agreements")).toContainText("Обсуждено");
  await expectFits(page);
  await pressBack(page);
  await expect(page.locator("#agreementEntry")).toHaveClass(/agReady/);
  await page.click('[data-page="profile"]');
  await page.click("#activityPanel summary");
  await expect(page.locator("#telegramAlert")).not.toBeChecked();
  expect(errors).toEqual([]);
});

test("bathroom habits are optional, shared by both rooms and independent of the rules", async ({ page, context, request }, info) => {
  const offset=projectOffset(info), num=415+offset;
  const me={id:15300+offset,first_name:"Ира"}, peer={id:15310+offset,first_name:"Саша"};
  await join(request,me,num,"C");
  await join(request,peer,num,"C","b");
  await page.setViewportSize({width:320,height:640});
  const errors=await start(page,me);
  await page.click("#bathEntry");
  await expect(page.locator("#bathMorning")).toContainText("Пока никто");
  await page.click('[data-routine="morning"]');
  await expect(page.locator("#bathMorning")).toHaveText("Ты");
  await page.click('[data-routine="evening"]');
  await expect(page.locator("#bathEvening")).toHaveText("Ты");
  await expect(page.locator("#bathMorning")).toHaveText("Ты");
  await expectFits(page);
  const other=await context.newPage();
  const otherErrors=await start(other,peer);
  await other.click("#bathEntry");
  await expect(other.locator("#bathMorning")).toHaveText("Ира");
  await expect(other.locator("#bathEvening")).toHaveText("Ира");
  await other.click('[data-routine="evening"]');
  await expect(other.locator("#bathEvening")).toHaveText("Ты, Ира");
  await other.click("#bathRule");
  await expect(other.locator('[data-preview]')).toContainText("пишем в чат блока");
  await other.click('[data-q="1"][data-k="1"]');
  await other.click('[data-action="save"]');
  await expect(other.locator(".agQuote")).toContainText("до 15 минут");
  await other.close();
  await page.bringToFront();
  await page.click('[data-routine="evening"]');
  await expect(page.locator("#bathEvening")).toHaveText("Саша");
  await page.click("#bathRule");
  await page.click('[data-action="confirm"]');
  await expect(page.locator(".agQuote")).toContainText("Договорились");
  await pressBack(page);
  await expect(page.locator("#bathRule")).toContainText("до 15 минут");
  await expect(page.locator("#bathMorning")).toHaveText("Ты");
  await page.click('[data-routine="morning"]');
  await expect(page.locator("#bathMorning")).toContainText("Пока никто");
  await expect(page.locator("#bathRule")).toContainText("Договорились");
  await pressBack(page);
  await expect(page.locator("#directory")).toBeVisible();
  expect([...errors,...otherErrors]).toEqual([]);
});

test("Moscow sky changes with time even after a manual theme switch",async({page})=>{
  const errors=await start(page);
  async function time(date){
    await page.clock.setFixedTime(new Date(date+"+03:00"));
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  }
  await time("2026-12-14T12:30:00");
  const hero=page.locator(".hero"),sun=page.locator(".sun"),moon=page.locator(".moon");
  await expect(hero).toHaveAttribute("data-sky","day");
  await expect(sun).toBeVisible();
  const noon=Number(await sun.getAttribute("cy"));
  const shades=new Set();
  let x=0;
  for(const hm of ["09:05","09:45","10:30","11:30","12:30","13:30","14:30","15:15"]){
    await time("2026-12-14T"+hm+":00");
    const position=Number(await sun.getAttribute("cx"));
    expect(position).toBeGreaterThan(x);
    x=position;
    if(hm==="09:05")expect(Number(await sun.getAttribute("cy"))).toBeGreaterThan(100);
    shades.add(await hero.evaluate(el=>el.style.backgroundImage));
  }
  expect(shades.size).toBe(8);
  const seam=await hero.evaluate(el=>{
    const wing=el.querySelector('.diskWing').getBoundingClientRect();
    const main=el.querySelector('.diskHouse').getBoundingClientRect();
    return wing.left<main.left && wing.right>main.left;
  });
  expect(seam).toBe(true);
  await time("2026-12-14T15:40:00");
  await expect(hero).toHaveAttribute("data-sky","sunset");
  expect(Number(await sun.getAttribute("cy"))).toBeGreaterThan(noon);
  await time("2026-12-24T04:28:00");
  await expect(moon).toBeVisible();
  const full=await moon.locator("path").getAttribute("d");
  const position=await moon.getAttribute("transform");
  await page.click('[data-mode="light"]');
  await expect(hero).toHaveAttribute("data-light","night");
  await time("2026-12-14T23:00:00");
  expect(await moon.getAttribute("transform")).not.toBe(position);
  expect(await moon.locator("path").getAttribute("d")).not.toBe(full);
  await time("2026-06-21T19:00:00");
  await expect(sun).toBeVisible();
  await page.click('[data-mode="dark"]');
  await expect(page.locator("html")).toHaveAttribute("data-theme","dark");
  expect(errors).toEqual([]);
});

test("a new block neighbor is loaded before acknowledgement and failed loads can retry",async({page,request},info)=>{
  const offset=projectOffset(info), me={id:18100+offset,first_name:"Иван"}, num=208+offset;
  await join(request,me,num,"C");
  const errors=await start(page,me);
  await page.click('[data-page="profile"]');
  await join(request,{id:18110+offset,first_name:"Вика"},num,"C","b");
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await page.click("#activityPanel summary");
  await expect(page.locator("#activityCount")).toHaveText("1");
  await page.route("**/api/state",r=>r.fulfill({status:503,json:{error:"Повтори позднее"}}),{times:1});
  await page.click("#events .notice button:first-child");
  await expect(page.locator("#activityCount")).toHaveText("1");
  await page.click("#activityError button");
  await expect(page.locator("#list")).toContainText("Вика");
  await expect(page.locator("#activityCount")).toBeEmpty();
  expect(errors).toEqual([]);
});

test("small phone shows the first neighbor and keeps the private birthday choices",async({page,request},info)=>{
  const offset=projectOffset(info), me={id:18200+offset,first_name:"Юля",username:"test_julia"}, num=214+offset;
  await join(request,me,num,"C");
  await join(request,{id:18210+offset,first_name:"Коля"},num,"C");
  await page.setViewportSize({width:320,height:568});
  const errors=await start(page,me);
  await page.locator("#list .person").first().waitFor();
  expect(await page.evaluate(()=>document.querySelector("#list .person").getBoundingClientRect().bottom<=document.querySelector("#pages").getBoundingClientRect().top)).toBe(true);
  await page.click("#openMarket");
  await expect(page.locator("#draftNote")).toBeHidden();
  await page.click("#marketBack");
  await page.click('[data-page="profile"]');
  await page.click("#birthdayPanel summary");
  await page.fill("#birthdayDate","2812");
  await expect(page.locator("#birthdayDate")).toHaveValue("28.12");
  await expect(page.locator("#birthdayRoom")).not.toBeChecked();
  await page.check("#birthdayTag");
  await page.click("#birthdayForm .primary");
  await expect(page.locator("#birthdayCurrent")).toHaveText("28.12");
  await page.reload();
  await page.click('[data-page="profile"]');
  await page.click("#birthdayPanel summary");
  await expect(page.locator("#birthdayPreview")).toContainText("@test_julia");
  await expect(page.locator("#birthdayRoom")).not.toBeChecked();
  await expect(page.locator("#birthdayPhoto")).not.toBeChecked();
  await page.click("#birthdayAll");
  await expect(page.locator("#birthdayPreview")).toContainText("Юля @test_julia — C · "+num+"a");
  await expect(page.locator("#birthdayPhoto")).toBeChecked();
  await page.click("#birthdayForm .primary");
  await expect(page.locator("#birthdayStatus")).toHaveText("Сохранено.");
  await page.goto("/?open=birthday");
  await expect(page.locator("#birthdaySummary")).toContainText("с аватаркой");
  await expect(page.locator("#birthdayPhoto")).toBeVisible();
  await expect(page.locator("#birthdayRoom")).toBeChecked();
  await expect(page.locator("#birthdayPhoto")).toBeChecked();
  await expect(page.locator("#birthdayTag")).toBeChecked();
  await page.click("#birthdayAll");
  await expect(page.locator("#birthdayPreview")).toHaveText("Юля На шарике будет первая буква имени.");
  await expectFits(page);
  expect(errors).toEqual([]);
});

test("a known address needs confirmation and a copied address selects the building",async({page,request},info)=>{
  const offset=projectOffset(info), me={id:18300+offset,first_name:"Варя"}, num=410+offset;
  await join(request,{id:18310+offset,first_name:"Лев"},num,"D");
  const errors=await start(page,me);
  await expect(page.locator("#wings input:checked")).toHaveCount(0);
  await page.fill("#num","D · "+num+"a");
  await page.check("#privacyConsent");
  await page.click("#submit");
  await expect(page.locator("#confirmAddress")).toContainText("D · "+num+"a");
  await expect(page.locator("#capacity")).toBeHidden();
  await page.click("#submit");
  await expect(page.locator("#joined")).toBeVisible();
  await page.click('[data-page="explore"]');
  await page.click("#toggleRoomSearch");
  await page.fill("#roomQuery","A · 305а");
  await expect(page.locator("#roomList")).toContainText("305a");
  await expect(page.locator("#browseWing button").first()).toHaveAttribute("aria-pressed","true");
  expect(errors).toEqual([]);
});

test("campus weather follows local daylight, expires offline and works with Telegram Back", async ({page})=>{
  const winter=Date.parse("2026-12-14T16:30:00+03:00");
  await page.clock.setFixedTime(new Date(winter));
  await page.setViewportSize({width:320,height:568});
  let code=71, now=winter;
  const errors=await start(page,{id:18900,first_name:"Лена"});
  await page.route("**/weather",route=>code===null?route.abort():route.fulfill({
    json:{time:now/1000,temperature:code===71?-3.8:18,code,clouds:code===0?0:96}
  }));
  await page.reload();
  const hero=page.locator(".hero"), button=page.locator("#weatherButton");
  await expect(hero).toHaveAttribute("data-weather","snow");
  await expect(hero).toHaveAttribute("data-light","night");
  await expect(button).toHaveText("−4°");
  await expect(page.locator(".snowRoof")).toBeVisible();
  await expect(page.locator(".skyPrecip svg").first()).toHaveCSS("animation-name","none");
  await button.click();
  await expect(page.locator("#weatherSummary")).toHaveText("−4°C · Снег");
  await expect(page.locator("#sunriseTime")).toHaveText("08:53");
  await expect(page.locator("#sunsetTime")).toHaveText("15:56");
  await pressBack(page);
  await expect(page.locator("#weatherDetails")).toBeHidden();
  async function change(t,next){
    now=t;code=next;
    await page.clock.setFixedTime(new Date(now));
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  }
  await change(winter+46*60000,null);
  await expect(button).toBeHidden();
  await expect(page.locator(".skyPrecip svg")).toHaveCount(0);
  await expect(page.locator(".moon")).toBeVisible();
  const june=Date.parse("2027-06-21T19:00:00+03:00");
  await change(june,63);
  await expect(hero).toHaveAttribute("data-light","day");
  await expect(hero).toHaveAttribute("data-weather","rain");
  await expect(page.locator(".snowRoof")).toBeHidden();
  await button.click();
  await expect(page.locator("#sunriseTime")).toHaveText("03:44");
  await expect(page.locator("#sunsetTime")).toHaveText("21:19");
  await page.locator("#weatherDetails button").click();
  for(const [next,kind] of [[45,"fog"],[95,"storm"],[3,"overcast"],[0,"clear"]]){
    await change(now+16*60000,next);
    await expect(hero).toHaveAttribute("data-weather",kind);
  }
  await expect(page.locator(".sun")).toBeVisible();
  await expectFits(page);
  expect(errors).toEqual([]);
});
