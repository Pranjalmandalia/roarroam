"""Run the whole pipeline: python pipeline/run.py"""
import sys
import fetch, route, streets, highway, terrain, signs, satellite, detail, features, bazaar, town, fun, views, draw, check, check_town

for step in (fetch, route, streets, highway, terrain, signs, satellite, detail, features, bazaar, town, fun, views, draw):
    step.main()
good = [check.main(), check_town.main()]
sys.exit(0 if all(good) else 1)
