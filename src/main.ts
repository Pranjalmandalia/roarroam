import { Vector3 } from "three";
import { Sound } from "./audio/sound";
import { Dust } from "./bike/dust";
import { BikeModel } from "./bike/model";
import { skylit } from "./bike/shapes";
import { chosen, Garage } from "./hud/garage";
import { Orbit } from "./game/orbit";
import { MODES } from "./bike/modes";
import { Bike, STEP } from "./bike/physics";
import { Signals } from "./bike/signals";
import { clamp, common, type Index, type WorldFile } from "./data";
import { inside } from "./files";
import { Cameras, DRONE, type Fixed } from "./game/cameras";
import { failed, Loading } from "./game/loading";
import { Lands } from "./game/lands";
import { Stage } from "./game/stage";
import type { BikeId } from "./bike/specs";
import { Hud } from "./hud/hud";
import { Panel } from "./hud/panel";
import { Atlas } from "./nav/atlas";
import { Auto } from "./nav/auto";
import { Traffic } from "./nav/traffic";
import { Journey } from "./nav/journey";
import { Input } from "./input/keys";
import { touching } from "./input/touch";
import { Card } from "./ride/card";
import { Meal } from "./ride/meal";
import { Stats } from "./ride/stats";
import { TILE } from "./world/ground";
import type { Route } from "./world/route";
import { air, HOURS, type Hour } from "./world/sky";
import { noiseTexture } from "./world/textures";
import { Tunnels } from "./world/tunnel";
import type { View } from "./world/views";

const $ = (id: string) => document.getElementById(id)!;

