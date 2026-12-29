import * as T from "three";
import { Sound } from "./audio/sound";
import { BikeModel } from "./bike/model";
import { skylit } from "./bike/shapes";
import { chosen, Garage } from "./hud/garage";
import { Orbit } from "./game/orbit";
import { MODES } from "./bike/modes";
import { Bike, STEP } from "./bike/physics";
import { clamp, openPack } from "./data";
import { inside } from "./files";
import { Cameras, DRONE, type Fixed } from "./game/cameras";
import { failed, Loading } from "./game/loading";
import { loadPack } from "./game/pack";
import { Quality } from "./game/quality";
import { Hud } from "./hud/hud";
import { Atlas } from "./nav/atlas";
import { Auto } from "./nav/auto";
import { Nav } from "./nav/nav";
import { Traffic } from "./nav/traffic";
import { Input } from "./input/keys";
import { handheld, touching } from "./input/touch";
import { Card } from "./ride/card";
import { Stats } from "./ride/stats";
import { Ground, TILE } from "./world/ground";
import { Bazaar } from "./world/bazaar";
import { Cliffs } from "./world/cliffs";
import { BITES } from "./world/stall";
import { Stops, type Stop } from "./world/stops";
import { Road } from "./world/road";
import { Route } from "./world/route";
import { Scenery } from "./world/scenery";
import { Streets } from "./world/streets";
import { Town } from "./world/town";
import { Views, type View } from "./world/views";
import { snow } from "./world/snow";
import { Tunnels } from "./world/tunnel";
import { HAZE, SUN, sky } from "./world/sky";
import { noiseTexture } from "./world/textures";

const LAMPLIGHT = new T.Color(0xe6e0d0), BRIGHT = 120;            // metres into a tunnel over which daylight fades
const $ = (id: string) => document.getElementById(id)!;

async function start() {
  const loading = new Loading(await openPack(new URLSearchParams(location.search).get("route")), inside);
  const { region, route: file, signs, features, credits, bazaar, fun, lanes, town, ground: area, views: seen } = await loadPack();
  $("credits").textContent = credits; $("intro").textContent = region.intro;

  const renderer = new T.WebGLRenderer({ canvas: $("view") as HTMLCanvasElement, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(62, 1, 0.2, 45000), world = new T.Group();
  scene.fog = new T.FogExp2(HAZE.clone(), 0.000042);
  scene.add(world);
  const noise = noiseTexture(), dome = sky(noise);
  const skylight = new T.HemisphereLight(0xc6d4ea, 0x8f8766, 1.5);
  scene.add(dome, skylight);
  const sun = new T.DirectionalLight(0xfff0d8, 3.7);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(handheld ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 600 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06;
  scene.add(sun, sun.target);

  const route = new Route(file), ground = new Ground(noise);
  await ground.load(); await loading.build();
  const boards = [...signs, ...fun.signs], road = new Road(route, boards.filter((s) => s.street === undefined), noise), streets = new Streets(route, region, lanes, town, fun, boards, noise, [...bazaar.shops, ...bazaar.vehicles].map((o) => [o.e, o.n])), stops = new Stops(streets.ways, fun), scenery = new Scenery(ground, streets, features), cliffs = new Cliffs(ground, streets);
  snow.lay(region, streets.ways, noise, ground.origin);
  const views = new Views(streets.ways, seen);
  const tunnels = new Tunnels(streets.ways, noise);
  ground.open(tunnels.mouths);
  const houses = new Town(town, lanes, streets, ground, noise), stalls = [new Bazaar(bazaar), new Bazaar(town)];
  world.add(ground.group, road.group, scenery.group, cliffs.group, ...stalls.map((b) => b.group), streets.group, houses.group, stops.group, tunnels.group);
  const outdoors = [ground.group, scenery.group, cliffs.group, houses.group, dome, ...stalls.map((b) => b.group)];
  const nav = new Nav(streets), traffic = new Traffic(streets, nav), auto = new Auto(nav, traffic, streets);
  world.add(traffic.group);
  const bike = new Bike(streets, chosen()), shine = skylit(renderer), hud = new Hud(route, streets, nav), sound = new Sound(), stats = new Stats(route, region.town, signs);
  let model = new BikeModel(bike.id, shine);
  scene.add(model.root);

  const cameras = new Cameras(camera, bike, { height: (e, n) => (tunnels.over(bike.way, bike.s, 14) ? undefined : ground.height(e, n)) }, new Orbit(renderer.domElement, () => riding && !paused && meal < 0));
  let sight: View | undefined;                                  // the view auto ride is looking at
  let paused = false, riding = false, ready = false, fixed: Fixed | null = null;
  /** Distance along the main road, or of the point on it closest to the street the bike is on. */
  let mark = 0;
  const onMain = () => bike.way === route;
  /** Above 0 when the bike points the way its road is measured. */
  const facing = () => { const q = bike.way.at(bike.s); return Math.sin(bike.heading) * q.te + Math.cos(bike.heading) * q.tn; };
  let table: Stop | undefined, meal = -1, news = "", newsFor = 0, finished = false, throttle = 0;          // meal: bites taken, or -1 when not eating
  const tell = (text: string, seconds = 4) => { news = text; newsFor = seconds; };
  const card = new Card(route, stats, region.card, () => { last = performance.now(); });
  const atlas = new Atlas(route, streets, nav, bike, town, bazaar, features, lanes, area, stops.all, fun.signs, views.all, (go_, at) => {
    last = performance.now();
    if (go_ === "start") { begin(at.name, at.s, at.way); return; }
    if (go_ && !riding) go.click();
    if (go_ === "auto") cruise(true);
  });
  hud.mark(atlas.pois, (s) => atlas.legend.shows(s));
  /** Auto ride needs somewhere to go: without a destination it carries on along this road, or from a street along the main one. */
  const cruise = (on: boolean) => {
    if (on && !nav.goal) {
      const way = bike.way.long ? bike.way : route, down = bike.way.long && facing() < 0, places = way.file.places;
      nav.start(places[down ? 0 : places.length - 1].name, nav.node(way, down ? 0 : way.length), bike);
    }
    if (on) auto.start(); else auto.on = false;
    $("auto").setAttribute("aria-checked", String(on));
    tell(on ? "Auto ride on. Press any riding key to take over." : "You have the bike.", 3);
  };
  const setMode = (key: keyof typeof MODES) => { bike.mode = MODES[key]; localStorage.setItem("roarroam.mode", key); $("pace").dataset.mode = key; $("pace").setAttribute("aria-label", `${bike.mode.name}. Press to change`); };
  const paces = Object.keys(MODES) as (keyof typeof MODES)[];
  const otherMode = () => { setMode(paces[(paces.findIndex((k) => MODES[k] === bike.mode) + 1) % paces.length]); tell(bike.mode.name, 1.5); };
  setMode(paces.find((k) => k === localStorage.getItem("roarroam.mode")) ?? "fast");
  const showCard = () => { sound.horn(false); if (stats.distance < 50) { tell("Ride a little first, then ask for your grade."); return; } renderer.render(scene, camera); card.show(renderer.domElement); };
  const eat = () => {
    if (meal < 0) {
      table = stops.here(bike.way, bike.s);
      if (!table?.stall || bike.speed > 0.6) return;
      if (auto.on) cruise(false);
      meal = 0; table.stall.serve(0); cameras.cut(); tell(table.dish.serve, 60);
      return;
    }
    meal++; table!.stall!.serve(meal); sound.bite();
    if (meal < BITES) { tell(table!.dish.bites[meal - 1], 60); return; }
    stats.plates++; meal = -1; cameras.cut(); sound.bite(true);
    tell(table!.dish.done, 5);
  };
  const foodTip = () => {
    if (meal >= 0) return "";
    const here = stops.here(bike.way, bike.s);
    if (here) return bike.speed > 0.6 ? `Brake for ${here.dish.name} at ${here.name}` : `Press F for hot ${here.dish.name} at ${here.name}`;
    const next = stops.ahead(bike.way, bike.s, facing() < 0 ? -1 : 1);
    return next ? `${next.stop.name}: ${next.stop.dish.name}, on the ${next.left ? "left" : "right"} in ${Math.round(next.far / 10) * 10} m` : "";
  };

  const jump = (s: number, way = route, back = false) => { bike.place(s, way, back); mark = onMain() ? bike.s : route.nearest(bike.e, bike.n); stats.reset(bike); finished = false; meal = -1; ready = false; cameras.cut(); nav.stop(); auto.on = false; $("auto").setAttribute("aria-checked", "false"); traffic.reset(); };
  const go = $("go") as HTMLButtonElement;
  /** Put the bike down at a place chosen on the map. */
  const begin = (name: string, s_: number, way: Route, back = false) => { jump(s_, way, back); $("from").textContent = `Starting from ${name}`; };
  const view = (mode: number) => {
    const glide = [cameras.mode, mode].every((m) => m === 0 || m === DRONE);
    cameras.set(mode, glide); $("camera").textContent = cameras.name; $("drone").setAttribute("aria-checked", String(cameras.mode === DRONE));
  };
  const drone = () => view(cameras.mode === DRONE ? 0 : DRONE);
  $("drone").onclick = () => { $("drone").blur(); drone(); };
  const input = new Input((k) => {
    if (k === "KeyC") view(cameras.mode + 1);
    if (k === "KeyB" && riding) drone();
    if (k === "KeyN") { sound.horn(false); atlas.show(); }
    if (k === "KeyZ") hud.zoom();
    if (k === "KeyT" && riding && !paused && meal < 0) cruise(!auto.on);
    if (auto.on && !paused && /^(KeyW|KeyA|KeyS|KeyD|Space|Arrow)/.test(k)) cruise(false);
    if (k === "KeyV" && riding && !paused) otherMode();
    if (k === "KeyR" && meal < 0) { bike.place(bike.s, bike.way, facing() < 0); stats.moved(bike); }
    if (k === "KeyU" && riding && !paused && meal < 0) { if (auto.on) cruise(false); bike.turnBack(); }
    if (k === "KeyM") tell(sound.toggle() ? "Sound off" : "Sound on", 1.5);
    if (k === "KeyG" && riding) showCard();
    if (k === "KeyF" && riding && !paused) eat();
    if (k === "KeyH" && riding && !paused) { sound.horn(true); stats.honks++; traffic.asked = 5; }
    if (k === "KeyP" && riding) { paused = !paused; $("paused").hidden = !paused; }
    if (k === "Escape") { riding = false; $("menu").hidden = false; $("hud").hidden = true; $("menu-card").hidden = stats.distance < 50; }
  }, (k) => { if (k === "KeyH") sound.horn(false); });
  $("auto").onclick = () => { $("auto").blur(); if (!paused && meal < 0) cruise(!auto.on); };
  $("pace").onclick = () => { $("pace").blur(); otherMode(); };
  const winter = (on: boolean) => { snow.show(on); scenery.resow(); $("snow").setAttribute("aria-checked", String(on)); localStorage.setItem("roarroam.snow", on ? "1" : "0"); };
  $("snow").hidden = !region.snow; $("snow").onclick = () => winter(!snow.on);
  winter(!!region.snow && localStorage.getItem("roarroam.snow") !== "0");
  $("gps").onclick = () => { if (touching()) atlas.show(); };
  $("menu-card").onclick = showCard; $("menu-map").onclick = () => atlas.show();
  /** Phones: hide the browser's bars where allowed, and keep the screen lit while nobody touches it. */
  const settle = () => { if (!touching()) return; if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); stayLit(); };
  const stayLit = () => { if (riding && touching() && !document.hidden) navigator.wakeLock?.request("screen").catch(() => {}); };
  document.addEventListener("visibilitychange", stayLit);
  go.onclick = () => { void sound.start(); riding = true; paused = false; $("paused").hidden = true; $("menu").hidden = true; $("hud").hidden = false; go.blur(); settle(); };
  const garage = new Garage(model, cameras.orbit, (id) => { model.dispose(); bike.ride(id); model = new BikeModel(id, shine); scene.add(model.root); return model; }, () => cameras.cut());
  const first = town.spots.find((p) => p.name === region.start) ?? town.spots[0];
  begin(`${first.name}, ${region.town}`, first.at_m, streets.ways[first.street + 1], first.back);

  const quality = new Quality(() => { sun.castShadow = quality.shadows; size(); });
  const size = () => {
    renderer.setPixelRatio(quality.pixels); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  };
  addEventListener("resize", size); size();

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (riding && !paused && !atlas.open && !card.open) quality.pace(dt);
    quality.count(now, (fps) => { $("fps").textContent = `${fps} fps`; });
    const home = { e: Math.round((fixed?.e ?? bike.e) / TILE) * TILE, n: Math.round((fixed?.n ?? bike.n) / TILE) * TILE };
    if (home.e !== cameras.origin.e || home.n !== cameras.origin.n) { cameras.origin = home; world.position.set(-home.e, 0, home.n); ground.origin.value.set(home.e, 0, -home.n); }
    const depth = fixed ? 0 : tunnels.depth(bike.way, bike.s), buried = Tunnels.hides(depth);
    for (const o of outdoors) o.visible = !buried;
    sun.intensity = buried ? 0 : 3.7; model.shade(buried ? 0.25 : 1); { const t = clamp(depth / BRIGHT, 0, 1); skylight.intensity = 1.5 + 0.5 * t; skylight.color.setHex(0xc6d4ea).lerp(LAMPLIGHT, t); }
    tunnels.update(fixed?.e ?? bike.e, fixed?.n ?? bike.n, depth > 0);
    const close = ground.update(bike.e, bike.n);
    if (close && !ready) { ready = true; loading.end(); }
    go.disabled = !ready; go.textContent = ready ? "Ride" : "Loading the valley";
    mark = onMain() ? bike.s : route.nearest(bike.e, bike.n);
    road.update(mark); streets.update(bike.e, bike.n); houses.update(now / 1000, fixed?.e ?? bike.e, fixed?.n ?? bike.n);
    for (const b of stalls) b.update(fixed?.e ?? bike.e, fixed?.n ?? bike.n);
    const going = riding && !paused && ready && !card.open && !atlas.open;
    if (going) {
      nav.update(bike);
      const c = auto.on && meal < 0 ? auto.controls(bike, dt) : input.read();
      if (meal >= 0) { if (c.throttle > 0.3) { meal = -1; cameras.cut(); newsFor = 0; } else c.steer = c.throttle = 0; }
      throttle = c.throttle;
      for (let i = 0, n = Math.ceil(dt / STEP - 0.01); i < n; i++) bike.step(c, dt / n);      // whole steps in every frame, so nothing judders
      if (traffic.update(bike, dt) && !auto.on) tell("Mind the traffic. Press R to get back to your lane.", 3);
      if (nav.goal && nav.left < (auto.on ? 9 : 14) && bike.speed < (auto.on ? 0.8 : 99)) { const at = nav.goal.name; nav.stop(); if (auto.on) cruise(false); tell(`You have arrived: ${at}`, 6); }
      const v = auto.on && !bike.turning ? views.here(bike.way, bike.s, facing(), bike.speed) : undefined;
      if (v && v !== sight && newsFor <= 0) tell(v.name, 4);
      sight = v;
      stats.update(bike, dt); hud.update(bike, mark);
      newsFor -= dt;
      hud.tip(newsFor > 0 ? news : foodTip());
      $("eat").hidden = meal < 0 && !(bike.speed <= 0.6 && stops.here(bike.way, bike.s)?.stall);
      if (!finished && bike.way.long && bike.s > bike.way.length - 30) { finished = true; tell(`${bike.way.file.places[bike.way.file.places.length - 1].name}, ${Math.round(bike.h).toLocaleString("en-IN")} m. ${region.finish}`, 12); }
    }
    cameras.orbit.update(dt, bike.speed > 1);
    cameras.update(paused ? 0 : dt, riding, fixed, meal >= 0 && table?.stall ? { eye: table.stall.eye, at: table.stall.plate } : null, sight?.target, !!tunnels.over(bike.way, bike.s, 60));
    model.root.visible = !fixed && meal < 0; model.rider.visible = garage.open || cameras.mode !== 1 || cameras.orbit.blend > 0.4; model.park(garage.open && garage.bare);
    cameras.local(model.root.position, bike); model.pose(bike, paused ? 0 : dt);
    stops.update(fixed?.e ?? bike.e, fixed?.n ?? bike.n, now / 1000, dt);
    const away = cameras.mode === 2 ? camera.position.distanceTo(model.root.position) : 0;
    sound.update({ rpm: bike.rpm, throttle, speed: meal >= 0 ? 0 : bike.speed, gravel: Math.abs(bike.side) > bike.way.half(bike.s) - 0.1 ? 1 : 0, on: going ? (meal >= 0 ? 0.12 : 1) : 0, near: 1 / (1 + away / 7), room: tunnels.over(bike.way, bike.s) ? 1 : 0, fires: bike.spec.fires, cc: bike.spec.facts.cc },
      away ? clamp(model.root.position.clone().project(camera).x, -1, 1) * 0.7 : 0);
    cliffs.update(fixed?.e ?? bike.e, fixed?.n ?? bike.n);
    scenery.update(fixed?.e ?? bike.e, fixed?.n ?? bike.n, camera.position);
    dome.position.copy(camera.position);
    (dome.material as T.ShaderMaterial).uniforms.uTime.value = now / 1000;
    const snap = 0.5, cx = Math.round(camera.position.x / snap) * snap, cz = Math.round(camera.position.z / snap) * snap;
    sun.target.position.set(cx, camera.position.y, cz); sun.position.copy(sun.target.position).addScaledVector(SUN, 300);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(frame);

  if (import.meta.env.DEV) {
    // Hooks for checking the world against photos and for test rides.
    Object.assign(window, { rr: { views, nav, traffic, auto, atlas, hud, cruise, quality, streets, stats, sound, card, stops, tunnels, eat, showCard, cliffs, scene, bike, route, ground, renderer, camera, jump, frame, fix: (v: typeof fixed) => { fixed = v; }, isReady: () => ready, setMode: (m: number) => cameras.set(m) } });
  }
}

start().catch((error) => {
  console.error(error);
  failed();
});