async function start() {
  const [index, map] = await Promise.all([common<Index>("index.json"), common<WorldFile>("world.json")]);
  const asked = new URLSearchParams(location.search).get("route"), first = (index.places.find((p) => p.id === asked) ?? index.places[0]).id;
  let loading = new Loading(`routes/${first}/`, inside);

  const noise = noiseTexture(), stage = new Stage($("view") as HTMLCanvasElement, noise), { renderer, scene, camera, quality } = stage;
  const lands = new Lands(scene, noise, index, async ({ world }) => {
    for (const t of world.ground.large) { renderer.initTexture(t); await new Promise(requestAnimationFrame); }      // one a frame, so none is held up long
    await renderer.compileAsync(world.group, camera, scene);
  });
  await lands.start(first, () => loading.build());
  /** The place the rider is in. */
  let { here } = lands;
  const journey = new Journey(map, index), traffic = new Traffic(here.world.streets, here.nav), auto = new Auto(here.nav, traffic, here.world.streets);
  const bike = new Bike(here.world.streets, chosen()), shine = Object.fromEntries(Object.entries(HOURS).map(([k, a]) => [k, skylit(renderer, a)])) as Record<Hour, ReturnType<typeof skylit>>, signals = new Signals(), hud = new Hud(), sound = new Sound(), stats = new Stats();
  let model = new BikeModel(bike.id, shine.day);
  const dust = new Dust();
  scene.add(model.root, dust.points); hud.clocks(model.dash);

  const cameras = new Cameras(camera, bike, { height: (e, n) => (here.world.tunnels.over(bike.way, bike.s, 14) ? undefined : here.world.ground.height(e, n)) }, new Orbit(renderer.domElement, () => riding && !paused && !meal.on));
  let sight: View | undefined;                                  // the view auto ride is looking at
  let opening = false;                                          // a place far away is being fetched
  let paused = false, riding = false, ready = false, waiting = false, fixed: Fixed | null = null;
  /** Distance along the main road, or of the point on it closest to the street the bike is on. */
  let mark = 0;
  const onMain = () => bike.way === here.route;
  /** Above 0 when the bike points the way its road is measured. */
  const facing = () => { const q = bike.way.at(bike.s); return Math.sin(bike.heading) * q.te + Math.cos(bike.heading) * q.tn; };
  let news = "", newsFor = 0, finished = false, throttle = 0;
  const tell = (text: string, seconds = 4) => { news = text; newsFor = seconds; };
  const card = new Card(stats, () => { last = performance.now(); });
  const atlas = new Atlas(map, index, journey, bike, (go_, at) => {
    last = performance.now();
    if (go_ === "start" && at) { void startAt(at); return; }
    if (go_) { lead(); if (!riding) go.click(); }
    if (go_ === "auto") cruise(true);
  });
  /** Point the way to the goal through the place the rider is in. */
  const lead = () => journey.lead(here, bike);
  /** Without a destination, auto ride follows the road the bike is on. */
  const cruise = (on: boolean) => {
    if (on && !here.nav.goal) here.nav.roam(bike); else if (here.nav.roaming) here.nav.stop();
    if (on) auto.start(); else auto.on = false;
    $("auto").setAttribute("aria-checked", String(on));
    tell(on ? "Auto ride on. Press any riding key to take over." : "You have the bike.", 3);
  };
  const setMode = (key: keyof typeof MODES) => { bike.mode = MODES[key]; localStorage.setItem("roarroam.mode", key); };
  const paces = Object.keys(MODES) as (keyof typeof MODES)[];
  const pace = () => paces.find((k) => MODES[k] === bike.mode)!;
  const otherMode = () => { setMode(paces[(paces.indexOf(pace()) + 1) % paces.length]); tell(bike.mode.name, 1.5); };
  setMode(paces.find((k) => k === localStorage.getItem("roarroam.mode")) ?? "fast");
  const setHelp = (on: boolean) => { bike.assist = on; localStorage.setItem("roarroam.steering", on ? "assisted" : "manual"); };
  const otherHelp = () => { setHelp(!bike.assist); tell(bike.assist ? "Assisted: the bike follows bends for you" : "Full manual: only you steer", 2); };
  setHelp(localStorage.getItem("roarroam.steering") === "assisted");
  /** The time of day, and the headlamp's switch. The garage is always seen by day. */
  let hour = (Object.keys(HOURS) as Hour[]).find((k) => k === localStorage.getItem("roarroam.light")) ?? "day", headlamp = true;
  const setHour = (to: Hour) => { hour = to; localStorage.setItem("roarroam.light", to); };
  const beam = { from: new Vector3(), to: new Vector3() };
  const full = (on = !document.fullscreenElement) => { if (on) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); else if (document.fullscreenElement) void document.exitFullscreen(); };
  const showCard = () => { sound.horn(false); if (stats.distance < 50) { tell("Ride a little first, then ask for your grade."); return; } renderer.render(scene, camera); card.show(renderer.domElement); };
  const meal = new Meal(here.world.stops, bike, stats, sound, tell, () => cameras.cut());
  const eat = () => { if (!meal.on && meal.offered && auto.on) cruise(false); meal.eat(); };

  const jump = (s: number, way = here.route, back = false) => { bike.place(s, way, back); mark = onMain() ? bike.s : here.route.nearest(bike.e, bike.n); stats.reset(bike); finished = false; meal.leave(); ready = false; journey.stop(); here.nav.stop(); auto.on = false; $("auto").setAttribute("aria-checked", "false"); traffic.reset(); };
  const go = $("go") as HTMLButtonElement;
  /** Put the bike down at a place chosen on the map. */
  const begin = (name: string, s_: number, way: Route, back = false) => { jump(s_, way, back); $("from").textContent = `Starting from ${name}`; };
  /** Everything that knows the roads learns those of the place the rider is in. */
  const settle = () => {
    ({ here } = lands);
    const { pack, world, nav } = here, { signs, region } = pack;
    hud.enter(world.streets, nav); auto.enter(nav, world.streets); meal.enter(world.stops); stats.enter(here.route, region.town, signs); card.enter(here.route, region.card);
    atlas.enter(here); hud.mark(atlas.around, (s) => atlas.legend.shows(s)); world.group.add(traffic.group); sight = undefined;
  };
  /** Start from a spot chosen on the map, wherever it is. */
  const startAt = async (at: { name: string; place: string; e: number; n: number }) => {
    if (at.place !== here.id) {
      ready = false; opening = true; riding = false; $("menu").hidden = false; $("hud").hidden = true;
      loading = new Loading(`routes/${at.place}/`, inside);
      traffic.group.removeFromParent();
      try { await lands.start(at.place, () => loading.build()); } finally { opening = false; }
      bike.moveTo(lands.here.world.streets); traffic.settle(lands.here.world.streets, lands.here.nav); settle();
    }
    const { way, s } = here.nav.nodes[here.nav.nearest(at.e, at.n).node];
    begin(at.name, s, way, way.long && !way.file.through && s > way.length - 40);           // at the end of a road, face the way back
  };
  const view = (mode: number) => {
    const glide = [cameras.mode, mode].every((m) => m === 0 || m === DRONE);
    cameras.set(mode, glide); if (riding) tell(`${cameras.name} view`, 1.2);
  };
  const drone = () => view(cameras.mode === DRONE ? 0 : DRONE);
  const input = new Input((k) => {
    if (garage.open) return;
    if (k === "KeyC") view(cameras.mode + 1);
    if (k === "KeyB" && riding) drone();
    if (k === "KeyN") { sound.horn(false); atlas.show(); }
    if (k === "KeyZ") hud.zoom();
    if (k === "KeyT" && riding && !paused && !meal.on) cruise(!auto.on);
    if (auto.on && !paused && /^(KeyW|KeyA|KeyS|KeyD|Space|Arrow)/.test(k)) cruise(false);
    if (k === "KeyV" && riding && !paused) otherMode();
    if (k === "KeyX" && riding && !paused) otherHelp();
    if (k === "KeyR" && !meal.on) { bike.place(bike.s, bike.way, facing() < 0); stats.moved(bike); }
    if (k === "KeyL") full();
    if (k === "KeyJ" && riding) { headlamp = !headlamp; tell(headlamp ? "Headlamp on" : "Headlamp off", 1.5); }
    if ((k === "Comma" || k === "Period") && riding && !paused) signals.press(k === "Comma" ? -1 : 1, bike);
    if (k === "KeyU" && riding && !paused && !meal.on) { if (auto.on) cruise(false); bike.turnBack(); }
    if (k === "KeyM") tell(sound.toggle() ? "Sound off" : "Sound on", 1.5);
    if (k === "KeyG" && riding) showCard();
    if (k === "KeyF" && riding && !paused) eat();
    if (k === "KeyH" && riding && !paused) { sound.horn(true); stats.honks++; traffic.asked = 8; }
    if (k === "KeyP" && riding) { paused = !paused; $("paused").hidden = !paused; }
    if (k === "Escape" && riding) { sound.horn(false); setTimeout(() => panel.show()); }      // after this key press, which would close it again
  }, (k) => { if (k === "KeyH") sound.horn(false); });
  $("auto").onclick = () => { $("auto").blur(); if (!paused && !meal.on) cruise(!auto.on); };
  const ride = () => { riding = true; paused = false; $("paused").hidden = true; $("menu").hidden = true; $("hud").hidden = false; go.blur(); };
  const leave = () => { riding = false; $("menu").hidden = false; $("hud").hidden = true; $("menu-card").hidden = stats.distance < 50; };
  const panel = new Panel({
    pace: (set) => { if (set) setMode(set); return pace(); }, hour: (set) => { if (set) setHour(set); return hour; }, headlamp: (set) => { if (set !== undefined) headlamp = set; return headlamp; }, assist: (set) => { if (set !== undefined) setHelp(set); return bike.assist; },
    drone: (set) => { if (set !== undefined) view(set ? DRONE : 0); return cameras.mode === DRONE; },
    full: (set) => { if (set !== undefined) full(set); return !!document.fullscreenElement; },
    sound: (set) => { if (set !== undefined && set === sound.muted) sound.toggle(); return !sound.muted; },
    riding: () => riding, garage: () => { sound.horn(false); if (meal.on) meal.leave(); bike.halt(); garage.visit("hud"); }, card: showCard, leave, closed: () => { last = performance.now(); },
  });
  $("more").onclick = $("menu-settings").onclick = () => panel.show();
  $("gps").onclick = () => { if (touching()) atlas.show(); };
  $("menu-card").onclick = showCard; $("menu-map").onclick = () => atlas.show();
  /** Phones: hide the browser's bars where allowed, and keep the screen lit while nobody touches it. */
  const fill = () => { if (!touching()) return; if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); stayLit(); };
  const stayLit = () => { if (riding && touching() && !document.hidden) navigator.wakeLock?.request("screen").catch(() => {}); };
  document.addEventListener("visibilitychange", stayLit);
  go.onclick = () => { void sound.start(); ride(); fill(); };
  const swap = (id: BikeId) => { model.dispose(); bike.ride(id); model = new BikeModel(id, shine.day); scene.add(model.root); hud.clocks(model.dash); return model; };
  const garage = new Garage(model, cameras.orbit, swap, () => cameras.cut());
  settle();
  const { region, town } = here.pack, spot = region.start.at_m === undefined ? town.spots.find((p) => p.name === region.start.name) : undefined, { ways } = here.world.streets;
  begin(`${region.start.name}, ${region.town}`, spot?.at_m ?? region.start.at_m ?? 0, spot ? ways[spot.street + 1] : ways.find((w) => w.long && w.file.name === region.start.road) ?? here.route, region.start.back ?? spot?.back);
  { const [osm, ...rest] = here.pack.credits.split(" · "); $("credits").firstElementChild!.textContent = osm; $("credits").lastElementChild!.textContent = ` · ${rest.join(" · ")}`; }

  let last = performance.now();
  const frame = (now: number) => {
    const dt = clamp((now - last) / 1000, 0, 0.1);            // the first frame can be stamped before the clock was read
    last = now;
    if (riding && !paused && !atlas.open && !card.open && !panel.open && !garage.open) quality.pace(dt);
    quality.count(now, (fps) => { $("fps").textContent = `${fps} fps`; });
    if (opening) { stage.draw(now); return; }
    const over = riding ? lands.cross(bike) : undefined;
    if (over) { bike.enter(lands.here.world.streets, over); traffic.enter(lands.here.world.streets, lands.here.nav, over); cameras.enter(over); settle(); lead(); if (auto.on && !here.nav.goal) here.nav.roam(bike); }
    lands.watch(bike, journey.after(here.id) ?? here.nav.path.find((p) => p.way.file.to)?.way.file.to);
    const { nav, route, world } = here, { tunnels, views } = world, { region } = here.pack;
    const eye = fixed ?? bike, home = { e: Math.round(eye.e / TILE) * TILE, n: Math.round(eye.n / TILE) * TILE };
    cameras.origin = home; lands.centre(home);
    const depth = fixed ? 0 : tunnels.depth(bike.way, bike.s), buried = Tunnels.hides(depth);
    const seen: Hour = garage.open ? "day" : hour, night = Math.max(air.dark, clamp(depth / 60, 0, 1) * 0.6);
    stage.light(seen, dt, depth, buried); model.shade(buried ? 0.25 : 1, shine[seen]);
    mark = onMain() ? bike.s : route.nearest(bike.e, bike.n);
    if (world.update(eye, bike, mark, depth, camera.position, now, dt, !ready) && !ready) { ready = true; loading.end(); }
    lands.update(eye, bike, depth, camera.position, now, dt);
    const lost = lands.lost(bike);                            // faster than the connection: wait here for the road
    if (lost !== waiting) { waiting = lost; $("wait").hidden = !lost; }
    go.disabled = !ready; go.textContent = ready ? "Ride" : "Loading the road";
    const going = riding && !paused && !waiting && ready && !card.open && !atlas.open && !panel.open && !garage.open;
    if (going) {
      nav.update(bike);
      const c = auto.on && !meal.on ? auto.controls(bike, dt) : input.read();
      if (meal.on) { if (c.throttle > 0.3) { meal.leave(); newsFor = 0; } else c.steer = c.throttle = 0; }
      throttle = c.throttle;
      for (let i = 0, n = Math.ceil(dt / STEP - 0.01); i < n; i++) bike.step(c, dt / n);      // whole steps in every frame, so nothing judders
      if (nav.roaming && nav.left < 9 && bike.speed < 0.8) { cruise(false); tell("The road ends here. Press U to turn around, or pick a place on the map.", 6); }
      if (traffic.update(bike, dt) && !auto.on) tell("Mind the traffic. Press R to get back to your lane.", 3);
      if (nav.goal && nav.left < (auto.on ? 9 : 14) && bike.speed < (auto.on ? 0.8 : 99)) { const at = nav.goal.name; journey.stop(); nav.stop(); if (auto.on) cruise(false); tell(`You have arrived: ${at}`, 6); }
      const v = auto.on && !bike.turning ? views.here(bike.way, bike.s, facing(), bike.speed) : undefined;
      if (v && v !== sight && newsFor <= 0) tell(v.name, 4);
      sight = v;
      stats.update(bike, dt);
      newsFor -= dt;
      hud.tip(newsFor > 0 ? news : meal.tip(facing()));
      // Buttons show only when they can help: turning round when slow, back to the lane from the edge or the wrong side.
      $("back").classList.toggle("off", auto.on || bike.turning || meal.on || (bike.speed > 5 && !(nav.goal && nav.backwards(bike))));
      $("lane").classList.toggle("off", auto.on || bike.turning || meal.on || (Math.abs(bike.side) < bike.way.half(bike.s) - 0.2 && bike.side * Math.sign(facing()) < 0.6));
      $("hud").classList.toggle("calm", auto.on);
      $("eat").hidden = !meal.on && !meal.offered;
      if (!finished && bike.way.long && !here.pack.joins.some((j) => Math.hypot(j.road.points[0][0] - bike.e, j.road.points[0][1] - bike.n) < 60) && !bike.way.file.through && bike.s > bike.way.length - 30) { finished = true; tell(`${bike.way.file.places[bike.way.file.places.length - 1].name}, ${Math.round(bike.h).toLocaleString("en-IN")} m. ${region.finish}`, 12); }
    }
    cameras.orbit.update(dt, bike.speed > 1);
    cameras.update(paused ? 0 : dt, riding, fixed, meal.seat, sight?.target, !!tunnels.over(bike.way, bike.s, 60));
    model.root.visible = !fixed && !meal.on; model.rider.visible = garage.open || cameras.mode !== 1; model.park(garage.open && garage.bare, !garage.open && cameras.mode === 1);
    if (garage.open) here.world.clear();
    cameras.local(model.root.position, bike); model.pose(bike, paused ? 0 : dt);
    if (going) signals.update(bike, nav, dt);
    const side = garage.open ? 0 : signals.lit;
    model.light({ head: headlamp, brake: bike.braking && !garage.open, side, dark: night }, cameras.mode === 1); model.dash.side = side;
    model.aim(beam.from, beam.to); stage.shine(headlamp && !fixed && !garage.open, hour !== "day" || air.dark > 0.02, beam.from, beam.to);
    dust.update(bike, model.root.position, going ? dt : 0);
    if (riding && !paused) hud.update(bike, side);                // after the bike, whose dial it repeats
    const away = cameras.mode === 2 ? camera.position.distanceTo(model.root.position) : 0;
    sound.update({ rpm: bike.rpm, throttle, speed: meal.on ? 0 : bike.speed, gravel: Math.abs(bike.side) > bike.way.half(bike.s) - 0.1 ? 1 : bike.way.dirt(bike.s) * 0.8, on: going ? (meal.on ? 0.12 : 1) : 0, near: 1 / (1 + away / 7), room: tunnels.over(bike.way, bike.s) ? 1 : 0, fires: bike.spec.fires, cc: bike.spec.facts.cc },
      away ? clamp(model.root.position.clone().project(camera).x, -1, 1) * 0.7 : 0);
    stage.draw(now);
  };
  renderer.setAnimationLoop(frame);

  if (import.meta.env.DEV) {
    // Hooks for checking the world against photos and for test rides.
    Object.assign(window, { rr: { lands, journey, lead, startAt, swap, cameras, meal, dash: () => model.dash, traffic, auto, atlas, hud, cruise, quality, stats, sound, card, eat, showCard, scene, bike, renderer, camera, jump, frame,
      get world() { return here.world; }, get nav() { return here.nav; }, get streets() { return here.world.streets; }, get ground() { return here.world.ground; }, get route() { return here.route; }, get stops() { return here.world.stops; }, get tunnels() { return here.world.tunnels; }, get views() { return here.world.views; }, get cliffs() { return here.world.cliffs; }, fix: (v: typeof fixed) => { fixed = v; }, isReady: () => ready, setMode: (m: number) => cameras.set(m) } });
  }
}

start().catch((error) => {
  console.error(error);
  failed(error);
});
